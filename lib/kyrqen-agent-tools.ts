import { validateISO6346ContainerNumber } from "./compliance/iso6346.ts";
import { validateIataAirWaybillNumber } from "./compliance/tradeValidator.ts";

export type KyrqenAgentDocument = {
  id?: string;
  shipment_id?: string | null;
  file_name: string;
  document_type?: string | null;
  extraction_review_status?: string | null;
  missing_fields?: string[] | null;
  processing_error?: string | null;
  extracted_data?: Record<string, unknown> | null;
};
export type KyrqenAgentShipment = {
  id?: string;
  reference?: string | null;
  tracking_number?: string | null;
  origin_port?: string | null;
  destination_port?: string | null;
  container_numbers?: string[] | null;
};
export type KyrqenAgentWorkspace = {
  workspaceName?: string;
  shipmentCount?: number;
  documentCount?: number;
  pendingCount?: number;
  discrepancyCount?: number;
  documents?: KyrqenAgentDocument[];
  shipments?: KyrqenAgentShipment[];
  discrepancies?: Array<Record<string, unknown>>;
};
export type ToolBadge = { id: string; label: string; count: number };
export type KyrqenAgentToolResult = {
  facts: {
    containerChecks: Array<Record<string, unknown>>;
    airWaybillChecks: Array<Record<string, unknown>>;
    weightChecks: Array<Record<string, unknown>>;
    documentComparisons: Array<Record<string, unknown>>;
    incotermChecks: Array<Record<string, unknown>>;
    portLookups: Array<Record<string, unknown>>;
    workspace: Record<string, unknown>;
    supplierDraftContext: Record<string, unknown>;
    limits: string[];
  };
  badges: ToolBadge[];
};

