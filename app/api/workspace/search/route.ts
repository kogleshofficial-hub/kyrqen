import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ShipmentRow = {
  id: string;
  reference: string | null;
  tracking_number: string | null;
  bill_of_lading_number: string | null;
  house_bill_of_lading_number: string | null;
  booking_reference: string | null;
  carrier: string | null;
  shipper: string | null;
  consignee: string | null;
  origin_port: string | null;
  destination_port: string | null;
  container_numbers: string[] | null;
  created_at: string;
};

type DocumentRow = {
  id: string;
  shipment_id: string | null;
  file_name: string;
  document_type: string;
  processing_status: string;
  extraction_review_status: string;
  created_at: string;
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" }
  });
}

function searchableTerm(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9 ._/#-]{1,79}$/.test(value);
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const term = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (term.length < 2) return json({ results: [], partial: false });
  if (!searchableTerm(term)) {
    return json({ error: "Use 2–80 letters, numbers, spaces, dots, slashes, underscores or hyphens." }, 400);
  }

  const { data: organizations, error: organizationError } = await supabase
    .from("organizations")
    .select("id")
    .order("created_at", { ascending: true });

  if (organizationError) return json({ error: "Workspace search is unavailable." }, 500);
  const organizationIds = (organizations ?? []).map((item) => item.id);
  if (!organizationIds.length) return json({ results: [], partial: false });

  const pattern = "%" + term + "%";
  const shipmentFilter = [
    "reference", "tracking_number", "bill_of_lading_number",
    "house_bill_of_lading_number", "booking_reference",
    "carrier", "shipper", "consignee", "notify_party"
  ].map((field) => field + ".ilike." + pattern).join(",");

  const [shipmentResult, containerResult, documentResult] = await Promise.all([
    supabase.from("shipments")
      .select("id, reference, tracking_number, bill_of_lading_number, house_bill_of_lading_number, booking_reference, carrier, shipper, consignee, origin_port, destination_port, container_numbers, created_at")
      .in("organization_id", organizationIds)
      .or(shipmentFilter)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase.from("shipment_containers")
      .select("shipment_id, container_number, seal_number")
      .in("organization_id", organizationIds)
      .or("container_number.ilike." + pattern + ",seal_number.ilike." + pattern)
      .limit(10),
    supabase.from("documents")
      .select("id, shipment_id, file_name, document_type, processing_status, extraction_review_status, created_at")
      .in("organization_id", organizationIds)
      .ilike("file_name", pattern)
      .order("created_at", { ascending: false })
      .limit(6)
  ]);

  if (shipmentResult.error || documentResult.error) {
    return json({ error: "Workspace records could not be searched completely." }, 500);
  }

  const containerShipmentIds = (containerResult.data ?? [])
    .map((item) => item.shipment_id)
    .filter((id): id is string => typeof id === "string");
  const directShipments = (shipmentResult.data ?? []) as ShipmentRow[];
  const shipmentIds = [...new Set([
    ...directShipments.map((item) => item.id),
    ...containerShipmentIds
  ])];

  const missingShipments = shipmentIds.filter((id) => !directShipments.some((item) => item.id === id));
  let containerShipments: ShipmentRow[] = [];
  if (missingShipments.length) {
    const lookup = await supabase.from("shipments")
      .select("id, reference, tracking_number, bill_of_lading_number, house_bill_of_lading_number, booking_reference, carrier, shipper, consignee, origin_port, destination_port, container_numbers, created_at")
      .in("organization_id", organizationIds)
      .in("id", missingShipments)
      .limit(10);
    if (!lookup.error) containerShipments = (lookup.data ?? []) as ShipmentRow[];
  }

  const allShipments = [...directShipments, ...containerShipments];
  const shipmentById = new Map(allShipments.map((item) => [item.id, item]));
  const results: Array<{
    id: string;
    label: string;
    description: string;
    kind: "shipment" | "document";
    href: string;
  }> = [];

  for (const shipment of allShipments) {
    const label = shipment.reference
      || shipment.bill_of_lading_number
      || shipment.tracking_number
      || shipment.booking_reference
      || ("Shipment " + shipment.id.slice(0, 8));
    const route = [shipment.origin_port, shipment.destination_port].filter(Boolean).join(" → ");
    const equipment = Array.isArray(shipment.container_numbers)
      ? shipment.container_numbers.slice(0, 2).join(", ")
      : "";
    const description = [shipment.carrier, route, equipment].filter(Boolean).join(" · ");
    results.push({
      id: "shipment-" + shipment.id,
      label,
      description: description || "Shipment record",
      kind: "shipment",
      href: "/workspace/shipments/" + shipment.id + "/review"
    });
  }

  for (const document of (documentResult.data ?? []) as DocumentRow[]) {
    const linkedShipment = document.shipment_id ? shipmentById.get(document.shipment_id) : null;
    results.push({
      id: "document-" + document.id,
      label: document.file_name,
      description: [
        document.document_type.replaceAll("_", " "),
        document.extraction_review_status.replaceAll("_", " "),
        document.processing_status.replaceAll("_", " ")
      ].join(" · "),
      kind: "document",
      href: linkedShipment
        ? "/workspace/shipments/" + linkedShipment.id + "/review"
        : "/workspace/review/" + document.id
    });
  }

  const unique = [...new Map(results.map((item) => [item.id, item])).values()].slice(0, 12);
  return json({
    results: unique,
    partial: Boolean(containerResult.error),
    count: unique.length
  });
}
