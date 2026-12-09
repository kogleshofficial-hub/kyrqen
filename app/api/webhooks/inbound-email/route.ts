import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  MAX_INBOUND_ATTACHMENTS,
  MAX_INBOUND_PDF_BYTES,
  MAX_INBOUND_ZIP_BYTES,
  MAX_POSTMARK_ATTACHMENT_BYTES,
  extractPostmarkRecipientEmails,
  extractResendRecipientEmails,
  PostmarkInboundSchema,
  ResendInboundSchema,
  verifyPostmarkBasicAuth,
  verifyResendWebhookSignature,
  type NormalizedInboundAttachment
} from "@/lib/intake/inbound-email";
import {
  ingestInboundMessage,
  normalizeProviderAttachment,
  type InboundMessage
} from "@/lib/intake/inbound-email-processor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_POSTMARK_BODY_BYTES = 4.2 * 1024 * 1024;

const ResendAttachmentListSchema = z.object({
  data: z.array(z.object({
    id: z.string().min(1).max(255),
    filename: z.string().min(1).max(255),
    content_type: z.string().max(200).optional().nullable(),
    download_url: z.string().url().max(4000)
  }).passthrough()).max(MAX_INBOUND_ATTACHMENTS)
}).passthrough();

function readHeader(
  headers: Array<{ Name?: string; Value?: string; name?: string; value?: string }> | undefined,
  name: string
): string | null {
  const target = name.toLowerCase();
  const match = (headers ?? []).find((header) =>
    String(header.Name ?? header.name ?? "").trim().toLowerCase() === target
  );
  const value = String(match?.Value ?? match?.value ?? "").trim();
  return value ? value.slice(0, 2000) : null;
}

