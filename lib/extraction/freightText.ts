import { validateISO6346ContainerNumber } from "../compliance/iso6346.ts";

export type FreightDocumentType =
  | "bill_of_lading"
  | "commercial_invoice"
  | "credit_note"
  | "purchase_order"
  | "certificate_of_origin"
  | "proforma_invoice"
  | "consignment_note"
  | "delivery_order"
  | "air_waybill"
  | "packing_list"
  | "customs_declaration"
  | "other"
  | "unknown";

export type FreightLineItem = {
  line_number: number | null;
  item_code: string | null;
  description: string | null;
  hs_code: string | null;
  quantity: number | null;
  unit: string | null;
  unit_price: number | null;
  line_total: number | null;
  currency: string | null;
};

export type FreightFieldEvidence = {
  source_line: string;
  matched_label: string;
  line_number: number;
  method: "explicit_label";
};

export type FreightTextExtraction = {
  document_type: FreightDocumentType;
  classification_source: "document_heading" | "file_name" | "unclassified";
  shipment_reference: string | null;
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
  destination_port: string | null;
  origin_unlocode: string | null;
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
  freight_payment_terms: "prepaid" | "collect" | "third_party" | null;
  declared_value: number | null;
  declared_currency: string | null;
  hs_codes: string[];
  cargo_description: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  due_date: string | null;
  credit_note_number: string | null;
  original_invoice_number: string | null;
  credit_note_reason: string | null;
  purchase_order_number: string | null;
  supplier: string | null;
  buyer: string | null;
  subtotal: number | null;
  tax_amount: number | null;
  tax_rate: number | null;
  invoice_total: number | null;
  payment_terms: string | null;
  country_of_origin: string | null;
  certificate_number: string | null;
  origin_criteria: string | null;
  line_items: FreightLineItem[];
};

export type FreightTextParseResult = {
  extraction: FreightTextExtraction;
  fieldEvidence: Record<string, FreightFieldEvidence>;
  invalidContainerNumbers: Array<{
    containerNumber: string;
    calculatedCheckDigit: number;
    suggestedCorrection: string;
  }>;
  warnings: string[];
};

type LabelValue = {
  value: string | null;
  evidence: FreightFieldEvidence | null;
};

const INCOTERMS_2020 = new Set([
  "EXW", "FCA", "FAS", "FOB", "CFR", "CIF",
  "CPT", "CIP", "DAP", "DPU", "DDP"
]);

const SECTION_HEADINGS = new Set([
  "CARRIER AND VESSEL DETAILS",
  "CARRIER & VESSEL DETAILS",
  "VESSEL DETAILS",
  "SHIPMENT DETAILS",
  "ROUTING DETAILS",
  "CARGO DETAILS",
  "CONTAINER DETAILS",
  "PARTIES",
  "SHIPPER AND CONSIGNEE",
  "SHIPPER & CONSIGNEE",
  "FREIGHT DETAILS",
  "DOCUMENT DETAILS",
  "DESCRIPTION OF GOODS",
  "CONTAINER AND SEAL DETAILS",
  "CONTAINER AND EQUIPMENT DETAILS"
]);

