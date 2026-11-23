import type {
  LogisticsDocumentType,
  LogisticsFieldValues,
  TransportMode
} from "@/types/logistics";

type SourceExtraction = Record<string, unknown>;

export type UniversalExtractionSupplement = {
  document_type: LogisticsFieldValues["document_type"];
  primary_reference_number: string | null;
  transport_mode: TransportMode;
  vehicle_plate_number: string | null;
  driver_name: string | null;
};

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const result = value.replace(/\\s+/g, " ").trim();
  if (!result || /^(?:n\\/?a|na|none|unknown|tba|tbd|not provided|not available|placeholder)$/i.test(result)) {
    return null;
  }
  return result.slice(0, 2000);
}

function readLabel(lines: string[], label: RegExp): { value: string | null; snippet: string | null } {
  for (const line of lines) {
    const match = line.match(label);
    const value = clean(match?.[1] ?? null);
    if (value) return { value, snippet: line.slice(0, 500) };
  }
  return { value: null, snippet: null };
}

function classify(text: string, fileName: string): LogisticsFieldValues["document_type"] {
  const headings = text.split(/\\r?\\n/).slice(0, 20).map((line) => line.trim().toUpperCase());
  const checks: Array<[LogisticsDocumentType, RegExp]> = [
    ["air_waybill", /^(?:ORIGINAL |COPY )?(?:MASTER |HOUSE )?AIR WAYBILL$|^AWB$/],
    ["consignment_note", /^(?:ROAD )?CONSIGNMENT NOTE$|^LORRY RECEIPT$|^GOODS RECEIPT$|^DELIVERY DOCKET$|^ROAD WAYBILL$/],
    ["delivery_order", /^(?:DELIVERY ORDER|D\\/?O)$/],
    ["commercial_invoice", /^(?:COMMERCIAL |TAX )?INVOICE$/],
    ["packing_list", /^(?:DETAILED )?PACKING LIST$/],
    ["bill_of_lading", /^(?:(?:ORIGINAL|COPY|NON NEGOTIABLE|NEGOTIABLE) )?(?:OCEAN )?BILL OF LADING(?: SEA WAYBILL)?$|^SEA WAYBILL$/],
    ["customs_declaration", /^(?:CUSTOMS|IMPORT|EXPORT) DECLARATION$|^CUSTOMS FORM K[12]$|^K[12] DECLARATION$|^MANIFEST$/]
  ];

  for (const heading of headings) {
    const hit = checks.find(([, pattern]) => pattern.test(heading));
    if (hit) return hit[0];
  }

  const name = fileName.toLowerCase().replace(/[_-]+/g, " ");
  if (/\\b(?:air waybill|awb)\\b/.test(name)) return "air_waybill";
  if (/\\b(?:consignment note|lorry receipt|delivery docket|road waybill)\\b/.test(name)) return "consignment_note";
  if (/\\b(?:delivery order|d o)\\b/.test(name)) return "delivery_order";
  if (/\\bcommercial invoice|tax invoice\\b/.test(name)) return "commercial_invoice";
  if (/\\bpacking list\\b/.test(name)) return "packing_list";
  if (/\\b(?:bill of lading|ocean bl|bol|sea waybill)\\b/.test(name)) return "bill_of_lading";
  if (/\\b(?:customs declaration|customs k1|customs k2|manifest)\\b/.test(name)) return "customs_declaration";
  return "unknown";
}