function parseReferencesHeader(value: string | null): string[] {
  if (!value) return [];
  const parts = value.match(/<[^<>]+>|[^\\s,]+/g) ?? [];
  return [...new Set(parts.map((part) => part.replace(/^<|>$/g, "").trim().toLowerCase())
    .filter((part) => part.length > 2 && part.length <= 998 && !/[\\r\\n<>]/.test(part)))].slice(0, 50);
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function responseError(status: number, code: string) {
  return json({ accepted: false, error: code }, status);
}

function getPostmarkSender(event: z.infer<typeof PostmarkInboundSchema>): string | null {
  const candidate = event.FromFull?.Email ?? event.From ?? null;
  return candidate?.slice(0, 254) ?? null;
}

function normalizePostmarkAttachments(
  event: z.infer<typeof PostmarkInboundSchema>
): NormalizedInboundAttachment[] {
  const attachments = event.Attachments ?? [];
  return attachments.slice(0, MAX_INBOUND_ATTACHMENTS).map((attachment, index) => {
    const validBase64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(attachment.Content);
    if (!validBase64 || (attachment.ContentLength !== undefined && attachment.ContentLength > MAX_POSTMARK_ATTACHMENT_BYTES)) {
      return normalizeProviderAttachment(
        "postmark:" + event.MessageID + ":" + index,
        attachment.Name,
        attachment.ContentType,
        Buffer.alloc(0)
      );
    }

    const bytes = Buffer.from(attachment.Content, "base64");
    if (bytes.length > MAX_POSTMARK_ATTACHMENT_BYTES ||
        (attachment.ContentLength !== undefined && bytes.length !== attachment.ContentLength)) {
      return normalizeProviderAttachment(
        "postmark:" + event.MessageID + ":" + index,
        attachment.Name,
        attachment.ContentType,
        Buffer.alloc(0)
      );
    }

    return normalizeProviderAttachment(
      "postmark:" + event.MessageID + ":" + (attachment.ContentID || index),
      attachment.Name,
      attachment.ContentType,
      bytes
    );
  });
}

async function readResponseBytes(response: Response, maxBytes: number): Promise<Buffer> {
  const contentLength = response.headers.get("content-length");
  if (contentLength && /^\d+$/.test(contentLength) && Number(contentLength) > maxBytes) {
    throw new Error("attachment_exceeds_size_limit");
  }
  if (!response.body) throw new Error("attachment_download_empty");

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("attachment_exceeds_size_limit");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

async function getResendAttachments(
  emailId: string,
  apiKey: string
): Promise<NormalizedInboundAttachment[]> {
  const endpoint = "https://api.resend.com/emails/receiving/" + encodeURIComponent(emailId) + "/attachments?limit=" + MAX_INBOUND_ATTACHMENTS;
  const response = await fetch(endpoint, {
    method: "GET",
    headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) throw new Error("resend_attachment_list_failed");
  const payload = await response.json().catch(() => null);
  const parsed = ResendAttachmentListSchema.safeParse(payload);
  if (!parsed.success) throw new Error("resend_attachment_list_invalid");

  const attachments: NormalizedInboundAttachment[] = [];
  for (const attachment of parsed.data.data) {
    const contentType = attachment.content_type ?? "application/octet-stream";
    const downloadUrl = new URL(attachment.download_url);

    // Resend supplies this time-limited URL. Refuse non-HTTPS, credential-bearing,
    // or non-HTTP locations before using it as an outbound fetch destination.
    const expectedPath = "/" + encodeURIComponent(emailId) + "/attachments/" + encodeURIComponent(attachment.id);
    if (downloadUrl.protocol !== "https:"
      || downloadUrl.hostname.toLowerCase() !== "inbound-cdn.resend.com"
      || (downloadUrl.port !== "" && downloadUrl.port !== "443")
      || downloadUrl.username || downloadUrl.password
      || !downloadUrl.pathname.startsWith(expectedPath)) {
      attachments.push(normalizeProviderAttachment(
        "resend:" + attachment.id, attachment.filename, contentType, Buffer.alloc(0)
      ));
      continue;
    }

    const normalizedContentType = contentType.split(";")[0].trim().toLowerCase();
    const isPdf = normalizedContentType === "application/pdf" && /\.pdf$/i.test(attachment.filename);
    const isZip = /\.zip$/i.test(attachment.filename)
      && ["application/zip", "application/x-zip-compressed", "application/octet-stream"].includes(normalizedContentType);
    if (!isPdf && !isZip) {
      attachments.push(normalizeProviderAttachment(
        "resend:" + attachment.id, attachment.filename, contentType, Buffer.alloc(0)
      ));
      continue;
    }

    let bytes: Buffer<ArrayBufferLike> = Buffer.alloc(0);
    try {
      const downloadResponse = await fetch(downloadUrl, {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(20000)
      });
      if (!downloadResponse.ok) throw new Error("attachment_download_failed");
      bytes = await readResponseBytes(downloadResponse, isZip ? MAX_INBOUND_ZIP_BYTES : MAX_INBOUND_PDF_BYTES);
    } catch (error) {
      if (error instanceof Error && error.message === "attachment_exceeds_size_limit") {
        bytes = Buffer.alloc(0);
      } else {
        throw error;
      }
    }

    attachments.push(normalizeProviderAttachment(
      "resend:" + attachment.id,
      attachment.filename,
      contentType,
      bytes
    ));
  }

  return attachments;
}

function providerMessageId(value: string | undefined | null, fallback: string): string {
  const normalized = (value || fallback).trim();
  return normalized.slice(0, 220) || fallback;
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") === 0) return responseError(400, "empty_body");

  const svixId = request.headers.get("svix-id");
  const svixTimestamp = request.headers.get("svix-timestamp");
  const svixSignature = request.headers.get("svix-signature");
  const isResend = Boolean(svixId || svixTimestamp || svixSignature);

  if (isResend) {
    if (Buffer.byteLength(rawBody, "utf8") > 1024 * 1024) {
      return responseError(413, "resend_webhook_body_too_large");
    }

    const secret = process.env.RESEND_WEBHOOK_SECRET?.trim() ?? "";
    const apiKey = process.env.RESEND_API_KEY?.trim() ?? "";
    if (!secret || !apiKey) return responseError(503, "resend_inbound_not_configured");

    const verified = verifyResendWebhookSignature({
      rawBody,
      svixId,
      svixTimestamp,
      svixSignature,
      webhookSecret: secret
    });
    if (!verified) return responseError(401, "invalid_webhook_signature");

    let raw: unknown;
    try {
      raw = JSON.parse(rawBody);
    } catch {
      return responseError(400, "invalid_json");
    }
    const parsed = ResendInboundSchema.safeParse(raw);
    if (!parsed.success) return responseError(400, "invalid_resend_event");

    let attachments: NormalizedInboundAttachment[];
    try {
      attachments = parsed.data.data.attachments?.length
        ? await getResendAttachments(parsed.data.data.email_id, apiKey)
        : [];
    } catch (error) {
      console.error("[Kyrqen] Resend inbound attachment retrieval failed:", error instanceof Error ? error.message : "unknown");
      return responseError(502, "attachment_retrieval_failed");
    }

    const event = parsed.data;
    const message: InboundMessage = {
      provider: "resend",
      providerMessageId: providerMessageId(event.data.message_id, event.data.email_id),
      messageIdHeader: event.data.message_id ?? event.data.email_id,
      internetMessageId: readHeader(event.data.headers, "message-id") ?? event.data.message_id ?? null,
      inReplyTo: readHeader(event.data.headers, "in-reply-to"),
      references: parseReferencesHeader(readHeader(event.data.headers, "references")),
      textBody: event.data.text ?? null,
      sender: event.data.from?.slice(0, 254) ?? null,
      recipients: extractResendRecipientEmails(event),
      subject: event.data.subject?.slice(0, 998) ?? null,
      receivedAt: event.created_at ?? null,
      attachments,
      attachmentCount: event.data.attachments?.length ?? attachments.length
    };

    try {
      const results = await ingestInboundMessage(message);
      if (results.length === 0) {
        return json({ accepted: true, routed: 0, status: "ignored_unknown_inbox_alias" });
      }
      if (results.some((result) => result.retryableError)) {
        return responseError(503, "inbound_processing_failed");
      }
      return json({
        accepted: true,
        provider: "resend",
        routed: results.length,
        results: results.map((result) => ({
          status: result.status,
          matchStatus: result.matchStatus,
          acceptedDocuments: result.acceptedDocuments,
          rejectedAttachments: result.rejectedAttachments
        }))
      });
    } catch (error) {
      console.error("[Kyrqen] Resend inbound processing failed:", error instanceof Error ? error.message : "unknown");
      return responseError(503, "inbound_processing_failed");
    }
  }

  // Postmark sends inline base64 attachment data. Keep the body below Vercel's
  // default 4.5 MB function request limit; 3 MiB per attachment leaves room for JSON.
  if (Buffer.byteLength(rawBody, "utf8") > MAX_POSTMARK_BODY_BYTES) {
    return responseError(413, "postmark_webhook_body_too_large_use_resend_for_large_pdfs");
  }

  const username = process.env.POSTMARK_INBOUND_USERNAME?.trim() ?? "";
  const password = process.env.POSTMARK_INBOUND_PASSWORD ?? "";
  if (!username || !password) return responseError(503, "postmark_inbound_not_configured");

  if (!verifyPostmarkBasicAuth(request.headers.get("authorization"), username, password)) {
    return responseError(401, "invalid_webhook_credentials");
  }

  let postmarkRaw: unknown;
  try {
    postmarkRaw = JSON.parse(rawBody);
  } catch {
    return responseError(400, "invalid_json");
  }
  const parsedPostmark = PostmarkInboundSchema.safeParse(postmarkRaw);
  if (!parsedPostmark.success) return responseError(400, "invalid_postmark_event");

  const postmark = parsedPostmark.data;
  const additionalAliases = [
    postmark.MailboxHash,
    ...(postmark.ToFull ?? []).map((entry) => entry.MailboxHash)
  ].filter((value): value is string => Boolean(value));

  const message: InboundMessage = {
    provider: "postmark",
    providerMessageId: providerMessageId(postmark.MessageID, "postmark-message"),
    messageIdHeader: postmark.MessageID,
    internetMessageId: readHeader(postmark.Headers, "message-id"),
    inReplyTo: readHeader(postmark.Headers, "in-reply-to"),
    references: parseReferencesHeader(readHeader(postmark.Headers, "references")),
    textBody: postmark.TextBody ?? null,
    sender: getPostmarkSender(postmark),
    recipients: extractPostmarkRecipientEmails(postmark),
    subject: postmark.Subject?.slice(0, 998) ?? null,
    receivedAt: postmark.Date ?? null,
    attachments: normalizePostmarkAttachments(postmark),
    attachmentCount: postmark.Attachments?.length ?? 0
  };

  try {
    const results = await ingestInboundMessage(message, additionalAliases);
    if (results.length === 0) {
      return json({ accepted: true, routed: 0, status: "ignored_unknown_inbox_alias" });
    }
    if (results.some((result) => result.status === "failed" || result.retryableError)) {
      return responseError(503, "inbound_processing_failed");
    }
    return json({
      accepted: true,
      provider: "postmark",
      routed: results.length,
      results: results.map((result) => ({
        status: result.status,
        matchStatus: result.matchStatus,
        acceptedDocuments: result.acceptedDocuments,
        rejectedAttachments: result.rejectedAttachments
      }))
    });
  } catch (error) {
    console.error("[Kyrqen] Postmark inbound processing failed:", error instanceof Error ? error.message : "unknown");
    return responseError(503, "inbound_processing_failed");
  }
}
