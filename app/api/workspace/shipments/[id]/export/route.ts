import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { shipmentPacketToEdifact, shipmentPacketToXml } from "@/lib/exports/formatters";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : Array.isArray(value) ? value.join(" | ") : String(value);
  if (/^[=+@]/.test(text) || /^-[A-Za-z]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function csvRow(values: unknown[]): string {
  return values.map(csvCell).join(",");
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!UUID.test(id)) {
    return NextResponse.json({ error: "Invalid shipment identifier." }, { status: 400 });
  }

  const format = new URL(request.url).searchParams.get("format") ?? "json";
  if (!["json", "csv", "xml", "edifact"].includes(format)) {
    return NextResponse.json({ error: "Supported formats are json, csv, xml and edifact." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select("id, organization_id, reference, tracking_number, bill_of_lading_number, house_bill_of_lading_number, booking_reference, carrier, scac, vessel_or_flight_number, shipper, consignee, notify_party, origin_port, origin_unlocode, destination_port, destination_unlocode, container_numbers, gross_weight, weight_unit, net_weight, net_weight_unit, package_count, package_unit, measurement_cbm, incoterms, freight_payment_terms, declared_value, declared_currency, hs_codes, cargo_description, status, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();

  if (shipmentError || !shipment) {
    return NextResponse.json({ error: "Shipment not found or unavailable." }, { status: 404 });
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", shipment.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (!membership) {
    return NextResponse.json({ error: "Shipment not found or unavailable." }, { status: 404 });
  }

  const [documentsResult, containersResult, eventsResult] = await Promise.all([
    supabase.from("documents")
      .select("id, document_type, file_name, file_size, sha256, processing_status, extraction_review_status, approved_at, approved_by, created_at")
      .eq("organization_id", shipment.organization_id)
      .eq("shipment_id", shipment.id)
      .order("created_at", { ascending: true }),
    supabase.from("shipment_containers")
      .select("id, source_document_id, container_number, owner_code, equipment_category, serial_number, check_digit, expected_check_digit, check_digit_valid, seal_number, container_type, override_reason, override_by, created_at")
      .eq("organization_id", shipment.organization_id)
      .eq("shipment_id", shipment.id)
      .order("created_at", { ascending: true }),
    supabase.from("shipment_review_events")
      .select("id, document_id, actor_id, event_type, entity_type, entity_id, before_snapshot, after_snapshot, note, created_at")
      .eq("organization_id", shipment.organization_id)
      .eq("shipment_id", shipment.id)
      .order("created_at", { ascending: true })
  ]);

  if (documentsResult.error || containersResult.error || eventsResult.error) {
    return NextResponse.json({ error: "Shipment export data could not be loaded completely." }, { status: 500 });
  }

  const linkedDocuments = documentsResult.data ?? [];
  if (linkedDocuments.length === 0
    || linkedDocuments.some((document) =>
      document.extraction_review_status !== "approved"
      || document.processing_status !== "processed"
      || !document.approved_at
    )) {
    return NextResponse.json({
      error: "Export is restricted to shipment packets whose linked source documents are all approved and processed.",
      pendingDocuments: linkedDocuments.filter((document) =>
        document.extraction_review_status !== "approved" || document.processing_status !== "processed"
      ).map((document) => ({ id: document.id, file_name: document.file_name, status: document.extraction_review_status }))
    }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
  }

  const payload = {
    schema: "kyrqen.shipment-export.v1",
    exported_at: new Date().toISOString(),
    shipment,
    containers: containersResult.data ?? [],
    documents: documentsResult.data ?? [],
    review_events: eventsResult.data ?? []
  };

  if (format === "xml") {
    return new Response(shipmentPacketToXml(payload), {
      status: 200,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Content-Disposition": 'attachment; filename="kyrqen-shipment-' + id + '.xml"',
        "Cache-Control": "private, no-store"
      }
    });
  }

  if (format === "edifact") {
    return new Response(shipmentPacketToEdifact(payload), {
      status: 200,
      headers: {
        "Content-Type": "application/edifact; charset=utf-8",
        "Content-Disposition": 'attachment; filename="kyrqen-shipment-' + id + '.edi"',
        "Cache-Control": "private, no-store",
        "X-Kyrqen-Interchange-Profile": "IFTMIN:D:96A:UN",
        "X-Kyrqen-Interchange-Status": "generic-candidate-requires-partner-mapping"
      }
    });
  }

  if (format === "json") {
    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": 'attachment; filename="kyrqen-shipment-' + id + '.json"'
      }
    });
  }

  const headers = [
    "shipment_id", "reference", "tracking_number", "bill_of_lading_number",
    "house_bill_of_lading_number", "booking_reference", "carrier", "scac",
    "vessel_or_flight_number", "shipper", "consignee", "notify_party",
    "origin_port", "origin_unlocode", "destination_port", "destination_unlocode",
    "container_numbers", "gross_weight", "weight_unit", "net_weight", "net_weight_unit",
    "package_count", "package_unit", "measurement_cbm", "incoterms",
    "freight_payment_terms", "declared_value", "declared_currency", "hs_codes",
    "cargo_description", "status", "created_at", "updated_at", "linked_document_count"
  ];
  const csv = [
    csvRow(headers),
    csvRow([
      shipment.id, shipment.reference, shipment.tracking_number, shipment.bill_of_lading_number,
      shipment.house_bill_of_lading_number, shipment.booking_reference, shipment.carrier, shipment.scac,
      shipment.vessel_or_flight_number, shipment.shipper, shipment.consignee, shipment.notify_party,
      shipment.origin_port, shipment.origin_unlocode, shipment.destination_port, shipment.destination_unlocode,
      shipment.container_numbers, shipment.gross_weight, shipment.weight_unit, shipment.net_weight, shipment.net_weight_unit,
      shipment.package_count, shipment.package_unit, shipment.measurement_cbm, shipment.incoterms,
      shipment.freight_payment_terms, shipment.declared_value, shipment.declared_currency, shipment.hs_codes,
      shipment.cargo_description, shipment.status, shipment.created_at, shipment.updated_at,
      (documentsResult.data ?? []).length
    ])
  ].join("\r\n");

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="kyrqen-shipment-' + id + '.csv"',
      "Cache-Control": "private, no-store"
    }
  });
}
