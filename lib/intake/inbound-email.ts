import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const MAX_INBOUND_PDF_BYTES = 4 * 1024 * 1024;
export const MAX_INBOUND_ZIP_BYTES = 8 * 1024 * 1024;
export const MAX_POSTMARK_ATTACHMENT_BYTES = 3 * 1024 * 1024;
export const MAX_INBOUND_ATTACHMENTS = 50;
export const MAX_INBOUND_PACKET_PDFS = 20;
export const MAX_RESEND_WEBHOOK_SKEW_SECONDS = 5 * 60;

const EmailAddressSchema = z.string().trim().email().max(254);

export const PostmarkInboundSchema = z.object({
  RecordType: z.string().optional(),
  MessageID: z.string().trim().min(1).max(250),
  OriginalRecipient: z.string().trim().email().max(254).optional(),
  To: z.string().max(2000).optional(),
  ToFull: z.array(z.object({
    Email: z.string().trim().email().max(254),
    MailboxHash: z.string().max(200).optional()
  }).passthrough()).max(50).optional(),
  MailboxHash: z.string().max(200).optional(),
  From: z.string().max(254).optional(),
  FromFull: z.object({
    Email: z.string().trim().email().max(254)
  }).passthrough().optional(),
  Subject: z.string().max(998).optional(),
  Date: z.string().max(200).optional(),
  TextBody: z.string().max(50000).optional().nullable(),
  Headers: z.array(z.object({
    Name: z.string().min(1).max(200),
    Value: z.string().max(2000)
  }).passthrough()).max(100).optional(),
  Attachments: z.array(z.object({
    Name: z.string().min(1).max(255),
    ContentType: z.string().max(200),
    Content: z.string().max(4500000),
    ContentLength: z.number().int().nonnegative().optional(),
    ContentID: z.string().max(255).optional()
  }).passthrough()).max(MAX_INBOUND_ATTACHMENTS).optional()
}).passthrough();

export const ResendInboundSchema = z.object({
  type: z.literal("email.received"),
  created_at: z.string().datetime().optional(),
  data: z.object({
    email_id: z.string().uuid(),
    message_id: z.string().max(998).optional(),
    from: z.string().max(254).optional(),
    to: z.array(z.string().trim().email().max(254)).min(1).max(50),
    subject: z.string().max(998).optional(),
    text: z.string().max(50000).optional().nullable(),
    headers: z.array(z.object({
      name: z.string().min(1).max(200),
      value: z.string().max(2000)
    }).passthrough()).max(100).optional(),
    attachments: z.array(z.object({
      id: z.string().min(1).max(255),
      filename: z.string().min(1).max(255),
      content_type: z.string().max(200).optional(),
      content_disposition: z.string().max(100).optional(),
      content_id: z.string().max(255).optional()
    }).passthrough()).max(MAX_INBOUND_ATTACHMENTS).optional()
  }).passthrough()
}).passthrough();

export type PostmarkInbound = z.infer<typeof PostmarkInboundSchema>;
export type ResendInbound = z.infer<typeof ResendInboundSchema>;

export type NormalizedInboundAttachment = {
  providerAttachmentId: string;
  fileName: string;
  contentType: string;
  bytes: Buffer;
  archiveName?: string;
  archivePath?: string;
};

export type InboundMatchStatus = "matched" | "unmatched" | "ambiguous";

export function verifyPostmarkBasicAuth(
  authorizationHeader: string | null,
  expectedUsername: string,
  expectedPassword: string
): boolean {
  if (!authorizationHeader || !expectedUsername || !expectedPassword) return false;
  const match = authorizationHeader.match(/^Basic\s+([A-Za-z0-9+/]+={0,2})$/i);
  if (!match) return false;

  let decoded: string;
  try {
    decoded = Buffer.from(match[1], "base64").toString("utf8");
  } catch {
    return false;
  }
  const separator = decoded.indexOf(":");
  if (separator < 1) return false;

  const receivedUsername = Buffer.from(decoded.slice(0, separator), "utf8");
  const receivedPassword = Buffer.from(decoded.slice(separator + 1), "utf8");
  const wantedUsername = Buffer.from(expectedUsername, "utf8");
  const wantedPassword = Buffer.from(expectedPassword, "utf8");

  return safeEqual(receivedUsername, wantedUsername) && safeEqual(receivedPassword, wantedPassword);
}

