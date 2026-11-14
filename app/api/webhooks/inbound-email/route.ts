import { createHmac, timingSafeEqual, createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractFreightDocument, normalizeShipmentExtraction } from "@/lib/freight/extraction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BUCKET = "shipment-documents";
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
const MAX_PDF_ATTACHMENTS = 2;
const MAX_BODY_BYTES = 512 * 1024;

type IncomingAttachment = {
  filename: string;
  contentType: string;
  bytes: Buffer;
};

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function safeName(name: string) {
  return name.split(/[\\/]/).pop()?.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100) || "freight-document.pdf";
}

function isPdf(bytes: Buffer) {
  return bytes.subarray(0, 1024).includes(Buffer.from("%PDF-"));
}

function constantTimeEquals(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function verifyResendSignature(rawBody: string, request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const id = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp");
  const signatures = request.headers.get("svix-signature");
  if (!secret || !id || !timestamp || !signatures) return false;

  const timestampNumber = Number(timestamp);
  if (!Number.isFinite(timestampNumber) || Math.abs(Date.now() / 1000 - timestampNumber) > 300) return false;

  const secretBytes = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", secretBytes).update(id + "." + timestamp + "." + rawBody).digest("base64");
  return signatures.split(" ").some((entry) => {
    const [version, signature] = entry.split(",");
    return version === "v1" && typeof signature === "string" && constantTimeEquals(signature, expected);
  });
}

function verifyPostmarkBasicAuth(request: Request) {
  const username = process.env.POSTMARK_INBOUND_WEBHOOK_USER;
  const password = process.env.POSTMARK_INBOUND_WEBHOOK_PASSWORD;
  const authorization = request.headers.get("authorization");
  if (!username || !password || !authorization) return false;
  const expected = "Basic " + Buffer.from(username + ":" + password).toString("base64");
  return constantTimeEquals(authorization, expected);
}

function findAlias(recipients: string[]) {
  const domain = (process.env.INBOUND_EMAIL_DOMAIN || "in.kyrqen.io").toLowerCase();
  for (const recipient of recipients) {
    const match = recipient.toLowerCase().match(/<?([a-z0-9-]+)@([a-z0-9.-]+)>?/);
    if (match && match[2] === domain) return match[1];
  }
  return null;
}

async function getResendAttachments(emailId: string): Promise<IncomingAttachment[]> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not configured.");

  const response = await fetch("https://api.resend.com/emails/receiving/" + encodeURIComponent(emailId) + "/attachments?limit=20", {
    headers: { Authorization: "Bearer " + apiKey },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store"
  });
  if (!response.ok) throw new Error("Resend attachment listing failed (" + response.status + ").");
  const payload = await response.json() as { data?: Array<{ filename?: string | null; content_type?: string; download_url?: string; size?: number }> };

  const result: IncomingAttachment[] = [];
  for (const item of payload.data ?? []) {
    if (item.content_type?.toLowerCase() !== "application/pdf" || !item.download_url) continue;
    if (typeof item.size === "number" && item.size > MAX_ATTACHMENT_BYTES) continue;
    const downloadUrl = new URL(item.download_url);
    if (downloadUrl.protocol !== "https:") continue;
    const fileResponse = await fetch(downloadUrl, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    if (!fileResponse.ok) continue;
    const buffer = Buffer.from(await fileResponse.arrayBuffer());
    if (buffer.length > MAX_ATTACHMENT_BYTES || !isPdf(buffer)) continue;
    result.push({ filename: safeName(item.filename || "freight-document.pdf"), contentType: "application/pdf", bytes: buffer });
    if (result.length >= MAX_PDF_ATTACHMENTS) break;
  }
  return result;
}

function getPostmarkAttachments(payload: Record<string, unknown>): IncomingAttachment[] {
  const attachments = Array.isArray(payload.Attachments) ? payload.Attachments : [];
  return attachments
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .filter((item) => String(item.ContentType ?? "").toLowerCase() === "application/pdf" && typeof item.Content === "string")
    .slice(0, MAX_PDF_ATTACHMENTS)
    .map((item) => ({
      filename: safeName(String(item.Name ?? "freight-document.pdf")),
      contentType: "application/pdf",
      bytes: Buffer.from(String(item.Content), "base64")
    }))
    .filter((item) => item.bytes.length > 0 && item.bytes.length <= MAX_ATTACHMENT_BYTES && isPdf(item.bytes));
}

async function storeAndExtract(
  admin: ReturnType<typeof createAdminClient>,
  organizationId: string,
  attachment: IncomingAttachment
) {
  const sha256 = createHash("sha256").update(attachment.bytes).digest("hex");
  const { data: duplicate } = await admin.from("documents")
    .select("id,storage_path,processing_status")
    .eq("organization_id", organizationId)
    .eq("sha256", sha256)
    .maybeSingle();

  let documentId = duplicate?.id as string | undefined;
  let storagePath = duplicate?.storage_path as string | undefined;

  if (!documentId || !storagePath) {
    documentId = randomUUID();
    storagePath = organizationId + "/" + documentId + "/" + attachment.filename;
    const { error: uploadError } = await admin.storage.from(BUCKET).upload(storagePath, attachment.bytes, {
      contentType: "application/pdf",
      cacheControl: "3600",
      upsert: false
    });
    if (uploadError) throw new Error("Private storage rejected an inbound PDF.");

    const { error: insertError } = await admin.from("documents").insert({
      id: documentId,
      organization_id: organizationId,
      document_type: "unknown",
      processing_status: "processing",
      file_name: attachment.filename,
      content_type: "application/pdf",
      file_size: attachment.bytes.length,
      sha256,
      storage_path: storagePath,
      uploaded_by: null
    });
    if (insertError) {
      await admin.storage.from(BUCKET).remove([storagePath]);
      throw new Error("Inbound document metadata could not be saved.");
    }
  } else if (duplicate?.processing_status === "processed" || duplicate?.processing_status === "needs_review") {
    return { duplicate: true, documentId, shipmentId: null };
  } else {
    await admin.from("documents").update({ processing_status: "processing", processing_error: null }).eq("id", documentId);
  }

  try {
    const extracted = normalizeShipmentExtraction(await extractFreightDocument(attachment.bytes, attachment.filename));
    const required = ["tracking_number", "carrier", "shipper", "consignee", "origin_port", "destination_port"] as const;
    const missing = required.filter((field) => !extracted[field]);
    let shipmentId: string | null = null;

    if (extracted.tracking_number) {
      const { data: existing } = await admin.from("shipments")
        .select("id,reference,carrier,vessel_or_flight_number,shipper,consignee,origin_port,destination_port,container_numbers,gross_weight,weight_unit,incoterms,cargo_description")
        .eq("organization_id", organizationId)
        .eq("tracking_number", extracted.tracking_number)
        .maybeSingle();

      if (existing) {
        shipmentId = existing.id as string;
        const updates: Record<string, unknown> = {};
        for (const field of ["carrier", "vessel_or_flight_number", "shipper", "consignee", "origin_port", "destination_port", "gross_weight", "weight_unit", "incoterms", "cargo_description"] as const) {
          if (existing[field] == null && extracted[field] != null) updates[field] = extracted[field];
        }
        if ((!existing.container_numbers || existing.container_numbers.length === 0) && extracted.container_numbers.length) {
          updates.container_numbers = extracted.container_numbers;
        }
        if (extracted.shipment_reference && !existing.reference) updates.reference = extracted.shipment_reference;
        if (Object.keys(updates).length) await admin.from("shipments").update(updates).eq("id", shipmentId);
      } else {
        const { data: created, error } = await admin.from("shipments").insert({
          organization_id: organizationId,
          reference: extracted.shipment_reference,
          tracking_number: extracted.tracking_number,
          carrier: extracted.carrier,
          vessel_or_flight_number: extracted.vessel_or_flight_number,
          shipper: extracted.shipper,
          consignee: extracted.consignee,
          origin_port: extracted.origin_port,
          destination_port: extracted.destination_port,
          container_numbers: extracted.container_numbers,
          gross_weight: extracted.gross_weight,
          weight_unit: ["kg", "lb", "mt", "ton"].includes(extracted.weight_unit ?? "") ? extracted.weight_unit : null,
          incoterms: extracted.incoterms,
          cargo_description: extracted.cargo_description,
          created_by: null,
          status: "document_received"
        }).select("id").single();
        if (error || !created) throw new Error("Extracted shipment could not be created.");
        shipmentId = created.id as string;
      }
    }

    const { error: documentUpdateError } = await admin.from("documents").update({
      shipment_id: shipmentId,
      document_type: extracted.document_type,
      processing_status: missing.length ? "needs_review" : "processed",
      extracted_data: extracted,
      missing_fields: missing
    }).eq("id", documentId);
    if (documentUpdateError) throw new Error("Inbound extraction could not be saved.");

    await admin.from("audit_logs").insert({
      organization_id: organizationId,
      actor_id: null,
      action: "inbound_email_document_processed",
      entity_type: "document",
      entity_id: documentId,
      metadata: { shipment_id: shipmentId, missing_fields: missing, source: "resend_or_postmark" }
    });

    return { duplicate: false, documentId, shipmentId };
  } catch (error) {
    await admin.from("documents").update({
      processing_status: "failed",
      processing_error: "Automated extraction failed. An authorized operator must review or retry the source file."
    }).eq("id", documentId);
    throw error;
  }
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) return json({ error: "Webhook payload is too large." }, 413);

    const isResend = request.headers.has("svix-id") || request.headers.has("svix-signature");
    const isPostmark = !isResend;
    if (isResend && !verifyResendSignature(rawBody, request)) return json({ error: "Invalid Resend webhook signature." }, 401);
    if (isPostmark && !verifyPostmarkBasicAuth(request)) return json({ error: "Webhook authentication failed." }, 401);

    const payload = JSON.parse(rawBody) as Record<string, unknown>;
    let provider: "resend" | "postmark";
    let providerMessageId: string;
    let sender = "";
    let subject = "";
    let recipients: string[] = [];
    let attachments: IncomingAttachment[] = [];

    if (isResend) {
      if (payload.type !== "email.received" || !payload.data || typeof payload.data !== "object") return json({ received: true, ignored: true });
      provider = "resend";
      const data = payload.data as Record<string, unknown>;
      const emailId = String(data.email_id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(emailId)) return json({ error: "Invalid received-email identifier." }, 400);
      providerMessageId = emailId;
      sender = String(data.from ?? "");
      subject = String(data.subject ?? "");
      recipients = Array.isArray(data.to) ? data.to.map(String) : [];
      attachments = await getResendAttachments(emailId);
    } else {
      provider = "postmark";
      providerMessageId = String(payload.MessageID ?? payload.MessageId ?? "");
      sender = String(payload.From ?? "");
      subject = String(payload.Subject ?? "");
      recipients = typeof payload.To === "string" ? payload.To.split(",").map((item) => item.trim()) : Array.isArray(payload.To) ? payload.To.map(String) : [];
      attachments = getPostmarkAttachments(payload);
      if (!providerMessageId) return json({ error: "Postmark MessageID is required." }, 400);
    }

    const alias = findAlias(recipients);
    if (!alias) return json({ error: "No valid Kyrqen inbound alias was found in the recipients." }, 404);

    const admin = createAdminClient();
    const { data: organization, error: organizationError } = await admin.from("organizations")
      .select("id")
      .eq("inbound_email_alias", alias)
      .maybeSingle();
    if (organizationError || !organization) return json({ error: "Unknown Kyrqen inbound alias." }, 404);

    const { data: previous } = await admin.from("inbound_email_events")
      .select("id,processing_status")
      .eq("provider", provider)
      .eq("provider_message_id", providerMessageId)
      .maybeSingle();

    if (previous?.processing_status === "processed") return json({ received: true, duplicate: true });

    let eventId = previous?.id as string | undefined;
    if (!eventId) {
      const { data: event, error } = await admin.from("inbound_email_events").insert({
        organization_id: organization.id,
        provider,
        provider_message_id: providerMessageId,
        sender: sender.slice(0, 320),
        subject: subject.slice(0, 500),
        attachments_count: attachments.length,
        processing_status: "processing"
      }).select("id").single();
      if (error || !event) {
        if (error?.code === "23505") return json({ received: true, duplicate: true });
        throw new Error("Inbound event could not be registered.");
      }
      eventId = event.id as string;
    } else {
      await admin.from("inbound_email_events").update({
        processing_status: "processing",
        processing_error: null,
        attachments_count: attachments.length
      }).eq("id", eventId);
    }

    const outcomes: Array<{ documentId: string; shipmentId: string | null; duplicate: boolean }> = [];
    const failures: string[] = [];
    for (const attachment of attachments) {
      try {
        outcomes.push(await storeAndExtract(admin, organization.id as string, attachment));
      } catch (error) {
        failures.push(error instanceof Error ? error.message : "Attachment processing failed.");
      }
    }

    const status = failures.length ? (outcomes.length ? "partial" : "failed") : "processed";
    await admin.from("inbound_email_events").update({
      processing_status: status,
      processing_error: failures.length ? failures.join("; ").slice(0, 1000) : null,
      processed_at: new Date().toISOString()
    }).eq("id", eventId);

    if (failures.length) return json({ received: true, processed: outcomes.length, failed: failures.length }, 207);
    return json({ received: true, processed: outcomes.length, documents: outcomes.length });
  } catch (error) {
    console.error("[Kyrqen] Inbound email webhook failed:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Inbound email could not be processed." }, 500);
  }
}
