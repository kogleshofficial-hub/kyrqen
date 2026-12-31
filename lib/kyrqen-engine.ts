import { buildCarrierInvoiceAudit, type FinancialChargeRecord } from "./intelligence/carrier-invoice-audit.ts";
import { inferDocumentKind, type FreightDocumentKind, type LocalFreightDocument } from "./kyrqen-rules-engine.ts";

export * from "./kyrqen-rules-engine.ts";
export type { CarrierInvoiceAudit, CarrierInvoiceComparison } from "./intelligence/carrier-invoice-audit.ts";

/** Returns a local-only example for the public carrier quote checker. */
export function buildCarrierInvoiceSampleAudit() {
  const common = {
    organization_id: "sample-organization",
    shipment_id: "DEMO-SHIPMENT-0148",
    currency: "USD"
  };
  const charges: FinancialChargeRecord[] = [
    { ...common, id: "sample-quote-freight", charge_kind: "quoted_freight", direction: "customer_quote", description: "Ocean Freight", amount: 1400 },
    { ...common, id: "sample-invoice-freight", charge_kind: "vendor_freight", direction: "vendor_invoice", description: "Ocean Freight", amount: 1500 },
    { ...common, id: "sample-quote-thc", charge_kind: "terminal_handling", direction: "customer_quote", description: "THC", amount: 200 },
    { ...common, id: "sample-invoice-thc", charge_kind: "terminal_handling", direction: "vendor_invoice", description: "THC", amount: 285 }
  ];
  return buildCarrierInvoiceAudit(charges);
}


export type FreightFieldKey =
  | "shipper" | "consignee" | "notify_party" | "port_of_loading" | "port_of_discharge"
  | "vessel_voyage" | "booking_reference" | "bill_of_lading_number" | "invoice_reference"
  | "container_number" | "seal_number" | "hs_code" | "package_count" | "gross_weight" | "net_weight";

export type FreightFieldEvidence = {
  documentId: string;
  fileName: string;
  documentKind: FreightDocumentKind;
  pageNumber: number;
  lineNumber: number;
  sourceLine: string;
  ocrConfidence: number | null;
  manualReview: boolean;
};

export type ExtractedFreightField = {
  key: FreightFieldKey;
  label: string;
  value: string;
  evidence: FreightFieldEvidence;
};

type FieldRule = {
  key: FreightFieldKey;
  label: string;
  pattern: RegExp;
  format?: (match: RegExpMatchArray) => string;
};