const PORTS: Readonly<Record<string, { name: string; country: string }>> = Object.freeze({
  MYPKG: { name: "Port Klang", country: "Malaysia" },
  SGSIN: { name: "Singapore", country: "Singapore" },
  CNSHA: { name: "Shanghai", country: "China" },
  NLRTM: { name: "Rotterdam", country: "Netherlands" },
  USLAX: { name: "Los Angeles", country: "United States" },
  DEHAM: { name: "Hamburg", country: "Germany" },
  KRPUS: { name: "Busan", country: "South Korea" },
  AEJEA: { name: "Jebel Ali", country: "United Arab Emirates" }
});
const INCOTERMS: Readonly<Record<string, string>> = Object.freeze({
  EXW: "The seller makes the goods available at the named place. The buyer arranges collection and main carriage.",
  FCA: "The seller hands the goods to the buyer's nominated carrier at the named place.",
  FAS: "For sea or inland waterway transport. The seller places the goods alongside the vessel at the named port.",
  FOB: "For sea or inland waterway transport. The seller delivers the goods on board the vessel at the named port.",
  CFR: "For sea or inland waterway transport. The seller pays carriage to the named destination port. Risk passes when the goods are on board at origin.",
  CIF: "For sea or inland waterway transport. The seller pays carriage and minimum insurance to the named destination port. Risk passes when the goods are on board at origin.",
  CPT: "The seller pays carriage to the named destination. Risk passes when the goods are handed to the first carrier.",
  CIP: "The seller pays carriage and required insurance to the named destination. Risk passes when the goods are handed to the first carrier.",
  DAP: "The seller delivers the goods ready for unloading at the named destination. The buyer handles import clearance and duties.",
  DPU: "The seller delivers and unloads the goods at the named destination. The buyer handles import clearance and duties.",
  DDP: "The seller delivers the goods at the named destination and handles import clearance and duties."
});
const SELLER_PAYS_MAIN_FREIGHT = new Set(["CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"]);
const BUYER_USUALLY_ARRANGES_MAIN_FREIGHT = new Set(["EXW", "FCA", "FAS", "FOB"]);

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function numeric(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}
function normalizeUnit(value: string): "KG" | "LB" | "MT" | null {
  const unit = value.trim().toUpperCase();
  if (unit === "KG" || unit === "KGS") return "KG";
  if (unit === "LB" || unit === "LBS") return "LB";
  if (unit === "MT" || unit === "TONNE" || unit === "TONNES") return "MT";
  return null;
}
function toKg(value: number, unitText: string): number | null {
  const unit = normalizeUnit(unitText);
  if (!unit || value < 0 || !Number.isFinite(value)) return null;
  return unit === "LB" ? value * 0.45359237 : unit === "MT" ? value * 1000 : value;
}
function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}
function docType(document: KyrqenAgentDocument): string {
  return String(document.document_type ?? record(document.extracted_data).document_type ?? "").toLowerCase();
}
function docWeight(document: KyrqenAgentDocument, field: "gross_weight" | "net_weight") {
  const extracted = record(document.extracted_data);
  const value = numeric(extracted[field]);
  const unit = String(extracted[field === "gross_weight" ? "weight_unit" : "net_weight_unit"] ?? extracted.weight_unit ?? "");
  const kilograms = value === null ? null : toKg(value, unit);
  return value === null || kilograms === null ? null : { source: document.file_name, field, originalValue: value, originalUnit: unit, kilograms };
}
function promptWeights(prompt: string): Array<Record<string, unknown>> {
  const readings: Array<{ field: string; value: number; unit: string; kg: number }> = [];
  const pattern = /\b(gross(?:\s+weight)?|net(?:\s+weight)?|vgm|weight)\s*[:=]?\s*([\d,]+(?:\.\d+)?)\s*(kgs?|lbs?|mt|tonnes?)\b/gi;
  for (const match of prompt.matchAll(pattern)) {
    const value = Number(match[2].replace(/,/g, ""));
    const kg = toKg(value, match[3]);
    if (kg === null) continue;
    readings.push({ field: match[1].toLowerCase().replace(/\s+/g, "_"), value, unit: match[3], kg });
  }
  const facts: Array<Record<string, unknown>> = readings.map((item) => ({
    source: "question", field: item.field, originalValue: item.value, originalUnit: item.unit, kilograms: Number(item.kg.toFixed(3))
  }));
  const gross = readings.find((item) => item.field.startsWith("gross"));
  const net = readings.find((item) => item.field.startsWith("net"));
  if (gross && net) {
    const difference = net.kg - gross.kg;
    facts.push({
      check: "net_vs_gross",
      grossKg: Number(gross.kg.toFixed(3)),
      netKg: Number(net.kg.toFixed(3)),
      differenceKg: Number(difference.toFixed(3)),
      result: difference > 0 ? "net_exceeds_gross_review_required" : "net_does_not_exceed_gross"
    });
  }
  return facts;
}
function compareDocuments(documents: KyrqenAgentDocument[]): Array<Record<string, unknown>> {
  const groups = new Map<string, KyrqenAgentDocument[]>();
  for (const document of documents) {
    if (!document.shipment_id) continue;
    const group = groups.get(document.shipment_id) ?? [];
    group.push(document);
    groups.set(document.shipment_id, group);
  }
  const comparisons: Array<Record<string, unknown>> = [];
  for (const [shipmentId, rows] of groups) {
    const bill = rows.find((row) => /bill_of_lading|bill of lading|\bbol\b|\bb\/l\b/.test(docType(row)));
    const packing = rows.find((row) => /packing_list|packing list/.test(docType(row)));
    if (!bill || !packing) continue;
    for (const field of ["gross_weight", "net_weight"] as const) {
      const a = docWeight(bill, field);
      const b = docWeight(packing, field);
      if (!a || !b) continue;
      const difference = b.kilograms - a.kilograms;
      comparisons.push({
        shipmentId,
        field,
        billOfLading: { file: bill.file_name, value: a.originalValue, unit: a.originalUnit, kilograms: Number(a.kilograms.toFixed(3)) },
        packingList: { file: packing.file_name, value: b.originalValue, unit: b.originalUnit, kilograms: Number(b.kilograms.toFixed(3)) },
        packingListMinusBillOfLadingKg: Number(difference.toFixed(3)),
        absoluteVariancePercent: a.kilograms === 0 ? null : Number((Math.abs(difference) / Math.abs(a.kilograms) * 100).toFixed(4))
      });
    }
  }
  return comparisons;
}
function incotermFacts(text: string, source: string): Array<Record<string, unknown>> {
  const terms = [...new Set(text.toUpperCase().match(/\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/g) ?? [])];
  const payments = [...new Set(text.toUpperCase().match(/\b(PREPAID|COLLECT)\b/g) ?? [])];
  return terms.map((term) => {
    let possibleConflict: string | null = null;
    if (payments.includes("COLLECT") && SELLER_PAYS_MAIN_FREIGHT.has(term)) {
      possibleConflict = "The term usually places main-carriage cost with the seller, while the transport text says freight collect. Confirm the sales contract and carrier booking.";
    } else if (payments.includes("PREPAID") && BUYER_USUALLY_ARRANGES_MAIN_FREIGHT.has(term)) {
      possibleConflict = "The term usually leaves main-carriage booking with the buyer, while the transport text says freight prepaid. Confirm who booked and pays the carrier.";
    }
    return {
      sourceFile: source,
      incoterm: term, rule: INCOTERMS[term], freightPaymentTermsFound: payments,
      possiblePaymentConflict: possibleConflict,
      source: "Incoterms 2020 summary. Confirm the named place, contract wording and actual carrier booking."
    };
  });
}
function portFacts(text: string): Array<Record<string, unknown>> {
  const codes = new Set(text.toUpperCase().match(/\b[A-Z]{2}[A-Z2-9]{3}\b/g) ?? []);
  return [...codes].map((code) => ({
    code,
    knownPort: PORTS[code] ?? null,
    note: PORTS[code]
      ? "Matched the built-in common-port reference list. This is not a live port-call or schedule check."
      : "The five-character shape alone does not confirm that this UN/LOCODE exists."
  }));
}
function containerFacts(prompt: string, documents: KyrqenAgentDocument[], shipments: KyrqenAgentShipment[]) {
  const values = new Set<string>();
  for (const match of prompt.toUpperCase().matchAll(/\b[A-Z]{4}[0-9]{7}\b/g)) values.add(match[0]);
  for (const document of documents) for (const number of strings(record(document.extracted_data).container_numbers)) values.add(number.toUpperCase());
  for (const shipment of shipments) for (const number of strings(shipment.container_numbers)) values.add(number.toUpperCase());
  return [...values].map((container) => {
    const result = validateISO6346ContainerNumber(container);
    return {
      container, formatValid: result.formatValid, valid: result.valid,
      suppliedDigit: result.suppliedCheckDigit, expectedDigit: result.calculatedCheckDigit,
      estimatedFeeSaved: null,
      note: result.valid
        ? "ISO 6346 check digit matches. This does not prove registration or physical identity."
        : result.formatValid
          ? "Check digit does not match. Verify the printed source before changing any record."
          : "Identifier format is not valid for ISO 6346."
    };
  });
}
function airWaybillFacts(prompt: string, documents: KyrqenAgentDocument[]) {
  const values = new Set<string>();
  for (const match of prompt.matchAll(/\b[0-9]{3}-?[0-9]{8}\b/g)) values.add(match[0]);
  for (const document of documents) {
    const extracted = record(document.extracted_data);
    for (const value of [extracted.master_air_waybill_number, extracted.air_waybill_number]) {
      if (typeof value === "string" && /^[0-9]{3}-?[0-9]{8}$/.test(value.trim())) values.add(value.trim());
    }
  }
  return [...values].map((number) => {
    const result = validateIataAirWaybillNumber(number);
    return {
      airWaybill: number, formatValid: result.formatValid, valid: result.valid,
      airlinePrefix: result.airlinePrefix, serialNumber: result.serialNumber,
      suppliedDigit: result.suppliedCheckDigit, expectedDigit: result.expectedCheckDigit,
      note: "This checks the Master AWB format and Mod-7 digit only. It does not confirm allocation or shipment existence."
    };
  });
}