const LABEL_ALIASES = {
  invoice_number: [
    "Commercial Invoice Number", "Tax Invoice Number", "Invoice Number",
    "Invoice No", "Tax Invoice No", "Invoice #"
  ],
  invoice_date: ["Invoice Date", "Date of Invoice", "Tax Invoice Date"],
  due_date: ["Due Date", "Payment Due Date", "Invoice Due Date"],
  credit_note_number: ["Credit Note Number", "Credit Note No", "Credit Memo Number", "Credit Memo No"],
  original_invoice_number: [
    "Original Invoice Number", "Original Invoice No", "Reference Invoice",
    "Invoice Being Credited", "Against Invoice"
  ],
  credit_note_reason: ["Reason for Credit", "Credit Note Reason", "Reason for Credit Note", "Credit Reason"],
  purchase_order_number: ["Purchase Order Number", "Purchase Order No", "PO Number", "PO No"],
  supplier: ["Supplier Name", "Supplier", "Vendor Name", "Vendor", "Seller"],
  buyer: ["Buyer Name", "Buyer", "Purchaser", "Customer Name"],
  subtotal: ["Subtotal", "Sub Total", "Net Amount", "Amount Before Tax", "Taxable Amount"],
  tax_amount: ["Tax Amount", "Total Tax", "VAT Amount", "GST Amount", "SST Amount"],
  tax_rate: ["Tax Rate", "VAT Rate", "GST Rate", "SST Rate"],
  invoice_total: ["Grand Total", "Invoice Total", "Total Invoice Amount", "Total Amount Due", "Amount Payable"],
  payment_terms: ["Payment Terms", "Terms of Payment", "Payment Due Terms"],
  country_of_origin: ["Country of Origin", "Origin Country", "Goods Origin"],
  certificate_number: ["Certificate Number", "Certificate No", "COO Number", "COO No"],
  origin_criteria: ["Origin Criteria", "Preference Criterion", "Origin Rule"],
  shipment_reference: [
    "Shipment Reference", "Shipment Ref", "Job Reference", "Job No",
    "File Reference", "File No"
  ],
  bill_of_lading_number: [
    "Master Bill of Lading Number", "Master Bill of Lading No",
    "Master B/L Number", "Master B/L No", "MBL Number", "MBL No",
    "Bill of Lading Number", "Bill of Lading No", "B/L Number", "B/L No", "BL Number", "BL No"
  ],
  house_bill_of_lading_number: [
    "House Bill of Lading Number", "House Bill of Lading No",
    "House B/L Number", "House B/L No", "HBL Number", "HBL No"
  ],
  booking_reference: [
    "Booking Reference", "Booking Confirmation Number", "Booking Confirmation No",
    "Booking Number", "Booking No"
  ],
  tracking_number: [
    "Carrier Tracking Number", "Tracking Number", "Tracking No",
    "Waybill Number", "Waybill No"
  ],
  carrier: ["Ocean Carrier", "Shipping Line", "Carrier Name", "Carrier"],
  scac: ["SCAC Code", "SCAC"],
  vessel_or_flight_number: [
    "Vessel and Voyage", "Vessel/Voyage", "Vessel Name", "Vessel",
    "Flight Number", "Flight No"
  ],
  shipper: ["Shipper / Exporter", "Shipper/Exporter", "Shipper", "Exporter", "Consignor"],
  consignee: ["Consignee / Importer", "Consignee/Importer", "Consignee", "Importer", "Buyer"],
  notify_party: ["Notify Party", "Also Notify"],
  origin_port: [
    "Port of Loading", "Port of Load", "Loading Port", "Place of Receipt", "Origin Port"
  ],
  destination_port: [
    "Port of Discharge", "Discharge Port", "Port of Destination",
    "Place of Delivery", "Final Destination", "Destination Port"
  ],
  origin_unlocode: ["Origin UN/LOCODE", "Port of Loading UN/LOCODE", "UN/LOCODE of Origin"],
  destination_unlocode: ["Destination UN/LOCODE", "Port of Discharge UN/LOCODE", "UN/LOCODE of Destination"],
  gross_weight: ["Total Gross Weight", "Gross Weight", "Gross Wt", "Gross Mass"],
  net_weight: ["Total Net Weight", "Net Weight", "Net Wt", "Net Mass"],
  package_count: [
    "Total Number of Packages", "Number of Packages", "No. of Packages",
    "Package Count", "Total Packages", "Total Cartons", "Carton Count",
    "Total Pallets", "Pallet Count"
  ],
  measurement_cbm: ["Total Measurement", "Measurement CBM", "Volume CBM", "Total CBM", "CBM"],
  incoterms: ["Incoterms 2020", "Incoterms", "Incoterm", "Trade Terms", "Delivery Terms"],
  freight_payment_terms: [
    "Freight Payment Terms", "Payment of Freight", "Freight Terms", "Freight"
  ],
  declared_value: ["Invoice Total", "Total Invoice Value", "Total Amount", "Declared Value", "Invoice Value"],
  declared_currency: ["Currency", "Invoice Currency", "Currency Code"],
  hs_codes: ["HS Code", "HS Codes", "Harmonized System Code", "Tariff Code"],
  cargo_description: [
    "Description of Goods", "Cargo Description", "Goods Description", "Commodity Description"
  ]
} as const;

