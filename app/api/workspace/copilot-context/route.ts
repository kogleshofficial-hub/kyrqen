import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export async function GET() {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();

  if (authError || !auth.user) {
    return NextResponse.json({ error: "Authentication required." }, {
      status: 401,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  const { data: organizations, error: organizationError } = await supabase
    .from("organizations")
    .select("id, name")
    .order("created_at", { ascending: true })
    .limit(100);

  if (organizationError) {
    return NextResponse.json({ error: "Workspace context could not be loaded." }, {
      status: 503,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  const organizationIds = (organizations ?? []).map((item) => item.id);
  if (!organizationIds.length) {
    return NextResponse.json({
      userEmail: auth.user.email ?? "",
      workspaceName: "Workspace",
      shipmentCount: 0,
      documentCount: 0,
      pendingCount: 0,
      discrepancyCount: 0,
      documents: [],
      shipments: [],
      discrepancies: []
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const [shipmentResult, documentResult, pendingResult, discrepancyResult] = await Promise.all([
    supabase.from("shipments")
      .select("id, reference, bill_of_lading_number, air_waybill_number, container_numbers, incoterms, freight_payment_terms, origin_unlocode, destination_unlocode, gross_weight, weight_unit, net_weight, net_weight_unit", { count: "exact" })
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase.from("documents")
      .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, file_name, missing_fields, processing_error, extracted_data, created_at", { count: "exact" })
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase.from("documents")
      .select("id", { count: "exact", head: true })
      .in("organization_id", organizationIds)
      .eq("extraction_review_status", "pending"),
    supabase.from("shipment_discrepancies")
      .select("id, shipment_id, title, description, field_key, severity, rule_code, observed_values, source_document_ids, status", { count: "exact" })
      .in("organization_id", organizationIds)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(30)
  ]);

  if (shipmentResult.error || documentResult.error || pendingResult.error || discrepancyResult.error) {
    return NextResponse.json({ error: "Some workspace records could not be loaded. Check your access and try again." }, {
      status: 503,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  const documents = (documentResult.data ?? []).map((document) => {
    const extracted = asRecord(document.extracted_data);
    return {
      id: document.id,
      shipment_id: document.shipment_id,
      file_name: document.file_name,
      document_type: document.document_type,
      processing_status: document.processing_status,
      extraction_review_status: document.extraction_review_status,
      missing_fields: asStringArray(document.missing_fields),
      processing_error: document.processing_error,
      extracted_data: {
        shipment_reference: extracted.shipment_reference ?? null,
        bill_of_lading_number: extracted.bill_of_lading_number ?? null,
        air_waybill_number: extracted.air_waybill_number ?? null,
        container_numbers: asStringArray(extracted.container_numbers),
        gross_weight: extracted.gross_weight ?? null,
        weight_unit: extracted.weight_unit ?? null,
        net_weight: extracted.net_weight ?? null,
        net_weight_unit: extracted.net_weight_unit ?? extracted.weight_unit ?? null,
        incoterms: extracted.incoterms ?? null,
        freight_payment_terms: extracted.freight_payment_terms ?? null,
        origin_unlocode: extracted.origin_unlocode ?? null,
        destination_unlocode: extracted.destination_unlocode ?? null
      },
      created_at: document.created_at
    };
  });

  const shipments = (shipmentResult.data ?? []).map((shipment) => ({
    reference: shipment.reference,
    bill_of_lading_number: shipment.bill_of_lading_number,
    air_waybill_number: shipment.air_waybill_number,
    container_numbers: asStringArray(shipment.container_numbers),
    incoterms: shipment.incoterms,
    freight_payment_terms: shipment.freight_payment_terms,
    origin_unlocode: shipment.origin_unlocode,
    destination_unlocode: shipment.destination_unlocode,
    gross_weight: shipment.gross_weight,
    weight_unit: shipment.weight_unit,
    net_weight: shipment.net_weight,
    net_weight_unit: shipment.net_weight_unit ?? shipment.weight_unit
  }));

  const discrepancies = (discrepancyResult.data ?? []).map((item) => ({
    id: item.id,
    shipment_id: item.shipment_id,
    title: item.title,
    description: item.description,
    field_key: item.field_key,
    severity: item.severity,
    rule_code: item.rule_code,
    observed_values: item.observed_values,
    source_document_ids: asStringArray(item.source_document_ids),
    status: item.status
  }));

  return NextResponse.json({
    userEmail: auth.user.email ?? "",
    workspaceName: organizations?.[0]?.name ?? "Workspace",
    shipmentCount: shipmentResult.count ?? shipments.length,
    documentCount: documentResult.count ?? documents.length,
    pendingCount: pendingResult.count ?? 0,
    discrepancyCount: discrepancyResult.count ?? 0,
    documents,
    shipments,
    discrepancies
  }, { headers: { "Cache-Control": "private, no-store" } });
}