export function verifyResendWebhookSignature(input: {
  rawBody: string;
  svixId: string | null;
  svixTimestamp: string | null;
  svixSignature: string | null;
  webhookSecret: string;
  nowSeconds?: number;
}): boolean {
  const { rawBody, svixId, svixTimestamp, svixSignature, webhookSecret } = input;
  if (!svixId || !svixTimestamp || !svixSignature || !webhookSecret.startsWith("whsec_")) return false;
  if (!/^[A-Za-z0-9._-]{1,200}$/.test(svixId) || !/^\d{1,12}$/.test(svixTimestamp)) return false;

  const timestamp = Number(svixTimestamp);
  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > MAX_RESEND_WEBHOOK_SKEW_SECONDS) {
    return false;
  }

  let secretBytes: Buffer;
  try {
    secretBytes = Buffer.from(webhookSecret.slice("whsec_".length), "base64");
  } catch {
    return false;
  }
  if (secretBytes.length < 16) return false;

  const signedContent = svixId + "." + svixTimestamp + "." + rawBody;
  const expected = createHmac("sha256", secretBytes).update(signedContent, "utf8").digest();

  const signatures = svixSignature.split(/\s+/).flatMap((entry) => {
    const parts = entry.split(",");
    if (parts.length !== 2 || parts[0] !== "v1") return [];
    try {
      return [Buffer.from(parts[1], "base64")];
    } catch {
      return [];
    }
  });

  return signatures.some((signature) => safeEqual(signature, expected));
}

function safeEqual(left: Buffer, right: Buffer): boolean {
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}

export function extractInboxAliasCandidates(email: string): string[] {
  const parsed = EmailAddressSchema.safeParse(email);
  if (!parsed.success) return [];

  const local = parsed.data.slice(0, parsed.data.lastIndexOf("@")).toLowerCase();
  const candidates = new Set<string>([local]);
  const plus = local.indexOf("+");
  if (plus >= 1 && plus < local.length - 1) {
    candidates.add(local.slice(0, plus));
    candidates.add(local.slice(plus + 1));
  }
  return [...candidates].filter((candidate) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(candidate));
}

export function extractTenantSlugCandidates(email: string, inboundDomain: string | null | undefined): string[] {
  const parsed = EmailAddressSchema.safeParse(email);
  const configuredDomain = (inboundDomain ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
  if (!parsed.success || !configuredDomain || configuredDomain.includes("/") || configuredDomain.includes("@")) return [];

  const at = parsed.data.lastIndexOf("@");
  const local = parsed.data.slice(0, at).toLowerCase();
  const host = parsed.data.slice(at + 1).toLowerCase();
  if (local !== "packets") return [];

  const suffix = "." + configuredDomain;
  if (!host.endsWith(suffix)) return [];
  const tenantSlug = host.slice(0, -suffix.length);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tenantSlug) || tenantSlug.includes(".")) return [];
  return [tenantSlug];
}

export function extractPostmarkRecipientEmails(event: PostmarkInbound): string[] {
  const values = [
    event.OriginalRecipient,
    ...(event.ToFull ?? []).map((entry) => entry.Email)
  ].filter((value): value is string => Boolean(value));
  if (values.length === 0 && event.To) {
    for (const match of event.To.matchAll(/<([^<>]+)>/g)) values.push(match[1]);
    if (values.length === 0 && event.To.includes("@")) values.push(event.To.trim());
  }
  return [...new Set(values.map((value) => value.trim().toLowerCase()))];
}

export function extractResendRecipientEmails(event: ResendInbound): string[] {
  return [...new Set(event.data.to.map((value) => value.trim().toLowerCase()))];
}