function referencePattern(type: LogisticsFieldValues["document_type"]): RegExp {
  switch (type) {
    case "consignment_note":
      return /\\b(?:consignment(?: note)?|lorry receipt|l\\.?r\\.?|docket|road waybill|cn)\\s*(?:number|no\\.?|#)?\\s*[:#=-]\\s*([A-Z0-9][A-Z0-9/_.-]{1,49})/i;
    case "commercial_invoice":
      return /\\b(?:commercial )?invoice\\s*(?:number|no\\.?|#)?\\s*[:#=-]\\s*([A-Z0-9][A-Z0-9/_.-]{1,49})/i;
    case "delivery_order":
      return /\\b(?:delivery order|d\\/?o)\\s*(?:number|no\\.?|#)?\\s*[:#=-]\\s*([A-Z0-9][A-Z0-9/_.-]{1,49})/i;
    case "air_waybill":
      return /\\b(?:air waybill|master awb|house awb|awb)\\s*(?:number|no\\.?|#)?\\s*[:#=-]\\s*([A-Z0-9][A-Z0-9/_.-]{1,49})/i;
    case "customs_declaration":
      return /\\b(?:customs reference|customs ref|declaration number|declaration no\\.?|manifest number|k[12] reference|k[12] no\\.?)\\s*[:#=-]\\s*([A-Z0-9][A-Z0-9/_.-]{1,49})/i;
    case "bill_of_lading":
      return /\\b(?:(?:master )?bill of lading|m\\/?b\\/?l|b\\/?l|bl)\\s*(?:number|no\\.?|#)?\\s*[:#=-]\\s*([A-Z0-9][A-Z0-9/_.-]{1,49})/i;
    default:
      return /\\b(?:reference|ref|document|job)\\s*(?:number|no\\.?|#)?\\s*[:#=-]\\s*([A-Z0-9][A-Z0-9/_.-]{1,49})/i;
  }
}

function parseWeightKg(amount: unknown, unit: unknown): number | null {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || typeof unit !== "string") {
    return null;
  }
  const normalized = unit.toLowerCase().replace(/[.\\s]/g, "");
  const multiplier: Record<string, number> = {
    kg: 1, kgs: 1, kilogram: 1, kilograms: 1,
    lb: 0.45359237, lbs: 0.45359237, pound: 0.45359237, pounds: 0.45359237,
    mt: 1000, tonne: 1000, tonnes: 1000, metricton: 1000, metrictons: 1000
  };
  const factor = multiplier[normalized];
  if (factor === undefined) return null;
  const converted = amount * factor;
  return Number.isFinite(converted) && converted > 0 ? Number(converted.toFixed(3)) : null;
}

export function extractUniversalLogisticsSupplement(
  extraction: SourceExtraction,
  sourceText: string,
  fileName: string
): UniversalExtractionSupplement {
  const lines = sourceText.split(/\\r?\\n/).map((line) => line.trim()).filter(Boolean);
  const headingType = classify(sourceText, fileName);
  const originalType = typeof extraction.document_type === "string"
    ? extraction.document_type
    : "unknown";
  const documentType = headingType !== "unknown"
    ? headingType
    : originalType as LogisticsFieldValues["document_type"];

  const referenceMatch = readLabel(lines, referencePattern(documentType));
  const fallbackReference = clean(extraction.primary_reference_number)
    ?? clean(extraction.bill_of_lading_number)
    ?? clean(extraction.house_bill_of_lading_number)
    ?? clean(extraction.booking_reference)
    ?? clean(extraction.shipment_reference)
    ?? clean(extraction.tracking_number);
  const plate = readLabel(lines, /\\b(?:vehicle|lorry|truck|tractor|registration|reg(?:istration)?|plate)\\s*(?:number|no\\.?|#)?\\s*[:#=-]\\s*([A-Z0-9 -]{4,20})/i);
  const driver = readLabel(lines, /\\bdriver(?:'s)?\\s*(?:name)?\\s*[:#=-]\\s*([A-Z][A-Z .'-]{2,79})/i);

  const modeLabel = readLabel(lines, /\\b(?:mode of transport|transport mode)\\s*[:#=-]\\s*(sea|ocean|road|truck|air|multimodal|multi-modal)\\b/i);
  const suppliedMode = clean(extraction.transport_mode)?.toLowerCase() ?? "";
  const modeToken = (modeLabel.value ?? suppliedMode).toLowerCase();
  let transportMode: TransportMode = modeToken.includes("sea") || modeToken.includes("ocean") ? "sea"
    : modeToken.includes("road") || modeToken.includes("truck") ? "road"
      : modeToken.includes("air") ? "air"
        : modeToken.includes("multi") ? "multimodal" : "unknown";

  if (transportMode === "unknown") {
    if (documentType === "bill_of_lading") transportMode = "sea";
    else if (documentType === "air_waybill") transportMode = "air";
    else if (documentType === "consignment_note") transportMode = "road";
    else if (/\\b(?:vessel|port of loading|port of discharge|ocean freight)\\b/i.test(sourceText)) transportMode = "sea";
    else if (/\\b(?:flight no|air freight|airport|air waybill)\\b/i.test(sourceText)) transportMode = "air";
    else if (/\\b(?:lorry|truck|vehicle plate|driver name|road freight)\\b/i.test(sourceText)) transportMode = "road";
  }

  return {
    document_type: documentType,
    primary_reference_number: referenceMatch.value ?? fallbackReference,
    transport_mode: transportMode,
    vehicle_plate_number: clean(extraction.vehicle_plate_number) ?? plate.value,
    driver_name: clean(extraction.driver_name) ?? driver.value
  };
}

export function toLogisticsFieldValues(
  extraction: SourceExtraction,
  supplement: UniversalExtractionSupplement
): LogisticsFieldValues {
  const weightKg = parseWeightKg(extraction.gross_weight, extraction.weight_unit);
  const totalAmount = typeof extraction.declared_value === "number" && Number.isFinite(extraction.declared_value)
    ? extraction.declared_value
    : typeof extraction.total_amount === "number" && Number.isFinite(extraction.total_amount)
      ? extraction.total_amount : null;
  const currency = clean(extraction.declared_currency) ?? clean(extraction.currency);

  return {
    document_type: supplement.document_type,
    primary_reference_number: supplement.primary_reference_number,
    transport_mode: supplement.transport_mode,
    shipper_or_seller: clean(extraction.shipper) ?? clean(extraction.shipper_or_seller),
    consignee_or_buyer: clean(extraction.consignee) ?? clean(extraction.consignee_or_buyer),
    origin: clean(extraction.origin_port) ?? clean(extraction.origin),
    destination: clean(extraction.destination_port) ?? clean(extraction.destination),
    vehicle_plate_number: supplement.vehicle_plate_number,
    driver_name: supplement.driver_name,
    vessel_or_flight: clean(extraction.vessel_or_flight_number) ?? clean(extraction.vessel_or_flight),
    container_numbers: Array.isArray(extraction.container_numbers)
      ? extraction.container_numbers.filter((item): item is string => typeof item === "string")
      : [],
    package_count: typeof extraction.package_count === "number" && Number.isSafeInteger(extraction.package_count)
      ? extraction.package_count : null,
    gross_weight_kg: weightKg,
    total_amount: totalAmount,
    currency: currency?.toUpperCase() ?? null,
    trade_terms: clean(extraction.trade_terms) ?? clean(extraction.incoterms)
  };
}