const FIELD_RULES: FieldRule[] = [
  { key: "shipper", label: "Shipper", pattern: /^\s*(?:SHIPPER|EXPORTER|SENDER)\s*[:#=]\s*(.+?)\s*$/gim },
  { key: "consignee", label: "Consignee", pattern: /^\s*(?:CONSIGNEE|IMPORTER|RECEIVER)\s*[:#=]\s*(.+?)\s*$/gim },
  { key: "notify_party", label: "Notify party", pattern: /^\s*NOTIFY\s+PARTY\s*[:#=]\s*(.+?)\s*$/gim },
  { key: "port_of_loading", label: "Port of loading", pattern: /^\s*(?:PORT\s+OF\s+LOADING|POL)\s*[:#=]\s*(.+?)\s*$/gim },
  { key: "port_of_discharge", label: "Port of discharge", pattern: /^\s*(?:PORT\s+OF\s+DISCHARGE|POD)\s*[:#=]\s*(.+?)\s*$/gim },
  { key: "vessel_voyage", label: "Vessel / voyage", pattern: /^\s*(?:VESSEL\s*\/\s*VOYAGE|VESSEL(?:\s+NAME)?|VOYAGE)\s*[:#=]\s*(.+?)\s*$/gim },
  { key: "booking_reference", label: "Booking reference", pattern: /\b(?:BOOKING(?:\s+(?:NO|NUMBER|REF|REFERENCE))?|BKG)\s*[:#=]\s*([A-Z0-9][A-Z0-9/-]{2,})\b/gi },
  { key: "bill_of_lading_number", label: "Bill of Lading number", pattern: /\b(?:(?:MASTER|HOUSE)\s+)?(?:B\/L|BILL\s+OF\s+LADING)(?:\s+(?:NO|NUMBER|REF|REFERENCE))?\s*[:#=]\s*([A-Z0-9][A-Z0-9/-]{2,})\b/gi },
  { key: "invoice_reference", label: "Invoice reference", pattern: /\b(?:INVOICE|INV)\s*(?:NO|NUMBER|REF|REFERENCE)\s*[:#=]\s*([A-Z0-9][A-Z0-9/-]{2,})\b/gi },
  { key: "container_number", label: "Container number", pattern: /\b(?:CONTAINER(?:\s+(?:NO|NUMBER))?|CNTR)\s*[:#=]?\s*([A-Z]{3}[UJZ]\d{7})\b/gi },
  { key: "seal_number", label: "Seal number", pattern: /\bSEAL(?:\s+(?:NO|NUMBER))?\s*[:#= -]*([A-Z0-9-]{4,})\b/gi },
  { key: "hs_code", label: "HS code", pattern: /\bHS\s*CODE\s*[:#=]*\s*(\d{4}\.\d{2}(?:\.\d{2,4})?|\d{6,10})\b/gi },
  { key: "package_count", label: "Package count", pattern: /\b(\d[\d,]*)\s*(CTNS?|CARTONS?|PKGS?|PACKAGES?|PLTS?|PALLETS?)\b/gi, format: (match) => match[1] + " " + match[2].toUpperCase() },
  { key: "gross_weight", label: "Gross weight", pattern: /\bGROSS(?:\s+WEIGHT)?\s*[:#= -]*([0-9][0-9,]*(?:\.\d{1,4})?)\s*(KG|KGS|LB|LBS|MT|MTS|TONNE|TONNES)\b/gi, format: (match) => match[1] + " " + match[2].toUpperCase() },
  { key: "net_weight", label: "Net weight", pattern: /\bNET(?:\s+WEIGHT)?\s*[:#= -]*([0-9][0-9,]*(?:\.\d{1,4})?)\s*(KG|KGS|LB|LBS|MT|MTS|TONNE|TONNES)\b/gi, format: (match) => match[1] + " " + match[2].toUpperCase() }
];

/** Extracts values only when a source line provides a matching label and value. */
export function extractFreightPacketFields(documents: LocalFreightDocument[]): ExtractedFreightField[] {
  const fields: ExtractedFreightField[] = [];
  for (const rawDocument of documents) {
    const documentKind = inferDocumentKind(rawDocument);
    for (const page of rawDocument.pages) {
      for (const line of page.lines) {
        for (const rule of FIELD_RULES) {
          for (const match of line.text.matchAll(rule.pattern)) {
            const value = (rule.format ? rule.format(match) : match[1] ?? "").trim();
            if (!value) continue;
            const confidence = typeof line.confidence === "number" && Number.isFinite(line.confidence)
              ? line.confidence
              : null;
            fields.push({
              key: rule.key,
              label: rule.label,
              value,
              evidence: {
                documentId: rawDocument.id,
                fileName: rawDocument.fileName,
                documentKind,
                pageNumber: page.pageNumber,
                lineNumber: line.lineNumber,
                sourceLine: line.text,
                ocrConfidence: confidence,
                manualReview: confidence !== null && confidence < 75
              }
            });
          }
        }
      }
    }
  }
  return fields;
}

export type FreightPacketReferenceGroup = {
  referenceType: "Booking" | "Bill of Lading" | "Invoice";
  reference: string;
  documents: Array<{ id: string; fileName: string; documentKind: FreightDocumentKind }>;
};

/** Links files only when the same printed booking, B/L or invoice reference is present. */
export function groupFreightDocumentsByReference(documents: LocalFreightDocument[]): FreightPacketReferenceGroup[] {
  const references: Array<{ type: FreightPacketReferenceGroup["referenceType"]; pattern: RegExp }> = [
    { type: "Booking", pattern: /\b(?:BOOKING(?:\s+(?:NO|NUMBER|REF|REFERENCE))?|BKG)\s*[:#=]\s*([A-Z0-9][A-Z0-9/-]{2,})\b/i },
    { type: "Bill of Lading", pattern: /\b(?:(?:MASTER|HOUSE)\s+)?(?:B\/L|BILL\s+OF\s+LADING)(?:\s+(?:NO|NUMBER|REF|REFERENCE))?\s*[:#=]\s*([A-Z0-9][A-Z0-9/-]{2,})\b/i },
    { type: "Invoice", pattern: /\b(?:INVOICE|INV)\s*(?:NO|NUMBER|REF|REFERENCE)\s*[:#=]\s*([A-Z0-9][A-Z0-9/-]{2,})\b/i }
  ];
  const groups = new Map<string, FreightPacketReferenceGroup>();
  for (const document of documents) {
    const documentKind = inferDocumentKind(document);
    const linked = new Set<string>();
    for (const page of document.pages) {
      for (const line of page.lines) {
        for (const reference of references) {
          const match = line.text.match(reference.pattern);
          const value = match?.[1]?.trim().toUpperCase();
          if (!value) continue;
          const key = reference.type + ":" + value.replace(/[^A-Z0-9]/g, "");
          if (linked.has(key)) continue;
          linked.add(key);
          const group = groups.get(key) ?? {
            referenceType: reference.type,
            reference: value,
            documents: []
          };
          if (!group.documents.some((item) => item.id === document.id)) {
            group.documents.push({ id: document.id, fileName: document.fileName, documentKind });
          }
          groups.set(key, group);
        }
      }
    }
  }
  return [...groups.values()].filter((group) => group.documents.length > 1);
}
