import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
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
    .order("created_at", { ascending: true });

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
      workspaceName: "AERO",
      shipmentCount: 0,
      documentCount: 0,
      pendingCount: 0,
      discrepancyCount: 0,
      documents: []
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const [shipmentResult, documentResult, pendingResult, discrepancyResult] = await Promise.all([
    supabase.from("shipments")
      .select("id", { count: "exact", head: true })
      .in("organization_id", organizationIds),
    supabase.from("documents")
      .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, file_name, missing_fields, processing_error, extracted_data, created_at", { count: "exact" })
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("documents")
      .select("id", { count: "exact", head: true })
      .in("organization_id", organizationIds)
      .eq("extraction_review_status", "pending"),
    supabase.from("shipment_discrepancies")
      .select("id", { count: "exact", head: true })
      .in("organization_id", organizationIds)
      .eq("status", "open")
  ]);

  const documents = (documentResult.data ?? []).map((document) => {
    const extracted = asRecord(document.extracted_data);
    return {
      id: document.id,
      shipment_id: document.shipment_id,
      file_name: document.file_name,
      document_type: document.document_type,
      processing_status: document.processing_status,
      extraction_review_status: document.extraction_review_status,
      missing_fields: Array.isArray(document.missing_fields)
        ? document.missing_fields.filter((value): value is string => typeof value === "string")
        : [],
      processing_error: document.processing_error,
      extracted_data: {
        shipment_reference: extracted.shipment_reference ?? null,
        bill_of_lading_number: extracted.bill_of_lading_number ?? null,
        container_numbers: Array.isArray(extracted.container_numbers)
          ? extracted.container_numbers.filter((value): value is string => typeof value === "string")
          : [],
        gross_weight: extracted.gross_weight ?? null,
        weight_unit: extracted.weight_unit ?? null,
        net_weight: extracted.net_weight ?? null,
        net_weight_unit: extracted.net_weight_unit ?? extracted.weight_unit ?? null
      },
      created_at: document.created_at
    };
  });

  return NextResponse.json({
    userEmail: auth.user.email ?? "",
    workspaceName: organizations?.[0]?.name ?? "AERO",
    shipmentCount: shipmentResult.count ?? 0,
    documentCount: documentResult.count ?? documents.length,
    pendingCount: pendingResult.count ?? 0,
    discrepancyCount: discrepancyResult.count ?? 0,
    documents
  }, { headers: { "Cache-Control": "private, no-store" } });
}
