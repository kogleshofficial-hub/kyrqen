import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database.types";
import { validateLogisticsDocument } from "@/lib/validators";
import { createLogisticsFieldRecords, type LogisticsDocumentType, type TransportMode } from "@/types/logistics";
import {
  toLogisticsFieldValues,
  type UniversalExtractionSupplement
} from "@/lib/extraction/universalLogistics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const RequestSchema = z.object({
  document_type: z.enum([
    "consignment_note",
    "commercial_invoice",
    "delivery_order",
    "packing_list",
    "bill_of_lading",
    "air_waybill",
    "customs_declaration",
    "other",
    "unknown"
  ]),
  extracted_data: z.record(z.string(), z.unknown())
}).strict();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function sameOrigin(request: Request): boolean {
  if (request.headers.get("x-kyrqen-request") !== "1") return false;
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function textValue(record: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 2000);
  }
  return null;
}

function stringArray(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim().toUpperCase()))].slice(0, 100);
}

function validTransportMode(value: unknown): TransportMode {
  return value === "sea" || value === "road" || value === "air" || value === "multimodal"
    ? value
    : "unknown";
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ documentId: string }> }
) {
  if (!sameOrigin(request)) return json({ error: "Request verification failed." }, 403);

  const { documentId } = await params;
  if (!UUID_PATTERN.test(documentId)) return json({ error: "Document not found." }, 404);

  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return json({ error: "Expected application/json." }, 415);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "A valid JSON request body is required." }, 400);
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) return json({ error: "The document type or extracted fields are invalid." }, 400);

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const { data: document, error: documentError } = await supabase
    .from("documents")
    .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, extracted_data, field_evidence")
    .eq("id", documentId)
    .maybeSingle();

  if (documentError || !document) return json({ error: "Document not found in an accessible workspace." }, 404);
  if (document.shipment_id || document.extraction_review_status !== "pending") {
    return json({ error: "Only unlinked documents awaiting human review can be edited." }, 409);
  }
  if (document.processing_status !== "processed" && document.processing_status !== "needs_review") {
    return json({ error: "This document is not in an editable review state." }, 409);
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", document.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError || !membership) return json({ error: "Workspace membership could not be verified." }, 403);
  if (!["owner", "admin", "ops"].includes(membership.role)) {
    return json({ error: "Your workspace role cannot edit document extractions." }, 403);
  }

  const previous = document.extracted_data && typeof document.extracted_data === "object"
    ? document.extracted_data as Record<string, unknown>
    : {};
  const next = { ...previous, ...parsed.data.extracted_data };
  const docType = parsed.data.document_type as LogisticsDocumentType;
  const reference = textValue(next,
    "primary_reference_number",
    "bill_of_lading_number",
    "house_bill_of_lading_number",
    "booking_reference",
    "shipment_reference",
    "tracking_number"
  );
  const editedGrossWeight = typeof next.gross_weight_kg === "number" && Number.isFinite(next.gross_weight_kg)
    ? next.gross_weight_kg
    : null;
  const editedAmount = typeof next.total_amount === "number" && Number.isFinite(next.total_amount)
    ? next.total_amount
    : null;

  const supplement: UniversalExtractionSupplement = {
    document_type: docType,
    primary_reference_number: reference,
    transport_mode: validTransportMode(next.transport_mode),
    vehicle_plate_number: textValue(next, "vehicle_plate_number"),
    driver_name: textValue(next, "driver_name")
  };

  const legacyCompatible = {
    ...next,
    primary_reference_number: reference,
    shipment_reference: reference ?? textValue(next, "shipment_reference"),
    shipper: textValue(next, "shipper_or_seller", "shipper"),
    consignee: textValue(next, "consignee_or_buyer", "consignee"),
    origin_port: textValue(next, "origin", "origin_port"),
    destination_port: textValue(next, "destination", "destination_port"),
    vessel_or_flight_number: textValue(next, "vessel_or_flight", "vessel_or_flight_number"),
    gross_weight: editedGrossWeight ?? (typeof next.gross_weight === "number" ? next.gross_weight : null),
    weight_unit: editedGrossWeight !== null ? "kg" : next.weight_unit,
    declared_value: editedAmount ?? (typeof next.declared_value === "number" ? next.declared_value : null),
    declared_currency: textValue(next, "currency", "declared_currency")?.toUpperCase() ?? null
  };

  const logisticsValues = toLogisticsFieldValues(legacyCompatible, supplement);
  const validation = validateLogisticsDocument(logisticsValues);
  const missingFields = [...validation.missing_fields];

  const hsCodes = stringArray(next, "hs_codes");
  if (docType === "customs_declaration" && hsCodes.length === 0) {
    missingFields.push("hs_codes");
  }

  const logisticsFields = createLogisticsFieldRecords(logisticsValues, "");
  const normalizedExtraction = {
    ...legacyCompatible,
    ...logisticsValues,
    primary_reference_number: reference,
    shipment_reference: reference ?? textValue(legacyCompatible, "shipment_reference"),
    container_numbers: stringArray(next, "container_numbers"),
    hs_codes: hsCodes,
    logistics_fields: logisticsFields
  };

  const existingEvidence = document.field_evidence && typeof document.field_evidence === "object"
    ? document.field_evidence as Record<string, unknown>
    : {};
  const nextEvidence = {
    ...existingEvidence,
    logistics_fields: logisticsFields
  };

  const { data: updateResult, error: updateError } = await supabase.rpc("update_kyrqen_document_draft", {
    p_document_id: documentId,
    p_document_type: docType,
    p_extracted_data: normalizedExtraction as Json,
    p_field_evidence: nextEvidence as Json,
    p_missing_fields: [...new Set(missingFields)]
  });

  if (updateError) {
    console.error("[Kyrqen] Document draft update failed:", updateError.code);
    const status = updateError.code === "42501" ? 403 : updateError.code === "55000" ? 409 : 500;
    return json({ error: "The document draft could not be saved. Refresh the review workspace and try again." }, status);
  }

  return json({
    success: true,
    documentId,
    processingStatus: (updateResult as { processing_status?: string } | null)?.processing_status ?? (
      missingFields.length === 0 ? "processed" : "needs_review"
    ),
    missingFields: [...new Set(missingFields)],
    warnings: validation.warnings
  });
}
