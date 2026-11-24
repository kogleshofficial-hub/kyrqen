import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database.types";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import { normalizeWeightToKg, validateUniversalDocumentFields } from "@/lib/validators";
import type { LogisticsGoodsItem } from "@/types/logistics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DOCUMENT_TYPES = [
  "bill_of_lading",
  "commercial_invoice",
  "packing_list",
  "customs_declaration",
  "consignment_note",
  "delivery_order",
  "air_waybill",
  "other",
  "unknown"
] as const;

const GoodsItemSchema = z.object({
  description: z.string().trim().min(1).max(500),
  quantity: z.number().finite().nonnegative().nullable(),
  unit: z.string().trim().max(60).nullable(),
  hs_code: z.string().trim().max(20).nullable(),
  country_of_origin: z.string().trim().max(100).nullable()
}).strict();

const PatchSchema = z.object({
  document_type: z.enum(DOCUMENT_TYPES),
  extracted_data: z.record(z.string(), z.unknown()),
  edited_fields: z.array(z.string().max(80)).max(80).optional()
}).strict();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 2000) : null;
}

function numeric(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function arrayOfStrings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean)
    : [];
}

function validateDraft(documentType: typeof DOCUMENT_TYPES[number], data: Record<string, unknown>) {
  const reference = text(data.primary_reference_number)
    ?? text(data.bill_of_lading_number)
    ?? text(data.house_bill_of_lading_number)
    ?? text(data.air_waybill_number)
    ?? text(data.invoice_number)
    ?? text(data.booking_reference)
    ?? text(data.shipment_reference)
    ?? text(data.tracking_number);

  const containerNumbers = arrayOfStrings(data.container_numbers);
  const invalidContainers = containerNumbers.filter((number) => !validateISO6346ContainerNumber(number).valid);

  return {
    reference,
    missing_fields: validateUniversalDocumentFields(documentType, data),
    invalid_container_numbers: invalidContainers
  };
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await params;
  if (!UUID_PATTERN.test(documentId)) return json({ error: "Document not found." }, 404);

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return json({ error: "Authentication required." }, 401);

  const { data: document, error } = await supabase
    .from("documents")
    .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, extracted_data, field_evidence, missing_fields, file_name, content_type, sha256")
    .eq("id", documentId)
    .maybeSingle();

  if (error || !document) return json({ error: "Document not found." }, 404);

  return json({
    document: {
      ...document,
      extracted_data: document.extracted_data && typeof document.extracted_data === "object"
        ? document.extracted_data
        : {}
    }
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await params;
  if (!UUID_PATTERN.test(documentId)) return json({ error: "Document not found." }, 404);
  if (request.headers.get("x-kyrqen-request") !== "1") return json({ error: "Request verification failed." }, 403);
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 160 * 1024) return json({ error: "Review request is too large." }, 413);

  const origin = request.headers.get("origin");
  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL;
  if (origin && configuredOrigin) {
    try {
      if (new URL(origin).origin !== new URL(configuredOrigin).origin) return json({ error: "Cross-origin requests are not accepted." }, 403);
    } catch {
      return json({ error: "Invalid request origin." }, 403);
    }
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return json({ error: "Expected a JSON request." }, 400); }

  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid review data." }, 400);

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return json({ error: "Authentication required." }, 401);

  const { data: document, error: documentError } = await supabase
    .from("documents")
    .select("id, organization_id, shipment_id, extraction_review_status, field_evidence")
    .eq("id", documentId)
    .maybeSingle();

  if (documentError || !document) return json({ error: "Document not found." }, 404);
  if (document.extraction_review_status !== "pending" || document.shipment_id) {
    return json({ error: "Only unapproved, unlinked document drafts can be edited." }, 409);
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", document.organization_id)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (membershipError) return json({ error: "Unable to verify workspace permissions." }, 500);
  if (!membership || !["owner", "admin", "ops"].includes(membership.role)) {
    return json({ error: "Only workspace owners, admins or operations members can edit document drafts." }, 403);
  }

  const current = parsed.data.extracted_data;
  const grossWeight = numeric(current.gross_weight);
  const netWeight = numeric(current.net_weight);
  const weightUnit = text(current.weight_unit)?.toLowerCase() ?? null;
  const netWeightUnit = text(current.net_weight_unit)?.toLowerCase() ?? weightUnit;
  const parsedGoodsItems = z.array(GoodsItemSchema).max(100).safeParse(current.goods_items ?? []);
  if (!parsedGoodsItems.success) {
    return json({ error: "One or more goods line items are invalid. Check each description, quantity, unit, HS code and origin." }, 400);
  }
  const normalizedGoodsItems: LogisticsGoodsItem[] = parsedGoodsItems.data.map((item) => ({
    description: item.description,
    quantity: item.quantity,
    unit: item.unit,
    hs_code: item.hs_code,
    country_of_origin: item.country_of_origin
  }));
  const normalized: Record<string, unknown> = {
    ...current,
    document_type: parsed.data.document_type,
    primary_reference_number: (parsed.data.edited_fields ?? []).includes("primary_reference_number")
      ? text(current.primary_reference_number)
      : parsed.data.document_type === "bill_of_lading"
        ? text(current.bill_of_lading_number) ?? text(current.house_bill_of_lading_number) ?? text(current.primary_reference_number)
        : parsed.data.document_type === "air_waybill"
          ? text(current.air_waybill_number) ?? text(current.primary_reference_number)
          : parsed.data.document_type === "commercial_invoice"
            ? text(current.invoice_number) ?? text(current.primary_reference_number)
            : text(current.shipment_reference) ?? text(current.booking_reference) ?? text(current.tracking_number) ?? text(current.primary_reference_number),
    shipper: text(current.shipper),
    consignee: text(current.consignee),
    origin_port: text(current.origin_port),
    destination_port: text(current.destination_port),
    container_numbers: arrayOfStrings(current.container_numbers),
    hs_codes: [...new Set([
      ...arrayOfStrings(current.hs_codes),
      ...normalizedGoodsItems.map((item) => item.hs_code?.replace(/[. -]/g, "") ?? "")
    ].filter((code) => /^\d{6}(?:\d{2}(?:\d{2})?)?$/.test(code)))],
    gross_weight: grossWeight,
    gross_weight_kg: normalizeWeightToKg(grossWeight, weightUnit),
    weight_unit: weightUnit,
    net_weight: netWeight,
    net_weight_kg: normalizeWeightToKg(netWeight, netWeightUnit),
    net_weight_unit: netWeightUnit,
    package_count: numeric(current.package_count),
    declared_value: numeric(current.declared_value),
    declared_currency: text(current.declared_currency)?.toUpperCase() ?? null,
    incoterms: text(current.incoterms)?.toUpperCase() ?? null,
    country_of_origin: text(current.country_of_origin),
    goods_items: normalizedGoodsItems
  };

  const validation = validateDraft(parsed.data.document_type, normalized);
  const previousEvidence = document.field_evidence && typeof document.field_evidence === "object"
    ? document.field_evidence as Record<string, unknown>
    : {};
  const fieldEvidence = { ...previousEvidence };
  for (const field of parsed.data.edited_fields ?? []) {
    fieldEvidence[field] = {
      value: normalized[field] ?? null,
      confidence: null,
      confidence_basis: null,
      source_snippet: null,
      source_line: null,
      matched_label: null,
      line_number: null,
      method: "manual_user_review",
      source: "manual_user_review"
    };
  }

  const processingStatus = validation.missing_fields.length === 0 ? "processed" : "needs_review";
  const { data: updatedDocument, error: updateError } = await supabase
    .from("documents")
    .update({
      document_type: parsed.data.document_type,
      extracted_data: normalized as unknown as Json,
      field_evidence: fieldEvidence as unknown as Json,
      missing_fields: validation.missing_fields,
      processing_status: processingStatus
    })
    .eq("id", documentId)
    .eq("organization_id", document.organization_id)
    .eq("extraction_review_status", "pending")
    .is("shipment_id", null)
    .select("id")
    .maybeSingle();

  if (updateError) {
    console.error("[Kyrqen] Manual document review update failed:", updateError.code);
    return json({ error: "The document draft could not be saved." }, 500);
  }
  if (!updatedDocument) {
    return json({ error: "This document was approved or changed while you were editing it. Reload the review before making further changes." }, 409);
  }

  return json({
    success: true,
    document_id: documentId,
    document_type: parsed.data.document_type,
    processing_status: processingStatus,
    missing_fields: validation.missing_fields,
    invalid_container_numbers: validation.invalid_container_numbers,
    note: "Changes are saved as a draft. An authorized operator must still approve the document."
  });
}
