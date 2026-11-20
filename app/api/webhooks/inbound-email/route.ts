import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { parseFreightPdfDeterministically } from "@/lib/extraction/pdfFreightParser";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import type { Database, Json } from "@/types/database.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BUCKET = "shipment-documents";
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
const MAX_ATTACHMENTS = 5;
const MAX_TOTAL_BYTES = 12 * 1024 * 1024;

type MailAttachment = {
  Name?: string;
  ContentType?: string;
  Content?: string;
  ContentLength?: number;
};

type InboundEmail = {
  MessageID?: string;
  From?: string;
  To?: string;
  ToFull?: Array<{ Email?: string }>;
  Attachments?: MailAttachment[];
};

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function safeEquals(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function authorized(request: Request): boolean {
  const secret = process.env.POSTMARK_INBOUND_WEBHOOK_TOKEN;
  if (!secret) return false;

  const authorization = request.headers.get("authorization") ?? "";
  let provided = "";

  if (authorization.startsWith("Bearer ")) {
    provided = authorization.slice(7).trim();
  } else if (authorization.startsWith("Basic ")) {
    try {
      const decoded = Buffer.from(authorization.slice(6).trim(), "base64").toString("utf8");
      const separator = decoded.indexOf(":");
      if (separator >= 0 && decoded.slice(0, separator) === "kyrqen") {
        provided = decoded.slice(separator + 1);
      }
    } catch {
      return false;
    }
  }

  return Boolean(provided) && safeEquals(provided, secret);
}

function recipients(payload: InboundEmail): string[] {
  const full = (payload.ToFull ?? [])
    .map((item) => item.Email?.trim().toLowerCase())
    .filter((value): value is string => Boolean(value));

  const raw = (payload.To ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return [...new Set([...full, ...raw])];
}

function localPartForKyrqenAlias(email: string, domain: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1 || email.slice(at + 1) !== domain.toLowerCase()) return null;
  const localPart = email.slice(0, at);
  return /^[a-z0-9-]{8,80}$/.test(localPart) ? localPart : null;
}

function requiredMissingFields(
  extraction: Record<string, unknown>,
  invalidContainers: boolean
): string[] {
  const documentType = String(extraction.document_type ?? "unknown");
  const shipmentReference = extraction.bill_of_lading_number
    ?? extraction.house_bill_of_lading_number
    ?? extraction.booking_reference
    ?? extraction.shipment_reference
    ?? extraction.tracking_number;
  const required: Record<string, string[]> = {
    bill_of_lading: ["shipper", "consignee", "origin_port", "destination_port"],
    commercial_invoice: ["shipper", "consignee", "declared_value", "declared_currency"],
    packing_list: ["package_count", "gross_weight", "weight_unit"],
    customs_declaration: ["shipper", "consignee", "hs_codes"]
  };
  const missing: string[] = [];

  if (!shipmentReference && documentType !== "commercial_invoice") missing.push("shipment_reference_or_container");
  for (const key of required[documentType] ?? ["shipment_reference"]) {
    const value = extraction[key];
    if (value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) {
      missing.push(key);
    }
  }

  const packageCount = extraction.package_count;
  if (packageCount !== null && packageCount !== undefined && !Number.isSafeInteger(packageCount)) {
    missing.push("package_count_must_be_integer");
  }

  const gross = typeof extraction.gross_weight === "number" ? extraction.gross_weight : null;
  const net = typeof extraction.net_weight === "number" ? extraction.net_weight : null;
  if (gross !== null && net !== null && net > gross) missing.push("net_weight_exceeds_gross_weight");
  if (invalidContainers) missing.push("container_numbers_invalid_check_digit");
  return [...new Set(missing)];
}

export async function POST(request: Request) {
  if (!authorized(request)) return json({ error: "Webhook authentication failed." }, 401);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const inboundDomain = (process.env.KYRQEN_INBOUND_EMAIL_DOMAIN ?? "in.kyrqen.io").toLowerCase();

  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Inbound email storage is not configured." }, 503);
  }
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(inboundDomain)) {
    return json({ error: "KYRQEN_INBOUND_EMAIL_DOMAIN is invalid." }, 500);
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 18 * 1024 * 1024) return json({ error: "Inbound message is too large." }, 413);

  let payload: InboundEmail;
  try {
    payload = await request.json() as InboundEmail;
  } catch {
    return json({ error: "Invalid inbound email payload." }, 400);
  }

  if (!payload || typeof payload !== "object" || !Array.isArray(payload.Attachments)) {
    return json({ error: "Inbound payload must include an Attachments array." }, 400);
  }

  const aliasParts = recipients(payload)
    .map((email) => localPartForKyrqenAlias(email, inboundDomain))
    .filter((value): value is string => Boolean(value));

  if (aliasParts.length !== 1) {
    return json({ error: "Exactly one valid Kyrqen workspace recipient is required." }, 400);
  }

  const service = createSupabaseClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const { data: organization, error: organizationError } = await service
    .from("organizations")
    .select("id, inbound_email_alias")
    .eq("inbound_email_alias", aliasParts[0])
    .maybeSingle();

  if (organizationError || !organization) {
    return json({ error: "The inbound address is not mapped to a Kyrqen workspace." }, 404);
  }

  const messageId = payload.MessageID?.trim().slice(0, 200) || randomUUID();
  const attachments = payload.Attachments
    .filter((item) => item.ContentType?.toLowerCase() === "application/pdf" && typeof item.Content === "string")
    .slice(0, MAX_ATTACHMENTS);

  if (!attachments.length) return json({ success: true, accepted: 0, ignored: payload.Attachments.length });

  let totalBytes = 0;
  let accepted = 0;
  const outcomes: Array<{ fileName: string; status: string }> = [];

  for (const attachment of attachments) {
    const fileName = (attachment.Name?.split(/[\\/]/).pop() ?? "inbound.pdf")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 100) || "inbound.pdf";

    let bytes: Buffer;
    try {
      const base64 = attachment.Content!.replace(/\s/g, "");
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length % 4 === 1) {
        outcomes.push({ fileName, status: "rejected_invalid_base64" });
        continue;
      }
      bytes = Buffer.from(base64, "base64");
    } catch {
      outcomes.push({ fileName, status: "rejected_invalid_base64" });
      continue;
    }

    if (!bytes.length || bytes.length > MAX_ATTACHMENT_BYTES || !bytes.subarray(0, 1024).includes(Buffer.from("%PDF-"))) {
      outcomes.push({ fileName, status: "rejected_invalid_pdf_or_size" });
      continue;
    }

    totalBytes += bytes.length;
    if (totalBytes > MAX_TOTAL_BYTES) {
      outcomes.push({ fileName, status: "rejected_total_size_limit" });
      break;
    }

    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const { data: duplicate, error: duplicateError } = await service
      .from("documents")
      .select("id")
      .eq("organization_id", organization.id)
      .eq("sha256", sha256)
      .limit(1)
      .maybeSingle();

    if (duplicateError) {
      outcomes.push({ fileName, status: "storage_check_failed" });
      continue;
    }
    if (duplicate) {
      outcomes.push({ fileName, status: "duplicate_existing_document" });
      continue;
    }

    const documentId = randomUUID();
    const storagePath = organization.id + "/" + documentId + "/" + fileName;

    const { error: uploadError } = await service.storage
      .from(BUCKET)
      .upload(storagePath, bytes, {
        contentType: "application/pdf",
        cacheControl: "3600",
        upsert: false
      });

    if (uploadError) {
      outcomes.push({ fileName, status: "private_storage_upload_failed" });
      continue;
    }

    let extraction: Record<string, unknown>;
    let evidence: Record<string, unknown>;
    let missingFields: string[];
    let invalidContainer = false;
    let warning: string | null = null;

    try {
      const parsed = await parseFreightPdfDeterministically(new Uint8Array(bytes), fileName);
      extraction = {
        ...parsed.extraction,
        trade_terms: parsed.extraction.incoterms
      };
      evidence = parsed.fieldEvidence as unknown as Record<string, unknown>;

      invalidContainer = parsed.extraction.container_numbers.some((item) =>
        !validateISO6346ContainerNumber(item).valid
      );
      missingFields = requiredMissingFields(extraction, invalidContainer);
      if (parsed.text.length === 0) {
        missingFields.push("readable_pdf_text_layer_required");
      }
      if (parsed.warnings.length) warning = parsed.warnings.join(" ").slice(0, 800);
    } catch (error) {
      extraction = {};
      evidence = {};
      missingFields = ["manual_extraction_required"];
      warning = error instanceof Error ? error.message.slice(0, 800) : "Local PDF parsing failed.";
    }

    const processingStatus = extraction.document_type && extraction.document_type !== "unknown" && missingFields.length === 0
      ? "processed"
      : "needs_review";

    const { error: insertError } = await service.from("documents").insert({
      id: documentId,
      organization_id: organization.id,
      document_type: (extraction.document_type as Database["public"]["Enums"]["document_type"]) ?? "unknown",
      processing_status: processingStatus as Database["public"]["Enums"]["document_status"],
      file_name: fileName,
      content_type: "application/pdf",
      file_size: bytes.length,
      sha256,
      storage_path: storagePath,
      extracted_data: extraction as Json,
      field_evidence: evidence as Json,
      extraction_provider: "deterministic_pdf_text",
      missing_fields: missingFields,
      processing_error: warning,
      extraction_review_status: "pending",
      source_email_message_id: messageId,
      source_email_attachment_name: fileName,
      uploaded_by: null
    });

    if (insertError) {
      await service.storage.from(BUCKET).remove([storagePath]);
      outcomes.push({ fileName, status: "document_registration_failed" });
      continue;
    }

    await service.from("audit_logs").insert({
      organization_id: organization.id,
      actor_id: null,
      action: "document.received_by_email",
      entity_type: "document",
      entity_id: documentId,
      metadata: { provider: "postmark_inbound", message_id: messageId, sha256 }
    });

    accepted += 1;
    outcomes.push({ fileName, status: processingStatus });
  }

  return json({
    success: true,
    accepted,
    ignored: payload.Attachments.length - attachments.length,
    outcomes
  }, 202);
}
