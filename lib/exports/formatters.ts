export type ShipmentExportPayload = {
  schema?: string;
  exported_at?: string;
  shipment: Record<string, unknown>;
  containers?: Array<Record<string, unknown>>;
  documents?: Array<Record<string, unknown>>;
  review_events?: Array<Record<string, unknown>>;
};

function scalar(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(scalar).join(" | ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function xmlEscape(value: string): string {
  return value.replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&apos;");
}

function xmlElement(name: string, value: unknown): string {
  return "    <" + name + ">" + xmlEscape(scalar(value)) + "</" + name + ">";
}

const XML_FIELDS = [
  "id", "reference", "tracking_number", "bill_of_lading_number",
  "house_bill_of_lading_number", "booking_reference", "air_waybill_number",
  "carrier", "scac", "vessel_or_flight_number", "shipper", "consignee",
  "notify_party", "origin_port", "origin_unlocode", "destination_port",
  "destination_unlocode", "container_numbers", "gross_weight", "weight_unit",
  "net_weight", "net_weight_unit", "package_count", "package_unit",
  "measurement_cbm", "incoterms", "freight_payment_terms", "declared_value",
  "declared_currency", "hs_codes", "cargo_description", "status", "transport_mode",
  "country_of_origin", "created_at", "updated_at"
] as const;

export function shipmentPacketToXml(payload: ShipmentExportPayload): string {
  const shipment = payload.shipment;
  const fields = XML_FIELDS.map((field) => xmlElement(field, shipment[field])).join("\n");
  const containers = (payload.containers ?? []).map((container) =>
    "    <container>\n" + Object.entries(container)
      .map(([key, value]) => xmlElement(key.replace(/[^A-Za-z0-9_.-]/g, "_"), value))
      .join("\n") + "\n    </container>"
  ).join("\n");
  const documents = (payload.documents ?? []).map((document) =>
    "    <document>\n" + Object.entries(document)
      .map(([key, value]) => xmlElement(key.replace(/[^A-Za-z0-9_.-]/g, "_"), value))
      .join("\n") + "\n    </document>"
  ).join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kyrqenShipmentPacket schema="kyrqen.shipment-export.v1" exportedAt="' + xmlEscape(payload.exported_at ?? "") + '">',
    "  <shipment>",
    fields,
    "  </shipment>",
    "  <containers>",
    containers,
    "  </containers>",
    "  <documents>",
    documents,
    "  </documents>",
    "</kyrqenShipmentPacket>"
  ].join("\n");
}

function edifactEscape(input: unknown): string {
  return scalar(input)
    .replaceAll("?", "??")
    .replaceAll("+", "?+")
    .replaceAll(":", "?:")
    .replaceAll("'", "?'");
}

type EdifactComposite = { readonly kind: "edifact-composite"; readonly value: string };

function isEdifactComposite(value: unknown): value is EdifactComposite {
  return value !== null && typeof value === "object"
    && (value as Record<string, unknown>).kind === "edifact-composite"
    && typeof (value as Record<string, unknown>).value === "string";
}

function segment(tag: string, ...elements: unknown[]): string {
  const encoded = elements.map((element) =>
    isEdifactComposite(element) ? element.value : edifactEscape(element)
  );
  return tag + (encoded.length ? "+" + encoded.join("+") : "") + "'";
}

function composite(...components: unknown[]): EdifactComposite {
  return {
    kind: "edifact-composite",
    value: components.map(edifactEscape).join(":")
  };
}

function timestampParts(value: unknown): { date: string; time: string } {
  const parsed = typeof value === "string" ? new Date(value) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const iso = date.toISOString();
  return { date: iso.slice(2, 10).replaceAll("-", ""), time: iso.slice(11, 16).replace(":", "") };
}

/**
 * Generic UN/EDIFACT IFTMIN D.96A candidate. Trading-partner identifiers,
 * code lists, segment group rules and mandatory data elements must be mapped
 * to the recipient's implementation guide before production interchange.
 */
export function shipmentPacketToEdifact(payload: ShipmentExportPayload): string {
  const shipment = payload.shipment;
  const control = String(shipment.reference ?? shipment.id ?? "KYRQEN").replace(/[^A-Za-z0-9]/g, "").slice(0, 14) || "KYRQEN";
  const now = timestampParts(payload.exported_at);
  const body = [
    segment("UNH", "1", composite("IFTMIN", "D", "96A", "UN")),
    segment("BGM", "610", control, "9"),
    segment("DTM", composite("137", now.date, "102")),
    ...(hasText(shipment.bill_of_lading_number) ? [segment("RFF", composite("BM", shipment.bill_of_lading_number))] : []),
    ...(hasText(shipment.house_bill_of_lading_number) ? [segment("RFF", composite("BH", shipment.house_bill_of_lading_number))] : []),
    ...(hasText(shipment.booking_reference) ? [segment("RFF", composite("BN", shipment.booking_reference))] : []),
    ...(hasText(shipment.shipper) ? [segment("NAD", "CZ", "", "", scalar(shipment.shipper))] : []),
    ...(hasText(shipment.consignee) ? [segment("NAD", "CN", "", "", scalar(shipment.consignee))] : []),
    ...(hasText(shipment.origin_unlocode) ? [segment("LOC", "88", composite(shipment.origin_unlocode, "139", "6"))] : []),
    ...(hasText(shipment.destination_unlocode) ? [segment("LOC", "9", composite(shipment.destination_unlocode, "139", "6"))] : []),
    ...(hasText(shipment.carrier) ? [segment("TDT", "20", "", "", "1", "", "", scalar(shipment.carrier))] : []),
    ...(Array.isArray(shipment.container_numbers) ? shipment.container_numbers.map((number) => segment("EQD", "CN", number)) : []),
    ...(hasText(shipment.gross_weight) ? [segment("MEA", "AAE", "G", composite("KGM", shipment.gross_weight))] : []),
    ...(hasText(shipment.package_count) ? [segment("GID", "1", composite(shipment.package_count, shipment.package_unit || "PK"))] : []),
    ...(hasText(shipment.cargo_description) ? [segment("FTX", "AAA", "", "", scalar(shipment.cargo_description))] : []),
    ...(hasText(shipment.hs_codes) ? [segment("FTX", "HSN", "", "", scalar(shipment.hs_codes))] : [])
  ];
  const segmentCount = body.length + 1;
  const segments = [
    "UNA:+.? '",
    segment("UNB", composite("UNOC", "3"), "KYRQEN", "GENERIC", composite(now.date, now.time), control),
    ...body,
    segment("UNT", segmentCount, "1"),
    segment("UNZ", "1", control)
  ];
  return segments.join("\n") + "\n";
}

function hasText(value: unknown): boolean {
  return value !== null && value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0);
}