const SHIPMENT_REFERENCE_PATTERNS = [
  /\b(?:shipment\s*(?:reference|ref)|shipment\s*id|reference)\s*[:#]\s*([A-Z0-9][A-Z0-9./_-]{1,79})\b/gi,
  /\b(?:master\s*(?:bill\s*of\s*lading|b\s*\/?\s*l)|mbl|bill\s*of\s*lading|b\s*\/?\s*l)\s*(?:no\.?|number|ref(?:erence)?)?\s*[:#]\s*([A-Z0-9][A-Z0-9./_-]{1,79})\b/gi,
  /\b(?:house\s*(?:bill\s*of\s*lading|b\s*\/?\s*l)|hbl)\s*(?:no\.?|number|ref(?:erence)?)?\s*[:#]\s*([A-Z0-9][A-Z0-9./_-]{1,79})\b/gi,
  /\bbooking\s*(?:confirmation\s*)?(?:reference|ref|no\.?|number)?\s*[:#]\s*([A-Z0-9][A-Z0-9./_-]{1,79})\b/gi,
  /\b(?:air\s*waybill|mawb|hawb|awb)\s*(?:no\.?|number|ref(?:erence)?)?\s*[:#]\s*([A-Z0-9][A-Z0-9./_-]{1,79})\b/gi
];

export function parseExplicitShipmentReferences(
  subject: string | null | undefined,
  textBody?: string | null
): string[] {
  const content = [subject, textBody]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join("\n")
    .slice(0, 50000);
  const references = new Set<string>();

  for (const pattern of SHIPMENT_REFERENCE_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of content.matchAll(pattern)) {
      const value = match[1]?.trim().replace(/[.,;:]$/, "");
      if (value && value.length >= 2 && value.length <= 80) references.add(value);
      if (references.size >= 20) return [...references];
    }
  }

  return [...references];
}

export function parseExplicitShipmentReference(subject: string | null | undefined): string | null {
  return parseExplicitShipmentReferences(subject)[0] ?? null;
}

export function classifyShipmentMatch(matchCount: number): InboundMatchStatus {
  if (!Number.isInteger(matchCount) || matchCount < 0) {
    throw new RangeError("Shipment match count must be a non-negative integer.");
  }
  if (matchCount === 1) return "matched";
  if (matchCount > 1) return "ambiguous";
  return "unmatched";
}

export function safeInboundFileName(value: string): string | null {
  const basename = value.replace(/\\/g, "/").split("/").pop()?.trim() ?? "";
  if (!basename || basename.length > 150 || !/\.pdf$/i.test(basename)) return null;
  const safe = basename.replace(/[^A-Za-z0-9._ -]/g, "_").slice(0, 140);
  return safe.length >= 5 ? safe : null;
}

export function validateInboundPdf(
  fileName: string,
  contentType: string,
  bytes: Buffer,
  maxBytes = MAX_INBOUND_PDF_BYTES
): { valid: true; fileName: string } | { valid: false; reason: string } {
  const safeName = safeInboundFileName(fileName);
  if (!safeName) return { valid: false, reason: "unsupported_filename" };
  if (contentType.split(";")[0].trim().toLowerCase() !== "application/pdf") {
    return { valid: false, reason: "unsupported_content_type" };
  }
  if (bytes.length < 5 || bytes.length > maxBytes || !bytes.subarray(0, 1024).includes(Buffer.from("%PDF-"))) {
    return { valid: false, reason: "invalid_pdf_or_size" };
  }
  return { valid: true, fileName: safeName };
}

export function validateInboundZip(
  fileName: string,
  contentType: string,
  bytes: Buffer,
  maxBytes = MAX_INBOUND_ZIP_BYTES
): { valid: true; fileName: string } | { valid: false; reason: string } {
  const basename = fileName.replace(/\\/g, "/").split("/").pop()?.trim() ?? "";
  const safeName = basename.replace(/[^A-Za-z0-9._ -]/g, "_").slice(0, 140);
  const normalizedType = contentType.split(";")[0].trim().toLowerCase();
  if (!safeName || !/\.zip$/i.test(safeName)) return { valid: false, reason: "unsupported_filename" };
  if (!["application/zip", "application/x-zip-compressed", "application/octet-stream"].includes(normalizedType)) {
    return { valid: false, reason: "unsupported_content_type" };
  }
  if (bytes.length < 22 || bytes.length > maxBytes || bytes.readUInt32LE(0) !== 0x04034b50) {
    return { valid: false, reason: "invalid_zip_or_size" };
  }
  return { valid: true, fileName: safeName };
}