function normalizeLine(value: string): string {
  return value.replace(/[\t\u00a0]+/g, " ").replace(/\s+/g, " ").trim();
}

function splitLines(text: string): string[] {
  return text
    .replace(/\r/g, "\n")
    .replace(/\u0000/g, "")
    .split("\n")
    .map(normalizeLine)
    .filter(Boolean);
}

function normalizeHeading(value: string): string {
  return value.toUpperCase()
    .replace(/[：]/g, ":")
    .replace(/[\s:.,;]+/g, " ")
    .trim();
}

function isPlaceholder(value: string): boolean {
  const normalized = value.trim().replace(/^[\[({]+|[\])}]+$/g, "").trim().toLowerCase();
  return new Set([
    "", "destination", "origin", "insert destination", "insert origin",
    "to be advised", "tba", "tbd", "n/a", "na", "not available",
    "not provided", "unknown", "see attached", "refer to attached",
    "example", "sample", "placeholder"
  ]).has(normalized);
}

function isSectionHeading(value: string): boolean {
  const normalized = normalizeHeading(value);
  if (SECTION_HEADINGS.has(normalized)) return true;
  if (/^(?:SECTION|PART)\s+[A-Z0-9]+$/.test(normalized)) return true;
  if (/^(?:CARRIER|VESSEL|SHIPPER|CONSIGNEE|CONTAINER|CARGO|ROUTING|FREIGHT)\s+(?:DETAILS|INFORMATION|PARTICULARS)$/.test(normalized)) return true;
  return false;
}

function isFieldLabel(value: string): boolean {
  const candidate = normalizeHeading(value).replace(/:$/, "");
  return Object.values(LABEL_ALIASES).some((aliases) =>
    aliases.some((alias) => normalizeHeading(alias) === candidate)
  );
}

