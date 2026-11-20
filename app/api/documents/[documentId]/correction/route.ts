import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import type { Json } from "@/types/database.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DocumentTypeSchema = z.enum([
  "bill_of_lading",
  "commercial_invoice",
  "packing_list",
  "customs_declaration",
  "other",
  "unknown"
]);

const CorrectionSchema = z.object({
  document_type: DocumentTypeSchema,
  shipment_reference: z.string().max(300),
  bill_of_lading_number: z.string().max(300),
  house_bill_of_lading_number: z.string().max(300),
  booking_reference: z.string().max(300),
  tracking_number: z.string().max(300),
  carrier: z.string().max(300),
  scac: z.string().max(20),
  vessel_or_flight_number: z.string().max(300),
  shipper: z.string().max(1000),
  consignee: z.string().max(1000),
  notify_party: z.string().max(1000),
  origin_port: z.string().max(300),
  destination_port: z.string().max(300),
  origin_unlocode: z.string().max(10),
  destination_unlocode: z.string().max(10),
  container_numbers: z.string().max(3000),
  gross_weight: z.string().max(40),
  weight_unit: z.string().max(20),
  net_weight: z.string().max(40),
  net_weight_unit: z.string().max(20),
  package_count: z.string().max(40),
  package_unit: z.string().max(80),
  measurement_cbm: z.string().max(40),
  incoterms: z.string().max(40),
  trade_terms: z.string().max(200),
  freight_payment_terms: z.string().max(30),
  declared_value: z.string().max(40),
  declared_currency: z.string().max(10),
  hs_codes: z.string().max(1000),
  cargo_description: z.string().max(2000)
}).strict();

type Corrections = z.infer<typeof CorrectionSchema>;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function textOrNull(value: string): string | null {
  const result = value.trim();
  return result ? result : null;
}

function numberOrNull(value: string): number | null {
  const result = value.trim();
  if (!result) return null;
  const numeric = Number(result.replace(/,/g, ""));
  return Number.isFinite(numeric) ? numeric : null;
}

function list(value: string): string[] {
  return [...new Set(value.split(/[,\n;]/).map((item) => item.trim()).filter(Boolean))];
}

function validWeightUnit(value: string | null): "kg" | "lb" | "mt" | "ton" | null {
  const normalized = value?.toLowerCase().replace(/[.\s]/g, "") ?? "";
  if (["kg", "kgs", "kilogram", "kilograms"].includes(normalized)) return "kg";
  if (["lb", "lbs", "pound", "pounds"].includes(normalized)) return "lb";
  if (["mt", "tonne", "tonnes", "metricton", "metrictons"].includes(normalized)) return "mt";
  if (["ton", "tons", "shortton", "shorttons"].includes(normalized)) return "ton";
  return null;
}

function csvSafeCode(value: string | null): string | null {
  return value?.toUpperCase().replace(/\s+/g, "") ?? null;
}

