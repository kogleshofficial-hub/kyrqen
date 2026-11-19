import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ShipmentExport = {
  id: string;
  organization_id: string;
  reference: string | null;
  bill_of_lading_number: string | null;
  house_bill_of_lading_number: string | null;
  booking_reference: string | null;
  tracking_number: string | null;
  carrier: string | null;
  scac: string | null;
  vessel_or_flight_number: string | null;
  shipper: string | null;
  consignee: string | null;
  notify_party: string | null;
  origin_port: string | null;
  origin_unlocode: string | null;
  destination_port: string | null;
  destination_unlocode: string | null;
  container_numbers: string[];
  gross_weight: number | null;
  weight_unit: string | null;
  net_weight: number | null;
  net_weight_unit: string | null;
  package_count: number | null;
  package_unit: string | null;
  measurement_cbm: number | null;
  incoterms: string | null;
  freight_payment_terms: string | null;
  declared_value: number | null;
  declared_currency: string | null;
  hs_codes: string[];
  status: string;
};

function csvCell(value: unknown): string {
  let text = value === null || value === undefined
    ? ""
    : Array.isArray(value)
      ? value.join("|")
      : String(value);

  // Prevent spreadsheet formula execution when CSVs are opened in office tools.
  if (/^[\s]*[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""').replace(/\r?\n/g, " ") + '"';
}

function csvRow(values: unknown[]): string {
  return values.map(csvCell).join(",");
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ shipmentId: string }> }
) {
  const { shipmentId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(shipmentId)) {
    return jsonError("A valid shipment ID is required.", 400);
  }

  const url = new URL(request.url);
  if (url.searchParams.get("format") !== "csv") {
    return jsonError("Supported export format: csv.", 400);
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return jsonError("Authentication required.", 401);

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select([
      "id", "organization_id", "reference", "bill_of_lading_number",
      "house_bill_of_lading_number", "booking_reference", "tracking_number",
      "carrier", "scac", "vessel_or_flight_number", "shipper", "consignee",
      "notify_party", "origin_port", "origin_unlocode", "destination_port",
      "destination_unlocode", "container_numbers", "gross_weight", "weight_unit",
      "net_weight", "net_weight_unit", "package_count", "package_unit",
      "measurement_cbm", "incoterms", "freight_payment_terms", "declared_value",
      "declared_currency", "hs_codes", "status"
    ].join(","))
    .eq("id", shipmentId)
    .maybeSingle();

  if (shipmentError || !shipment) return jsonError("Shipment not found in an accessible workspace.", 404);

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", shipment.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError || !membership) return jsonError("Workspace membership could not be verified.", 403);
  if (!["owner", "admin", "ops", "finance"].includes(membership.role)) {
    return jsonError("Your workspace role cannot export shipment data.", 403);
  }

  const { data: approvedDocuments, error: documentsError } = await supabase
    .from("documents")
    .select("id, sha256")
    .eq("organization_id", shipment.organization_id)
    .eq("shipment_id", shipment.id)
    .eq("extraction_review_status", "approved");

  if (documentsError) return jsonError("Approved source documents could not be verified.", 500);
  if (!approvedDocuments?.length) {
    return jsonError("A shipment needs at least one approved source document before export.", 409);
  }

  const headers = [
    "shipment_reference",
    "bill_of_lading_number",
    "house_bill_of_lading_number",
    "booking_reference",
    "tracking_number",
    "carrier",
    "scac",
    "vessel_or_flight_number",
    "shipper",
    "consignee",
    "notify_party",
    "origin_port",
    "origin_unlocode",
    "destination_port",
    "destination_unlocode",
    "container_numbers",
    "gross_weight",
    "weight_unit",
    "net_weight",
    "net_weight_unit",
    "package_count",
    "package_unit",
    "measurement_cbm",
    "incoterms",
    "freight_payment_terms",
    "declared_value",
    "declared_currency",
    "hs_codes",
    "shipment_status",
    "approved_document_count"
  ];

  const record = shipment as unknown as ShipmentExport;
  const values = [
    record.reference,
    record.bill_of_lading_number,
    record.house_bill_of_lading_number,
    record.booking_reference,
    record.tracking_number,
    record.carrier,
    record.scac,
    record.vessel_or_flight_number,
    record.shipper,
    record.consignee,
    record.notify_party,
    record.origin_port,
    record.origin_unlocode,
    record.destination_port,
    record.destination_unlocode,
    record.container_numbers,
    record.gross_weight,
    record.weight_unit,
    record.net_weight,
    record.net_weight_unit,
    record.package_count,
    record.package_unit,
    record.measurement_cbm,
    record.incoterms,
    record.freight_payment_terms,
    record.declared_value,
    record.declared_currency,
    record.hs_codes,
    record.status,
    approvedDocuments.length
  ];

  const audit = await supabase.from("audit_logs").insert({
    organization_id: shipment.organization_id,
    actor_id: authData.user.id,
    action: "shipment.exported_csv",
    entity_type: "shipment",
    entity_id: shipment.id,
    metadata: {
      format: "generic_csv",
      approved_document_ids: approvedDocuments.map((document) => document.id)
    }
  });

  if (audit.error) return jsonError("The export audit event could not be recorded. No CSV was returned.", 500);

  const csv = [csvRow(headers), csvRow(values)].join("\r\n") + "\r\n";
  const safeReference = (record.reference ?? shipment.id).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="kyrqen-shipment-' + safeReference + '.csv"',
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