function cleanValue(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = normalizeLine(value)
    .replace(/^[\s:;,#|.\-–—]+|[\s;,#|]+$/g, "")
    .trim();
  if (isPlaceholder(cleaned) || isSectionHeading(cleaned) || isFieldLabel(cleaned)) return null;
  if (/^(?:\(?\s*(?:origin|destination|shipper|consignee|carrier)\s*\)?)$/i.test(cleaned)) return null;
  if (cleaned.length > 300) return null;
  return cleaned || null;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function readLabel(lines: string[], aliases: readonly string[]): LabelValue {
  const orderedAliases = [...aliases].sort((a, b) => b.length - a.length);
  const labelPattern = orderedAliases.map(escapeRegex).join("|");
  const inlinePattern = new RegExp(
    "^\\s*(" + labelPattern + ")\\s*(?::|=|#|：|–|—|\\s-\\s)\\s*(.*?)\\s*$",
    "i"
  );

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const inline = line.match(inlinePattern);
    if (inline) {
      const value = cleanValue(inline[2]);
      if (value) {
        return {
          value,
          evidence: {
            source_line: line.slice(0, 500),
            matched_label: inline[1],
            line_number: index + 1,
            method: "explicit_label"
          }
        };
      }
      continue;
    }

    const exact = orderedAliases.find((alias) => normalizeHeading(line).replace(/:$/, "") === normalizeHeading(alias));
    if (!exact) continue;

    for (let next = index + 1; next < Math.min(lines.length, index + 3); next += 1) {
      const candidateLine = lines[next];
      if (isSectionHeading(candidateLine) || isFieldLabel(candidateLine)) break;
      const value = cleanValue(candidateLine);
      if (!value) continue;
      return {
        value,
        evidence: {
          source_line: candidateLine.slice(0, 500),
          matched_label: exact,
          line_number: next + 1,
          method: "explicit_label"
        }
      };
    }
  }

  return { value: null, evidence: null };
}

function classifyDocument(lines: string[], fileName: string): {
  type: FreightDocumentType;
  source: FreightTextExtraction["classification_source"];
} {
  const titleLines = lines.slice(0, 14).map(normalizeHeading);
  const headingCandidates: Array<{ type: FreightDocumentType; pattern: RegExp }> = [
    { type: "bill_of_lading", pattern: /^(?:(?:ORIGINAL|COPY|NON NEGOTIABLE|NEGOTIABLE) )?(?:OCEAN )?BILL OF LADING(?: SEA WAYBILL)?$/ },
    { type: "bill_of_lading", pattern: /^SEA WAYBILL$/ },
    { type: "commercial_invoice", pattern: /^(?:COMMERCIAL )?INVOICE$/ },
    { type: "packing_list", pattern: /^(?:DETAILED )?PACKING LIST$/ },
    { type: "customs_declaration", pattern: /^(?:CUSTOMS|IMPORT|EXPORT) DECLARATION$/ },
    { type: "credit_note", pattern: /^(?:CREDIT NOTE|CREDIT MEMO|CREDIT ADVICE)$/ },
    { type: "purchase_order", pattern: /^(?:PURCHASE ORDER|PURCHASE ORDER CONFIRMATION|PURCHASE ORDER ACKNOWLEDGEMENT|P O)$/ },
    { type: "certificate_of_origin", pattern: /^(?:CERTIFICATE OF ORIGIN|ORIGIN CERTIFICATE)$/ },
    { type: "proforma_invoice", pattern: /^PRO ?FORMA INVOICE$/ },
    { type: "consignment_note", pattern: /^(?:CONSIGNMENT NOTE|GOODS CONSIGNMENT NOTE|CMR CONSIGNMENT NOTE)$/ },
    { type: "delivery_order", pattern: /^(?:DELIVERY ORDER|D O)$/ },
    { type: "air_waybill", pattern: /^(?:AIR WAYBILL|AIR CONSIGNMENT NOTE)$/ }
  ];

  for (const line of titleLines) {
    const match = headingCandidates.find((candidate) => candidate.pattern.test(line));
    if (match) return { type: match.type, source: "document_heading" };
  }

  const name = fileName.toLowerCase().replace(/[_-]+/g, " ");
  if (/\b(?:bill of lading|b l|bol|sea waybill)\b/.test(name)) {
    return { type: "bill_of_lading", source: "file_name" };
  }
  if (/\bcommercial invoice\b/.test(name)) {
    return { type: "commercial_invoice", source: "file_name" };
  }
  if (/\bpacking list\b/.test(name)) {
    return { type: "packing_list", source: "file_name" };
  }
  if (/\bcustoms declaration\b/.test(name)) {
    return { type: "customs_declaration", source: "file_name" };
  }
  if (/\b(?:credit note|credit memo)\b/.test(name)) {
    return { type: "credit_note", source: "file_name" };
  }
  if (/\b(?:purchase order|po)\b/.test(name)) {
    return { type: "purchase_order", source: "file_name" };
  }
  if (/\b(?:certificate of origin|origin certificate)\b/.test(name)) {
    return { type: "certificate_of_origin", source: "file_name" };
  }
  if (/\bpro ?forma invoice\b/.test(name)) {
    return { type: "proforma_invoice", source: "file_name" };
  }
  if (/\bconsignment note\b/.test(name)) {
    return { type: "consignment_note", source: "file_name" };
  }
  if (/\bdelivery order\b/.test(name)) {
    return { type: "delivery_order", source: "file_name" };
  }
  if (/\bair waybill\b/.test(name)) {
    return { type: "air_waybill", source: "file_name" };
  }
  return { type: "unknown", source: "unclassified" };
}

function parseWeight(value: string | null): { amount: number | null; unit: string | null } {
  if (!value) return { amount: null, unit: null };
  const match = value.match(/([0-9][0-9,]*(?:\.\d+)?)\s*(KGS?|KG|LBS?|LB|MT|TONNES?|TONS?)\b/i);
  if (!match) return { amount: null, unit: null };
  const amount = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) return { amount: null, unit: null };
  const token = match[2].toUpperCase();
  const unit = ["KG", "KGS"].includes(token) ? "kg"
    : ["LB", "LBS"].includes(token) ? "lb"
      : ["MT", "TONNE", "TONNES"].includes(token) ? "mt" : "ton";
  return { amount, unit };
}

function parseAmount(value: string | null): number | null {
  if (!value) return null;
  const match = value.match(/(?:[A-Z]{3}\s*)?([0-9][0-9,]*(?:\.\d+)?)(?:\s*[A-Z]{3})?/i);
  if (!match) return null;
  const amount = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function parsePercentage(value: string | null): number | null {
  if (!value) return null;
  const match = value.match(/([0-9]+(?:\.\d+)?)\s*%?/);
  if (!match) return null;
  const rate = Number(match[1]);
  return Number.isFinite(rate) && rate >= 0 && rate <= 100 ? rate : null;
}

function extractContainerNumbers(lines: string[]): string[] {
  const values = new Set<string>();
  let contextUntil = -1;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (isSectionHeading(line)) contextUntil = -1;
    if (/\b(?:container|equipment|cntr)\b/i.test(line)) contextUntil = Math.max(contextUntil, index + 2);

    const hasContext = index <= contextUntil || /\b(?:container|equipment|cntr)\b/i.test(line);
    if (!hasContext) continue;

    const matches = line.toUpperCase().match(/\b[A-Z]{4}[\s-]?\d{7}\b/g) ?? [];
    for (const candidate of matches) {
      values.add(candidate.replace(/[\s-]/g, ""));
      if (values.size >= 100) return [...values];
    }
  }
  return [...values];
}

function extractTerms(lines: string[], evidence: Record<string, FreightFieldEvidence>): {
  incoterms: string | null;
  freight_payment_terms: FreightTextExtraction["freight_payment_terms"];
} {
  const incotermValue = readLabel(lines, LABEL_ALIASES.incoterms);
  if (incotermValue.evidence) evidence.incoterms = incotermValue.evidence;
  const incotermMatch = incotermValue.value?.toUpperCase().match(/\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/);
  const incoterms = incotermMatch && INCOTERMS_2020.has(incotermMatch[1]) ? incotermMatch[1] : null;

  const payment = readLabel(lines, LABEL_ALIASES.freight_payment_terms);
  if (payment.evidence) evidence.freight_payment_terms = payment.evidence;
  const upper = payment.value?.toUpperCase() ?? "";
  const freightPayment = /\bPREPAID\b/.test(upper) ? "prepaid"
    : /\bCOLLECT\b/.test(upper) ? "collect"
      : /\bTHIRD[ -]?PARTY\b/.test(upper) ? "third_party" : null;

  return { incoterms, freight_payment_terms: freightPayment };
}

function readAndRecord(
  lines: string[],
  field: keyof typeof LABEL_ALIASES,
  evidence: Record<string, FreightFieldEvidence>
): string | null {
  const result = readLabel(lines, LABEL_ALIASES[field]);
  if (result.evidence) evidence[field] = result.evidence;
  return result.value;
}

export function parseFreightDocumentText(text: string, fileName = ""): FreightTextParseResult {
  const lines = splitLines(text);
  const evidence: Record<string, FreightFieldEvidence> = {};
  const classification = classifyDocument(lines, fileName);

  const shipmentReference = readAndRecord(lines, "shipment_reference", evidence);
  const billOfLading = readAndRecord(lines, "bill_of_lading_number", evidence);
  const houseBill = readAndRecord(lines, "house_bill_of_lading_number", evidence);
  const booking = readAndRecord(lines, "booking_reference", evidence);
  const tracking = readAndRecord(lines, "tracking_number", evidence);
  const carrier = readAndRecord(lines, "carrier", evidence);
  const scacRaw = readAndRecord(lines, "scac", evidence);
  const vessel = readAndRecord(lines, "vessel_or_flight_number", evidence);
  const shipper = readAndRecord(lines, "shipper", evidence);
  const consignee = readAndRecord(lines, "consignee", evidence);
  const notifyParty = readAndRecord(lines, "notify_party", evidence);
  const origin = readAndRecord(lines, "origin_port", evidence);
  const destination = readAndRecord(lines, "destination_port", evidence);
  const originLocodeRaw = readAndRecord(lines, "origin_unlocode", evidence);
  const destinationLocodeRaw = readAndRecord(lines, "destination_unlocode", evidence);
  const grossRaw = readAndRecord(lines, "gross_weight", evidence);
  const netRaw = readAndRecord(lines, "net_weight", evidence);
  const packagesRaw = readAndRecord(lines, "package_count", evidence);
  const cbmRaw = readAndRecord(lines, "measurement_cbm", evidence);
  const declaredRaw = readAndRecord(lines, "declared_value", evidence);
  const currencyRaw = readAndRecord(lines, "declared_currency", evidence);
  const hsRaw = readAndRecord(lines, "hs_codes", evidence);
  const cargo = readAndRecord(lines, "cargo_description", evidence);
  const invoiceNumber = readAndRecord(lines, "invoice_number", evidence);
  const invoiceDate = readAndRecord(lines, "invoice_date", evidence);
  const dueDate = readAndRecord(lines, "due_date", evidence);
  const creditNoteNumber = readAndRecord(lines, "credit_note_number", evidence);
  const originalInvoiceNumber = readAndRecord(lines, "original_invoice_number", evidence);
  const creditNoteReason = readAndRecord(lines, "credit_note_reason", evidence);
  const purchaseOrderNumber = readAndRecord(lines, "purchase_order_number", evidence);
  const supplier = readAndRecord(lines, "supplier", evidence);
  const buyer = readAndRecord(lines, "buyer", evidence);
  const subtotalRaw = readAndRecord(lines, "subtotal", evidence);
  const taxAmountRaw = readAndRecord(lines, "tax_amount", evidence);
  const taxRateRaw = readAndRecord(lines, "tax_rate", evidence);
  const invoiceTotalRaw = readAndRecord(lines, "invoice_total", evidence);
  const paymentTerms = readAndRecord(lines, "payment_terms", evidence);
  const countryOfOrigin = readAndRecord(lines, "country_of_origin", evidence);
  const certificateNumber = readAndRecord(lines, "certificate_number", evidence);
  const originCriteria = readAndRecord(lines, "origin_criteria", evidence);
  const terms = extractTerms(lines, evidence);

  const gross = parseWeight(grossRaw);
  const net = parseWeight(netRaw);
  const packageMatch = packagesRaw?.match(/([0-9][0-9,]*)\s*([A-Z]+)?/i);
  const packageCount = packageMatch ? Number(packageMatch[1].replace(/,/g, "")) : NaN;
  const packageUnit = packageMatch?.[2]?.toLowerCase() ?? null;
  const cbmMatch = cbmRaw?.match(/([0-9][0-9,]*(?:\.\d+)?)/);
  const cbm = cbmMatch ? Number(cbmMatch[1].replace(/,/g, "")) : NaN;
  const declaredMatch = declaredRaw?.match(/(?:([A-Z]{3})\s*)?([0-9][0-9,]*(?:\.\d+)?)(?:\s*([A-Z]{3}))?/i);
  const declaredAmount = declaredMatch ? Number(declaredMatch[2].replace(/,/g, "")) : NaN;
  const inlineInvoiceCurrency = invoiceTotalRaw?.match(/\b[A-Z]{3}\b/)?.[0] ?? null;
  const currency = (declaredMatch?.[1] ?? declaredMatch?.[3] ?? inlineInvoiceCurrency ?? currencyRaw ?? "").toUpperCase();
  const invoiceTotal = parseAmount(invoiceTotalRaw) ?? (Number.isFinite(declaredAmount) ? declaredAmount : null);
  const hsCodes = (hsRaw?.match(/\b\d{4}(?:[. -]?\d{2}){1,3}\b/g) ?? [])
    .map((code) => code.replace(/[. -]/g, ""))
    .filter((code) => [6, 8, 10].includes(code.length));
  const scac = scacRaw?.replace(/\s+/g, "").toUpperCase() ?? null;
  const originLocode = originLocodeRaw?.replace(/\s+/g, "").toUpperCase() ?? null;
  const destinationLocode = destinationLocodeRaw?.replace(/\s+/g, "").toUpperCase() ?? null;

  const extraction: FreightTextExtraction = {
    document_type: classification.type,
    classification_source: classification.source,
    shipment_reference: shipmentReference,
    bill_of_lading_number: billOfLading,
    house_bill_of_lading_number: houseBill,
    booking_reference: booking,
    tracking_number: tracking,
    carrier,
    scac: scac && /^[A-Z0-9]{4}$/.test(scac) ? scac : null,
    vessel_or_flight_number: vessel,
    shipper,
    consignee,
    notify_party: notifyParty,
    origin_port: origin,
    destination_port: destination,
    origin_unlocode: originLocode && /^[A-Z]{2}[A-Z0-9]{3}$/.test(originLocode) ? originLocode : null,
    destination_unlocode: destinationLocode && /^[A-Z]{2}[A-Z0-9]{3}$/.test(destinationLocode) ? destinationLocode : null,
    container_numbers: extractContainerNumbers(lines),
    gross_weight: Number.isFinite(gross.amount) ? gross.amount : null,
    weight_unit: gross.unit,
    net_weight: Number.isFinite(net.amount) ? net.amount : null,
    net_weight_unit: net.unit,
    package_count: Number.isSafeInteger(packageCount) && packageCount >= 0 ? packageCount : null,
    package_unit: packageUnit,
    measurement_cbm: Number.isFinite(cbm) && cbm >= 0 ? cbm : null,
    incoterms: terms.incoterms,
    freight_payment_terms: terms.freight_payment_terms,
    declared_value: Number.isFinite(declaredAmount) && declaredAmount >= 0 ? declaredAmount : null,
    declared_currency: /^[A-Z]{3}$/.test(currency) ? currency : null,
    hs_codes: [...new Set(hsCodes)],
    cargo_description: cargo,
    invoice_number: invoiceNumber,
    invoice_date: invoiceDate,
    due_date: dueDate,
    credit_note_number: creditNoteNumber,
    original_invoice_number: originalInvoiceNumber,
    credit_note_reason: creditNoteReason,
    purchase_order_number: purchaseOrderNumber,
    supplier,
    buyer,
    subtotal: parseAmount(subtotalRaw),
    tax_amount: parseAmount(taxAmountRaw),
    tax_rate: parsePercentage(taxRateRaw),
    invoice_total: invoiceTotal,
    payment_terms: paymentTerms,
    country_of_origin: countryOfOrigin,
    certificate_number: certificateNumber,
    origin_criteria: originCriteria,
    line_items: []
  };

  const invalidContainerNumbers = extraction.container_numbers
    .map((containerNumber) => ({
      containerNumber,
      validation: validateISO6346ContainerNumber(containerNumber)
    }))
    .filter((item) => !item.validation.valid)
    .map((item) => ({
      containerNumber: item.containerNumber,
      calculatedCheckDigit: item.validation.calculatedCheckDigit ?? -1,
      suggestedCorrection: item.validation.suggestedCorrection ?? ""
    }));

  const warnings: string[] = [];
  if (lines.length === 0 || text.trim().length < 80) {
    warnings.push("No readable PDF text layer was found. This file may be scanned and requires OCR or manual review.");
  }
  if (classification.source === "file_name") {
    warnings.push("Document type was suggested by the file name only. Confirm it against the document heading.");
  }
  if (classification.type === "unknown") {
    warnings.push("Document type could not be identified from a clear heading or file name.");
  }
  if (invalidContainerNumbers.length > 0) {
    warnings.push("One or more container numbers failed the ISO 6346 check-digit calculation. Verify each identifier against the source.");
  }
  if (extraction.origin_unlocode || extraction.destination_unlocode) {
    warnings.push("UN/LOCODE values passed format validation only. Confirm them against the current UNECE location register.");
  }

  return { extraction, fieldEvidence: evidence, invalidContainerNumbers, warnings };
}