export function runKyrqenAgentTools(prompt: string, workspace: KyrqenAgentWorkspace): KyrqenAgentToolResult {
  const documents = Array.isArray(workspace.documents) ? workspace.documents.slice(0, 50) : [];
  const shipments = Array.isArray(workspace.shipments) ? workspace.shipments.slice(0, 50) : [];
  const pending = documents.filter((document) => document.extraction_review_status === "pending");
  const pendingSummary = pending.slice(0, 10).map((document) => ({
    file: document.file_name, type: document.document_type ?? "unknown",
    missingFields: (document.missing_fields ?? []).slice(0, 20),
    processingError: document.processing_error ?? null, shipmentId: document.shipment_id ?? null
  }));
  const documentTexts = documents.map((document) => {
    const extracted = record(document.extracted_data);
    return {
      source: document.file_name,
      text: [
        document.document_type, extracted.incoterms, extracted.freight_payment_terms,
        extracted.origin_unlocode, extracted.destination_unlocode, extracted.origin_port, extracted.destination_port
      ].filter(Boolean).join(" ")
    };
  });
  const allText = [
    prompt,
    ...documentTexts.map((item) => item.text),
    ...shipments.map((shipment) => [shipment.origin_port, shipment.destination_port].filter(Boolean).join(" "))
  ].join("\n");

  const facts = {
    containerChecks: containerFacts(prompt, documents, shipments),
    airWaybillChecks: airWaybillFacts(prompt, documents),
    weightChecks: promptWeights(prompt),
    documentComparisons: compareDocuments(documents),
    incotermChecks: [
      ...incotermFacts(prompt, "question"),
      ...documentTexts.flatMap((item) => incotermFacts(item.text, item.source))
    ],
    portLookups: portFacts(allText),
    workspace: {
      name: workspace.workspaceName ?? "Workspace",
      shipmentCount: workspace.shipmentCount ?? shipments.length,
      documentCount: workspace.documentCount ?? documents.length,
      pendingCount: workspace.pendingCount ?? pending.length,
      discrepancyCount: workspace.discrepancyCount ?? 0,
      pendingDocuments: pendingSummary,
      shipments: shipments.slice(0, 15).map((shipment) => ({
        reference: shipment.reference ?? null, trackingNumber: shipment.tracking_number ?? null,
        origin: shipment.origin_port ?? null, destination: shipment.destination_port ?? null,
        containerNumbers: strings(shipment.container_numbers)
      })),
      openDiscrepancies: (workspace.discrepancies ?? []).slice(0, 25)
    },
    supplierDraftContext: {
      requested: /supplier|shipper|carrier|whatsapp|wechat|draft|message|email/i.test(prompt),
      languageRequested: /bahasa|malay|melayu/i.test(prompt) ? "ms" : /mandarin|chinese|中文/i.test(prompt) ? "zh" : /spanish|español/i.test(prompt) ? "es" : "en",
      preferredFormat: /whatsapp|wechat|chat/i.test(prompt) ? "short_chat_note" : /email|mail/i.test(prompt) ? "email" : "choose_from_request",
      sourceFiles: pendingSummary
    }
  };
  const badges: ToolBadge[] = [];
  if (facts.containerChecks.length) badges.push({ id: "iso6346", label: "Checked ISO 6346 container math", count: facts.containerChecks.length });
  if (facts.airWaybillChecks.length) badges.push({ id: "iata", label: "Checked Air Waybill Mod-7 math", count: facts.airWaybillChecks.length });
  if (facts.weightChecks.length || facts.documentComparisons.length) badges.push({ id: "weight", label: "Checked weight units and comparisons", count: facts.weightChecks.length + facts.documentComparisons.length });
  if (facts.incotermChecks.length) badges.push({ id: "incoterms", label: "Checked freight terms", count: facts.incotermChecks.length });
  if (facts.portLookups.length) badges.push({ id: "ports", label: "Checked port codes", count: facts.portLookups.length });
  if (documents.length) badges.push({ id: "workspace", label: "Read workspace file records", count: documents.length });
  return {
    facts: {
      ...facts,
      limits: [
        "A matching container or AWB check digit does not prove that an identifier is registered or belongs to a shipment.",
        "A weight variance is a comparison, not proof of the correct source value.",
        "An Incoterm and freight-payment mismatch is a prompt for review, not a legal finding.",
        "No fee savings are estimated because carrier and amendment charges vary.",
        "Workspace records are limited to rows visible to the signed-in user through Supabase access rules."
      ]
    },
    badges
  };
}
