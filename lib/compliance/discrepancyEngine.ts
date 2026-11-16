import { validateISO6346ContainerNumber } from "./iso6346";

export type TradeDocumentKind =
  | "bill_of_lading"
  | "commercial_invoice"
  | "packing_list"
  | "certificate_of_origin"
  | "customs_declaration";

export type FreightPaymentTerm = "PREPAID" | "COLLECT" | "THIRD_PARTY" | "UNKNOWN";

export type FreightDocumentFacts = {
  kind: TradeDocumentKind;
  documentReference: string;
  grossWeight?: number | null;
  grossWeightUnit?: string | null;
  netWeight?: number | null;
  netWeightUnit?: string | null;
  packageCount?: number | null;
  volumeCbm?: number | null;
  containerNumbers?: string[];
  hsCodes?: string[];
  incoterm?: string | null;
  freightPaymentTerm?: FreightPaymentTerm;
  freightPaymentOverrideDocumented?: boolean;
  shipperName?: string | null;
  shipperTaxId?: string | null;
  shipperAddress?: string | null;
  consigneeName?: string | null;
  consigneeTaxId?: string | null;
  consigneeAddress?: string | null;
};

export type DiscrepancySeverity = "CRITICAL_CUSTOMS_HOLD" | "WARNING" | "ADVISORY";

export type DiscrepancyFinding = {
  code: string;
  severity: DiscrepancySeverity;
  field: string;
  message: string;
  documentReferences: string[];
  measuredVariancePercent?: number;
  suggestedAction: string;
};

export type DiscrepancyAuditResult = {
  findings: DiscrepancyFinding[];
  criticalCount: number;
  warningCount: number;
  advisoryCount: number;
  requiresHumanReview: boolean;
  disclaimer: string;
};

const VARIANCE_THRESHOLD_PERCENT = 0.5;
const INCOTERMS_2020 = new Set([
  "EXW", "FCA", "FAS", "FOB", "CFR", "CIF",
  "CPT", "CIP", "DAP", "DPU", "DDP"
]);

const WEIGHT_TO_KG: Readonly<Record<string, number>> = Object.freeze({
  KG: 1,
  KGS: 1,
  KILOGRAM: 1,
  KILOGRAMS: 1,
  LB: 0.45359237,
  LBS: 0.45359237,
  POUND: 0.45359237,
  POUNDS: 0.45359237,
  MT: 1000,
  T: 1000,
  TONNE: 1000,
  TONNES: 1000,
  TON: 907.18474,
  TONS: 907.18474
});

function toKilograms(value: number | null | undefined, unit: string | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0 || !unit) return null;
  const factor = WEIGHT_TO_KG[unit.trim().toUpperCase()];
  return factor ? value * factor : null;
}

function variancePercent(left: number, right: number): number {
  const denominator = Math.max(Math.abs(left), Math.abs(right));
  return denominator === 0 ? 0 : Math.abs(left - right) / denominator * 100;
}

function normalizeEntity(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9]/g, " ")
    .replace(/\b(PTE|LTD|LIMITED|SDN|BHD|LLC|INC|CORP|CORPORATION|CO)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshteinDistance(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  const current = new Array<number>(right.length + 1).fill(0);

  for (let i = 1; i <= left.length; i += 1) {
    current[0] = i;

    for (let j = 1; j <= right.length; j += 1) {
      const substitutionCost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + substitutionCost
      );
    }

    for (let j = 0; j <= right.length; j += 1) previous[j] = current[j];
  }

  return previous[right.length];
}

export function entityNameSimilarity(left: string, right: string): number {
  const a = normalizeEntity(left);
  const b = normalizeEntity(right);
  if (!a || !b) return 0;
  if (a === b) return 1;

  const distance = levenshteinDistance(a, b);
  return Math.max(0, 1 - distance / Math.max(a.length, b.length));
}

export function normalizeUNLocode(value: string): string | null {
  const normalized = value.trim().replace(/[\s-]/g, "").toUpperCase();
  return /^[A-Z]{2}[A-Z0-9]{3}$/.test(normalized) ? normalized : null;
}

export function normalizeSCAC(value: string): string | null {
  const normalized = value.trim().toUpperCase();
  return /^[A-Z]{4}$/.test(normalized) ? normalized : null;
}

export function normalizeHsCode(value: string): string | null {
  const normalized = value.replace(/[ .-]/g, "");
  return /^\d{6,10}$/.test(normalized) ? normalized : null;
}

export function normalizeIncoterm2020(value: string): string | null {
  const normalized = value.trim().toUpperCase();
  return INCOTERMS_2020.has(normalized) ? normalized : null;
}