const REQUIRED_FIELDS: Record<string, string[]> = {
  bill_of_lading: ["shipper", "consignee", "origin_port", "destination_port"],
  commercial_invoice: ["shipper", "consignee", "declared_value", "declared_currency"],
  packing_list: ["package_count", "gross_weight", "weight_unit"],
  customs_declaration: ["shipper", "consignee", "hs_codes"]
};

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(documentId)) {
    return json({ error: "Document not found." }, 404);
  }

  if (request.headers.get("x-kyrqen-request") !== "1") {
    return json({ error: "Request verification failed." }, 403);
  }

  const origin = request.headers.get("origin");
  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL;
  if (!origin || !configuredOrigin) return json({ error: "Request origin could not be verified." }, 403);
  try {
    if (new URL(origin).origin !== new URL(configuredOrigin).origin) {
      return json({ error: "Cross-origin requests are not accepted." }, 403);
    }
  } catch {
    return json({ error: "Invalid request origin." }, 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "A JSON correction body is required." }, 400);
  }

  const parsed = CorrectionSchema.safeParse(body);
  if (!parsed.success) return json({ error: "One or more correction fields are invalid." }, 400);

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const { data: document, error: documentError } = await supabase
    .from("documents")
    .select("id, organization_id, shipment_id, document_type, extracted_data, field_evidence, extraction_review_status")
    .eq("id", documentId)
    .maybeSingle();

  if (documentError || !document) return json({ error: "Document not found." }, 404);
  if (document.shipment_id || document.extraction_review_status !== "pending") {
    return json({ error: "Only unlinked documents awaiting review can be corrected." }, 409);
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", document.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError || !membership) return json({ error: "Workspace membership could not be verified." }, 403);
  if (!["owner", "admin", "ops"].includes(membership.role)) {
    return json({ error: "Your workspace role cannot correct document drafts." }, 403);
  }

  const values: Corrections = parsed.data;
  const containers = list(values.container_numbers).map((value) => value.toUpperCase());
  const hsCodes = list(values.hs_codes).map((value) => value.replace(/[.\s-]/g, ""));
  const grossWeight = numberOrNull(values.gross_weight);
  const netWeight = numberOrNull(values.net_weight);
  const packageCount = numberOrNull(values.package_count);
  const declaredValue = numberOrNull(values.declared_value);
  const measurementCbm = numberOrNull(values.measurement_cbm);
  const weightUnit = validWeightUnit(textOrNull(values.weight_unit));
  const netWeightUnit = validWeightUnit(textOrNull(values.net_weight_unit));
  const tradeTerms = textOrNull(values.trade_terms) ?? textOrNull(values.incoterms);
  const incotermMatch = tradeTerms?.toUpperCase().match(/\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/);
  const declaredCurrency = csvSafeCode(textOrNull(values.declared_currency));
  const scac = csvSafeCode(textOrNull(values.scac));
  const originLocode = csvSafeCode(textOrNull(values.origin_unlocode));
  const destinationLocode = csvSafeCode(textOrNull(values.destination_unlocode));

  const invalidContainers = containers.filter((value) => !validateISO6346ContainerNumber(value).valid);
  const invalidHsCodes = hsCodes.some((value) => !/^\d{6}(?:\d{2}(?:\d{2})?)?$/.test(value));
  const invalidPackageCount = packageCount !== null && (!Number.isSafeInteger(packageCount) || packageCount < 0);
  const invalidGrossWeight = values.gross_weight.trim() !== "" && (grossWeight === null || grossWeight <= 0);
  const invalidNetWeight = values.net_weight.trim() !== "" && (netWeight === null || netWeight <= 0);
  const invalidDeclaredValue = values.declared_value.trim() !== "" && (declaredValue === null || declaredValue < 0);
  const invalidMeasurement = values.measurement_cbm.trim() !== "" && (measurementCbm === null || measurementCbm < 0);
  const invalidCurrency = declaredCurrency !== null && !/^[A-Z]{3}$/.test(declaredCurrency);
  const invalidScac = scac !== null && !/^[A-Z0-9]{4}$/.test(scac);
  const invalidOriginLocode = originLocode !== null && !/^[A-Z]{2}[A-Z0-9]{3}$/.test(originLocode);
  const invalidDestinationLocode = destinationLocode !== null && !/^[A-Z]{2}[A-Z0-9]{3}$/.test(destinationLocode);

  if (
    invalidContainers.length ||
    invalidHsCodes ||
    invalidPackageCount ||
    invalidGrossWeight ||
    invalidNetWeight ||
    invalidDeclaredValue ||
    invalidMeasurement ||
    invalidCurrency ||
    invalidScac ||
    invalidOriginLocode ||
    invalidDestinationLocode
  ) {
    return json({
      error: "Some values failed format or numeric validation. Correct them before saving.",
      invalid_container_numbers: invalidContainers
    }, 422);
  }

  const reference =
    textOrNull(values.bill_of_lading_number) ??
    textOrNull(values.house_bill_of_lading_number) ??
    textOrNull(values.booking_reference) ??
    textOrNull(values.shipment_reference) ??
    textOrNull(values.tracking_number);

  const extraction = {
    ...(document.extracted_data && typeof document.extracted_data === "object"
      ? document.extracted_data as Record<string, unknown>
      : {}),
    document_type: values.document_type,
    shipment_reference: textOrNull(values.shipment_reference),
    bill_of_lading_number: csvSafeCode(textOrNull(values.bill_of_lading_number)),
    house_bill_of_lading_number: csvSafeCode(textOrNull(values.house_bill_of_lading_number)),
    booking_reference: csvSafeCode(textOrNull(values.booking_reference)),
    tracking_number: csvSafeCode(textOrNull(values.tracking_number)),
    carrier: textOrNull(values.carrier),
    scac,
    vessel_or_flight_number: textOrNull(values.vessel_or_flight_number),
    shipper: textOrNull(values.shipper),
    consignee: textOrNull(values.consignee),
    notify_party: textOrNull(values.notify_party),
    origin_port: textOrNull(values.origin_port),
    destination_port: textOrNull(values.destination_port),
    origin_unlocode: originLocode,
    destination_unlocode: destinationLocode,
    container_numbers: containers,
    gross_weight: grossWeight,
    weight_unit: weightUnit,
    net_weight: netWeight,
    net_weight_unit: netWeightUnit,
    package_count: packageCount,
    package_unit: textOrNull(values.package_unit)?.toLowerCase() ?? null,
    measurement_cbm: measurementCbm,
    incoterms: incotermMatch?.[1] ?? null,
    trade_terms: tradeTerms,
    freight_payment_terms: ["prepaid", "collect", "third_party"].includes(values.freight_payment_terms)
      ? values.freight_payment_terms
      : null,
    declared_value: declaredValue,
    declared_currency: declaredCurrency,
    hs_codes: hsCodes,
    cargo_description: textOrNull(values.cargo_description)
  };

  const extractionRecord = extraction as Record<string, unknown>;
  const requiredFields = REQUIRED_FIELDS[values.document_type] ?? [];
  const missingFields: string[] = [];
  if (!reference && values.document_type !== "commercial_invoice") missingFields.push("shipment_reference_or_tracking_number");

  for (const key of requiredFields) {
    const value = extractionRecord[key];
    if (value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) {
      missingFields.push(key);
    }
  }

  if (values.document_type === "packing_list" && !Number.isSafeInteger(packageCount)) {
    missingFields.push("package_count_must_be_integer");
  }
  if (containers.length && invalidContainers.length) missingFields.push("container_numbers_invalid_check_digit");
  if (grossWeight !== null && netWeight !== null && netWeight > grossWeight) {
    missingFields.push("net_weight_exceeds_gross_weight");
  }
  if (values.document_type === "customs_declaration" && invalidHsCodes) missingFields.push("hs_codes_invalid_format");

  const currentEvidence = document.field_evidence && typeof document.field_evidence === "object"
    ? document.field_evidence as Record<string, unknown>
    : {};
  const manualFields = [
    "document_type", "shipment_reference", "bill_of_lading_number", "house_bill_of_lading_number",
    "booking_reference", "tracking_number", "carrier", "scac", "vessel_or_flight_number",
    "shipper", "consignee", "notify_party", "origin_port", "destination_port",
    "origin_unlocode", "destination_unlocode", "container_numbers", "gross_weight",
    "weight_unit", "net_weight", "net_weight_unit", "package_count", "package_unit",
    "measurement_cbm", "incoterms", "trade_terms", "freight_payment_terms",
    "declared_value", "declared_currency", "hs_codes", "cargo_description"
  ];
  const originalExtraction = document.extracted_data && typeof document.extracted_data === "object"
    ? document.extracted_data as Record<string, unknown>
    : {};
  const changedFields = manualFields.filter((key) =>
    JSON.stringify(originalExtraction[key] ?? null) !== JSON.stringify(extractionRecord[key] ?? null)
  );
  const fieldEvidence = { ...currentEvidence };
  for (const key of changedFields) {
    fieldEvidence[key] = {
      source_line: "",
      matched_label: "Operator correction — verify in source PDF",
      line_number: 0,
      method: "manual_correction"
    };
  }

  const { error: updateError } = await supabase
    .from("documents")
    .update({
      document_type: values.document_type,
      extracted_data: extraction as Json,
      field_evidence: fieldEvidence as Json,
      missing_fields: [...new Set(missingFields)],
      processing_status: missingFields.length ? "needs_review" : "processed",
      processing_error: "Operator-edited draft. Re-check every changed value against the original source before approval."
    })
    .eq("id", documentId)
    .eq("organization_id", document.organization_id)
    .eq("extraction_review_status", "pending");

  if (updateError) {
    console.error("[Kyrqen] Document correction failed:", updateError.code);
    return json({ error: "The corrected draft could not be saved." }, 500);
  }

  const { error: auditError } = await supabase.from("audit_logs").insert({
    organization_id: document.organization_id,
    actor_id: authData.user.id,
    action: "document.draft_corrected",
    entity_type: "document",
    entity_id: documentId,
    metadata: {
      corrected_fields: changedFields,
      processing_status: missingFields.length ? "needs_review" : "processed"
    }
  });

  if (auditError) {
    return json({ error: "The draft was saved, but the correction audit event could not be recorded. Do not approve until an administrator reviews the audit state." }, 500);
  }

  return json({
    success: true,
    processing_status: missingFields.length ? "needs_review" : "processed",
    missing_fields: [...new Set(missingFields)]
  });
}