function addVarianceFinding(
  findings: DiscrepancyFinding[],
  leftDocument: FreightDocumentFacts,
  rightDocument: FreightDocumentFacts,
  field: string,
  leftValue: number,
  rightValue: number,
  unitLabel: string
) {
  const variance = variancePercent(leftValue, rightValue);
  if (variance <= VARIANCE_THRESHOLD_PERCENT) return;

  findings.push({
    code: "CROSS_DOCUMENT_VARIANCE",
    severity: "CRITICAL_CUSTOMS_HOLD",
    field,
    message: `${field} differs by ${variance.toFixed(3)}% between ${leftDocument.documentReference} and ${rightDocument.documentReference} (${unitLabel}).`,
    documentReferences: [leftDocument.documentReference, rightDocument.documentReference],
    measuredVariancePercent: Number(variance.toFixed(3)),
    suggestedAction: "Compare the source pages, confirm the correct figure with the shipper, and record an approved correction before relying on the manifest."
  });
}

function compareParty(
  findings: DiscrepancyFinding[],
  leftDocument: FreightDocumentFacts,
  rightDocument: FreightDocumentFacts,
  party: "shipper" | "consignee",
  threshold: number
) {
  const leftName = party === "shipper" ? leftDocument.shipperName : leftDocument.consigneeName;
  const rightName = party === "shipper" ? rightDocument.shipperName : rightDocument.consigneeName;
  if (!leftName || !rightName) return;

  const similarity = entityNameSimilarity(leftName, rightName);
  if (similarity < threshold) {
    findings.push({
      code: "PARTY_NAME_REVIEW",
      severity: "WARNING",
      field: party + "_name",
      message: `${party} names differ across ${leftDocument.documentReference} and ${rightDocument.documentReference} (normalised similarity ${(similarity * 100).toFixed(1)}%).`,
      documentReferences: [leftDocument.documentReference, rightDocument.documentReference],
      suggestedAction: "Verify the legal entity name, registration or tax identifier, and full address with the source documents. Similarity is a review aid, not proof of legal identity."
    });
  }

  const leftTaxId = party === "shipper" ? leftDocument.shipperTaxId : leftDocument.consigneeTaxId;
  const rightTaxId = party === "shipper" ? rightDocument.shipperTaxId : rightDocument.consigneeTaxId;
  if (leftTaxId && rightTaxId && normalizeEntity(leftTaxId) !== normalizeEntity(rightTaxId)) {
    findings.push({
      code: "PARTY_TAX_ID_MISMATCH",
      severity: "CRITICAL_CUSTOMS_HOLD",
      field: party + "_tax_id",
      message: `${party} tax identifiers differ between ${leftDocument.documentReference} and ${rightDocument.documentReference}.`,
      documentReferences: [leftDocument.documentReference, rightDocument.documentReference],
      suggestedAction: "Stop automated completion and obtain the correct identifier from an authorised source."
    });
  }
}

function compareContainers(
  findings: DiscrepancyFinding[],
  leftDocument: FreightDocumentFacts,
  rightDocument: FreightDocumentFacts
) {
  const left = [...new Set((leftDocument.containerNumbers ?? []).map((value) => value.replace(/\s/g, "").toUpperCase()))].sort();
  const right = [...new Set((rightDocument.containerNumbers ?? []).map((value) => value.replace(/\s/g, "").toUpperCase()))].sort();
  if (left.length === 0 || right.length === 0) return;

  const invalid = [...left, ...right].filter((value) => !validateISO6346ContainerNumber(value).valid);
  if (invalid.length > 0) {
    findings.push({
      code: "ISO6346_CHECK_DIGIT_FAILURE",
      severity: "CRITICAL_CUSTOMS_HOLD",
      field: "container_numbers",
      message: `Container identifiers failed ISO 6346 validation: ${[...new Set(invalid)].join(", ")}.`,
      documentReferences: [leftDocument.documentReference, rightDocument.documentReference],
      suggestedAction: "Check each identifier against the original document and equipment owner records. Do not apply OCR suggestions automatically."
    });
  }

  if (left.join("|") !== right.join("|")) {
    findings.push({
      code: "CONTAINER_LIST_MISMATCH",
      severity: "CRITICAL_CUSTOMS_HOLD",
      field: "container_numbers",
      message: "Container lists differ between the Bill of Lading and Packing List.",
      documentReferences: [leftDocument.documentReference, rightDocument.documentReference],
      suggestedAction: "Reconcile the equipment list with the shipper and carrier before finalising the shipment record."
    });
  }
}

export function compareFreightDocuments(
  documents: readonly FreightDocumentFacts[],
  entitySimilarityThreshold = 0.88
): DiscrepancyAuditResult {
  const findings: DiscrepancyFinding[] = [];

  for (const document of documents) {
    const gross = toKilograms(document.grossWeight, document.grossWeightUnit);
    const net = toKilograms(document.netWeight, document.netWeightUnit ?? document.grossWeightUnit);
    if (gross !== null && net !== null && net > gross) {
      findings.push({
        code: "NET_WEIGHT_EXCEEDS_GROSS",
        severity: "CRITICAL_CUSTOMS_HOLD",
        field: "net_weight",
        message: `Net weight exceeds gross weight in ${document.documentReference}.`,
        documentReferences: [document.documentReference],
        suggestedAction: "Verify the source figures and units. Do not infer a correction."
      });
    }

    for (const containerNumber of document.containerNumbers ?? []) {
      const validation = validateISO6346ContainerNumber(containerNumber);
      if (!validation.valid) {
        findings.push({
          code: "ISO6346_CHECK_DIGIT_FAILURE",
          severity: "CRITICAL_CUSTOMS_HOLD",
          field: "container_numbers",
          message: `Container ${validation.normalized} failed ISO 6346 check-digit validation.`,
          documentReferences: [document.documentReference],
          suggestedAction: validation.suggestedCorrection
            ? `Verify against the source; the calculated check digit suggests ${validation.suggestedCorrection}.`
            : "Verify the complete container identifier against the source."
        });
      }
    }

    for (const hsCode of document.hsCodes ?? []) {
      if (!normalizeHsCode(hsCode)) {
        findings.push({
          code: "HS_CODE_FORMAT_INVALID",
          severity: "WARNING",
          field: "hs_codes",
          message: `HS code ${hsCode} is not a 6–10 digit numeric code.`,
          documentReferences: [document.documentReference],
          suggestedAction: "Check the declared tariff code against the destination customs tariff. Format validation does not confirm tariff classification."
        });
      }
    }

    if (document.incoterm && !normalizeIncoterm2020(document.incoterm)) {
      findings.push({
        code: "INCOTERM_NOT_IN_2020_SET",
        severity: "WARNING",
        field: "incoterm",
        message: `Incoterm ${document.incoterm} is not one of the eleven Incoterms® 2020 rule codes.`,
        documentReferences: [document.documentReference],
        suggestedAction: "Confirm the contractual delivery term and named place with the parties."
      });
    }
  }

  const billOfLading = documents.find((document) => document.kind === "bill_of_lading");
  const packingList = documents.find((document) => document.kind === "packing_list");

  if (billOfLading && packingList) {
    const blGross = toKilograms(billOfLading.grossWeight, billOfLading.grossWeightUnit);
    const packingGross = toKilograms(packingList.grossWeight, packingList.grossWeightUnit);
    if (blGross !== null && packingGross !== null) {
      addVarianceFinding(findings, billOfLading, packingList, "Gross weight", blGross, packingGross, "kg");
    }

    if (billOfLading.packageCount != null && packingList.packageCount != null &&
        Number.isFinite(billOfLading.packageCount) && Number.isFinite(packingList.packageCount)) {
      addVarianceFinding(findings, billOfLading, packingList, "Package count",
        billOfLading.packageCount, packingList.packageCount, "packages");
    }

    if (billOfLading.volumeCbm != null && packingList.volumeCbm != null &&
        Number.isFinite(billOfLading.volumeCbm) && Number.isFinite(packingList.volumeCbm)) {
      addVarianceFinding(findings, billOfLading, packingList, "Volume", billOfLading.volumeCbm, packingList.volumeCbm, "CBM");
    }

    compareContainers(findings, billOfLading, packingList);
    compareParty(findings, billOfLading, packingList, "shipper", entitySimilarityThreshold);
    compareParty(findings, billOfLading, packingList, "consignee", entitySimilarityThreshold);
  }

  for (const document of documents) {
    const incoterm = normalizeIncoterm2020(document.incoterm ?? "");
    const payment = document.freightPaymentTerm ?? "UNKNOWN";
    if (incoterm && payment !== "UNKNOWN" && !document.freightPaymentOverrideDocumented) {
      findings.push({
        code: "INCOTERM_FREIGHT_PAYMENT_REVIEW",
        severity: "ADVISORY",
        field: "freight_payment_term",
        message: `Check the freight payment instruction against the contractual ${incoterm} rule and booking arrangement.`,
        documentReferences: [document.documentReference],
        suggestedAction: "Confirm the named place, booking party, freight payer, and any documented payment override. Incoterms allocate obligations and costs; they do not by themselves establish the carrier's invoice payment instruction."
      });
    }
  }

  const criticalCount = findings.filter((item) => item.severity === "CRITICAL_CUSTOMS_HOLD").length;
  const warningCount = findings.filter((item) => item.severity === "WARNING").length;
  const advisoryCount = findings.filter((item) => item.severity === "ADVISORY").length;

  return {
    findings,
    criticalCount,
    warningCount,
    advisoryCount,
    requiresHumanReview: findings.length > 0,
    disclaimer: "This is a deterministic document-consistency pre-check, not a customs decision, legal opinion, tariff determination, or guarantee that a shipment will clear."
  };
}
