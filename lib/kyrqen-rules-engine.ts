import { validateISO6346ContainerNumber } from "./compliance/iso6346.ts";
import {
  normalizeHSCode,
  validateIataAirWaybillNumber,
  validateUNLocode
} from "./compliance/tradeValidator.ts";
import { normalizeWeightToKilograms, type WeightUnit } from "./compliance/weightReconciler.ts";

export type FreightDocumentKind =
  | "bill_of_lading"
  | "commercial_invoice"
  | "packing_list"
  | "air_waybill"
  | "certificate_of_origin"
  | "consignment_note"
  | "other";

export type LocalEvidenceLine = {
  text: string;
  lineNumber: number;
  /** Top-origin pixel coordinate from the local PDF text layer or OCR page. */
  y?: number;
  x?: number;
  width?: number;
  height?: number;
};

export type LocalEvidencePage = {
  pageNumber: number;
  width: number;
  height: number;
  lines: LocalEvidenceLine[];
};

export type LocalFreightDocument = {
  id: string;
  fileName: string;
  kind?: FreightDocumentKind;
  pages: LocalEvidencePage[];
};

export type EvidencePointer = {
  documentId: string;
  fileName: string;
  documentKind: FreightDocumentKind;
  pageNumber: number;
  lineNumber: number;
  yCoordinate: number | null;
  sourceLine: string;
};

export type RuleRisk = {
  label: string;
  detail: string;
  basis: "carrier_amendment" | "delay_and_demurrage";
  estimateOnly: true;
};

export type FreightRuleFlag = {
  id: string;
  code: string;
  severity: "red" | "amber";
  title: string;
  message: string;
  evidence: EvidencePointer[];
  risk: RuleRisk;
};

export type FreightRulesResult = {
  engine: "kyrqen-local-rules";
  version: "1.1.0";
  activeRuleCount: 25;
  documentCount: number;
  flags: FreightRuleFlag[];
  status: "clear" | "review_required";
  limitations: string[];
};

type SourceRecord = {
  doc: LocalFreightDocument & { kind: FreightDocumentKind };
  page: LocalEvidencePage;
  line: LocalEvidenceLine;
};

type WeightValue = {
  kind: "gross" | "net" | "vgm" | "tare";
  value: number;
  unit: WeightUnit;
  kg: number;
  source: SourceRecord;
};

type PackageValue = {
  count: number;
  unit: string;
  family: "carton" | "package" | "pallet" | "other";
  source: SourceRecord;
};

type DatedValue = {
  kind: "invoice" | "packing" | "cargo_receipt" | "shipped_on_board";
  timestamp: number;
  source: SourceRecord;
};

type FieldValue = {
  value: string;
  source: SourceRecord;
};

type CarrierChargeValue = {
  charge: string;
  currency: string;
  amount: number;
  side: "quote" | "billed";
  reference: string | null;
  source: SourceRecord;
};

function extractCarrierCharges(records: SourceRecord[]): CarrierChargeValue[] {
  const pattern = /\b(QUOTE(?:D)?|BILLED|INVOICE|CHARGED)\s+(OCEAN\s+FREIGHT|THC|BAF|SEAL\s+FEE|DOC(?:UMENT)?\s+FEE)\s*[:#=]?\s*(USD|RM|MYR|EUR)\s*([0-9][0-9,]*(?:\.\d{1,2})?)\b/gi;
  const values: CarrierChargeValue[] = [];
  const documentReferences = new Map<string, string | null>();
  for (const source of records) {
    if (!documentReferences.has(source.doc.id)) {
      const documentText = source.doc.pages.flatMap((page) => page.lines.map((line) => line.text)).join(" ");
      const referenceMatch = documentText.match(/\bBOOKING(?:\s+(?:NO|NUMBER|REF|REFERENCE))?\s*[:#=-]?\s*([A-Z0-9][A-Z0-9/-]{2,})\b/i);
      documentReferences.set(
        source.doc.id,
        referenceMatch?.[1] ? referenceMatch[1].toUpperCase().replace(/[^A-Z0-9]/g, "") : null
      );
    }
    const reference = documentReferences.get(source.doc.id) ?? null;
    for (const match of source.line.text.matchAll(pattern)) {
      const side: CarrierChargeValue["side"] = /^QUOTE/i.test(match[1]) ? "quote" : "billed";
      const amount = Number(match[4].replace(/,/g, ""));
      if (!Number.isFinite(amount) || amount < 0) continue;
      values.push({
        charge: match[2].toUpperCase().replace(/\s+/g, " "),
        currency: match[3].toUpperCase() === "RM" ? "MYR" : match[3].toUpperCase(),
        amount,
        side,
        reference,
        source
      });
    }
  }
  return values;
}
const CARRIER_RISK: RuleRisk = {
  label: "Potential $100–$150 carrier amendment fee",
  detail: "Illustrative carrier amendment exposure. Actual charges depend on the carrier, contract and booking.",
  basis: "carrier_amendment",
  estimateOnly: true
};

const CUSTOMS_RISK: RuleRisk = {
  label: "Potential 24–48h hold and $250/day demurrage",
  detail: "Illustrative delay and demurrage exposure, not a prediction or guaranteed saving. Actual costs depend on port, carrier and free-time terms.",
  basis: "delay_and_demurrage",
  estimateOnly: true
};

export const KYRQEN_RULE_CATALOG = [
  { code: "CONTAINER_FORMAT", label: "Container number format" },
  { code: "CONTAINER_CHECK_DIGIT", label: "ISO 6346 check digit" },
  { code: "AWB_FORMAT", label: "Master AWB format" },
  { code: "AWB_MOD7", label: "Master AWB Mod-7 check digit" },
  { code: "WEIGHT_UNIT", label: "Weight unit normalization" },
  { code: "NET_GROSS", label: "Net weight versus gross weight" },
  { code: "CROSS_DOCUMENT_GROSS", label: "Cross-document gross weight" },
  { code: "VGM_RECONCILIATION", label: "Verified gross mass reconciliation" },
  { code: "SEAL_EXTRACTION", label: "Seal number extraction" },
  { code: "SEAL_CROSS_DOCUMENT", label: "Cross-document seal consistency" },
  { code: "PACKAGE_COUNT", label: "Package count extraction" },
  { code: "PACKAGE_UNIT", label: "Package unit consistency" },
  { code: "INCOTERM_CODE", label: "Incoterms 2020 code" },
  { code: "FREIGHT_TERM", label: "Freight payment term" },
  { code: "INCOTERM_FREIGHT_PAIR", label: "Incoterm and freight term review" },
  { code: "UNLOCODE_ORIGIN", label: "Origin UN/LOCODE syntax" },
  { code: "UNLOCODE_DESTINATION", label: "Destination UN/LOCODE syntax" },
  { code: "ROUTE_SANITY", label: "Route endpoint sanity" },
  { code: "DATE_CHRONOLOGY", label: "Document date chronology" },
  { code: "DG_KEYWORD", label: "Dangerous-goods description watch" },
  { code: "DG_SUPPORTING_DOC", label: "Dangerous-goods document reference" },
  { code: "HS_FORMAT", label: "HS code structure" },
  { code: "HS_CROSS_DOCUMENT", label: "Cross-document HS code consistency" },
  { code: "INVOICE_REFERENCE", label: "Invoice reference consistency" },
  { code: "CARRIER_CHARGE_VARIANCE", label: "Quoted versus billed carrier charges" }
] as const;

const INCOTERMS = new Set([
  "EXW", "FCA", "FAS", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"
]);

const CONTAINER_PATTERN = /\b[A-Z]{3}[UJZ][0-9]{7}\b/g;
const AWB_PATTERN = /\b[0-9]{3}-?[0-9]{8}\b/g;
const HS_PATTERN = /\b[0-9]{4}\.[0-9]{2}(?:\.[0-9]{2,4})?\b/g;
const DG_PATTERN = /\b(?:lithium|battery|UN\s?\d{4}|flammable|aerosol|corrosive|hazmat)\b/i;
const DANGEROUS_GOODS_REFERENCE_PATTERN = /\b(?:MSDS|SDS|IMO\s+DGD|DANGEROUS\s+GOODS\s+DECLARATION)\b/i;

function inferDocumentKind(document: LocalFreightDocument): FreightDocumentKind {
  if (document.kind) return document.kind;
  const name = document.fileName.toLowerCase();
  if (/\b(?:awb|air.?waybill|mawb)\b/.test(name)) return "air_waybill";
  if (/\b(?:invoice|commercial.?invoice|ci)\b/.test(name)) return "commercial_invoice";
  if (/\b(?:packing|pack.?list|pl)\b/.test(name)) return "packing_list";
  if (/\b(?:certificate|origin|form.?d|form.?e|rcep)\b/.test(name)) return "certificate_of_origin";
  if (/\b(?:consignment|delivery.?note|cn)\b/.test(name)) return "consignment_note";
  if (/\b(?:bill.?of.?lading|bl|bol)\b/.test(name)) return "bill_of_lading";
  return "other";
}

function flattenDocuments(documents: LocalFreightDocument[]): SourceRecord[] {
  return documents.flatMap((raw) => {
    const doc = { ...raw, kind: inferDocumentKind(raw) };
    return doc.pages.flatMap((page) => page.lines.map((line) => ({ doc, page, line })));
  });
}

function evidence(record: SourceRecord): EvidencePointer {
  return {
    documentId: record.doc.id,
    fileName: record.doc.fileName,
    documentKind: record.doc.kind,
    pageNumber: record.page.pageNumber,
    lineNumber: record.line.lineNumber,
    yCoordinate: typeof record.line.y === "number" && Number.isFinite(record.line.y) ? record.line.y : null,
    sourceLine: record.line.text
  };
}

function makeFlag(
  flags: FreightRuleFlag[],
  code: string,
  severity: FreightRuleFlag["severity"],
  title: string,
  message: string,
  sources: SourceRecord[],
  risk: RuleRisk
): void {
  if (!sources.length) return;
  const unique = new Map<string, EvidencePointer>();
  for (const source of sources) {
    const ref = evidence(source);
    unique.set(ref.documentId + ":" + ref.pageNumber + ":" + ref.lineNumber, ref);
  }
  flags.push({
    id: code.toLowerCase() + "-" + flags.length.toString(36),
    code,
    severity,
    title,
    message,
    evidence: [...unique.values()],
    risk
  });
}

function matches(record: SourceRecord, pattern: RegExp): RegExpMatchArray[] {
  const flags = pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g";
  return [...record.line.text.matchAll(new RegExp(pattern.source, flags))];
}

function extractContainers(records: SourceRecord[]) {
  return records.flatMap((source) => {
    const labelled = source.line.text.match(/\b(?:CONTAINER(?:\s+(?:NO|NUMBER))?|CNTR)\s*[:#=]?\s*([A-Z0-9-]{4,16})\b/i);
    const values = labelled
      ? [labelled[1]]
      : matches(source, CONTAINER_PATTERN).map((match) => match[0]);
    return values.map((value) => ({ value: value.toUpperCase(), source }));
  });
}

function extractAirWaybills(records: SourceRecord[]) {
  return records.flatMap((source) => {
    const labelled = source.line.text.match(/\b(?:MASTER\s+)?(?:AWB|AIR\s*WAYBILL|MAWB)(?:\s+(?:NO|NUMBER))?\s*[:#=]?\s*([0-9-]{1,16})\b/i);
    if (labelled) return [{ value: labelled[1], source }];
    if (source.doc.kind !== "air_waybill") return [];
    return matches(source, AWB_PATTERN).map((match) => ({ value: match[0], source }));
  });
}

function extractWeights(records: SourceRecord[]): WeightValue[] {
  const result: WeightValue[] = [];
  const pattern = /\b(GROSS(?:\s+WEIGHT)?|NET(?:\s+WEIGHT)?|VERIFIED\s+GROSS\s+MASS|VGM|TARE(?:\s+WEIGHT)?)\s*[:#=\-]?\s*([0-9][0-9,]*(?:\.\d{1,4})?)\s*(KG|KGS|LB|LBS|MT|MTS|TONNE|TONNES)\b/gi;

  for (const source of records) {
    for (const match of source.line.text.matchAll(pattern)) {
      const label = match[1].toLowerCase();
      const rawUnit = match[3].toUpperCase();
      const value = Number(match[2].replace(/,/g, ""));
      if (!Number.isFinite(value) || value < 0) continue;
      const unit: WeightUnit = rawUnit.startsWith("KG") ? "KG" : rawUnit.startsWith("LB") ? "LB" : "MT";
      const kind: WeightValue["kind"] = label.startsWith("gross")
        ? "gross"
        : label.startsWith("net")
          ? "net"
          : label.startsWith("tare")
            ? "tare"
            : "vgm";
      result.push({ kind, value, unit, kg: normalizeWeightToKilograms(value, unit), source });
    }
  }
  return result;
}

function extractPackages(records: SourceRecord[]): PackageValue[] {
  const result: PackageValue[] = [];
  const pattern = /\b([0-9][0-9,]*)\s*(CTNS?|CARTONS?|PKGS?|PACKAGES?|PLTS?|PALLETS?)\b/gi;
  for (const source of records) {
    for (const match of source.line.text.matchAll(pattern)) {
      const rawUnit = match[2].toLowerCase();
      const family: PackageValue["family"] = /^(?:ctn|carton)/.test(rawUnit)
        ? "carton"
        : /^(?:plt|pallet)/.test(rawUnit)
          ? "pallet"
          : "package";
      result.push({ count: Number(match[1].replace(/,/g, "")), unit: rawUnit.toUpperCase(), family, source });
    }
  }
  return result;
}

function extractDates(records: SourceRecord[]): DatedValue[] {
  const result: DatedValue[] = [];
  const pattern = /\b(INVOICE\s+DATE|PACKING\s+LIST\s+DATE|PACKING\s+DATE|CARGO\s+RECEIPT\s+DATE|RECEIVED\s+BY\s+CARRIER|SHIPPED\s+ON\s+BOARD\s+DATE|ON\s+BOARD\s+DATE)\s*[:#=\-]?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[/. -]\d{1,2}[/. -]\d{4}|\d{1,2}\s+[A-Z]{3}\s+\d{4})/i;
  for (const source of records) {
    const match = source.line.text.match(pattern);
    if (!match) continue;
    const label = match[1].toLowerCase();
    const timestamp = parseFreightDate(match[2]);
    if (timestamp === null) continue;
    const kind: DatedValue["kind"] = label.startsWith("invoice")
      ? "invoice"
      : label.startsWith("packing")
        ? "packing"
        : label.startsWith("cargo") || label.startsWith("received")
          ? "cargo_receipt"
          : "shipped_on_board";
    result.push({ kind, timestamp, source });
  }
  return result;
}

function parseFreightDate(value: string): number | null {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  let year: number, month: number, day: number;
  if (iso) {
    year = Number(iso[1]); month = Number(iso[2]); day = Number(iso[3]);
  } else {
    const long = value.match(/^(\d{1,2})\s+([A-Z]{3})\s+(\d{4})$/i);
    if (long) {
      const months = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
      month = months.indexOf(long[2].toUpperCase()) + 1;
      day = Number(long[1]); year = Number(long[3]);
    } else {
      const dmy = value.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/);
      if (!dmy) return null;
      day = Number(dmy[1]); month = Number(dmy[2]); year = Number(dmy[3]);
    }
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const stamp = Date.UTC(year, month - 1, day);
  const date = new Date(stamp);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? stamp
    : null;
}

function extractFieldValues(records: SourceRecord[], pattern: RegExp): FieldValue[] {
  return records.flatMap((source) => {
    const match = source.line.text.match(pattern);
    return match?.[1] ? [{ value: match[1].trim().toUpperCase(), source }] : [];
  });
}

function extractPort(records: SourceRecord[], kind: "origin" | "destination"): FieldValue[] {
  const labelPattern = kind === "origin"
    ? /\b(?:PORT\s+OF\s+LOADING|PLACE\s+OF\s+RECEIPT|ORIGIN\s+(?:UN\/LOCODE|LOCODE))\b/i
    : /\b(?:PORT\s+OF\s+DISCHARGE|PLACE\s+OF\s+DELIVERY|DESTINATION\s+(?:UN\/LOCODE|LOCODE))\b/i;
  return records.flatMap((source) => {
    if (!labelPattern.test(source.line.text)) return [];
    const match = source.line.text.match(/\b([A-Z]{2}[A-Z2-9]{3})\b/i);
    return match ? [{ value: match[1].toUpperCase(), source }] : [];
  });
}

function extractIncoterms(records: SourceRecord[]): FieldValue[] {
  return records.flatMap((source) => {
    const match = source.line.text.toUpperCase().match(/\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/);
    return match ? [{ value: match[1], source }] : [];
  });
}

function hasPalletizationBreakdown(records: SourceRecord[]): boolean {
  return records.some((source) => /\b(?:palletization|palletisation|cartons?\s+per\s+pallet|packages?\s+per\s+pallet|pallet\s+breakdown)\b/i.test(source.line.text));
}

function compareValues<T>(
  values: Array<{ value: T; source: SourceRecord }>,
  normalize: (value: T) => string
): SourceRecord[] {
  if (values.length < 2) return [];
  const distinct = new Set(values.map((entry) => normalize(entry.value)));
  return distinct.size > 1 ? values.map((entry) => entry.source) : [];
}

function uniqueSources(values: SourceRecord[]): SourceRecord[] {
  const byLine = new Map<string, SourceRecord>();
  for (const source of values) byLine.set(source.doc.id + ":" + source.page.pageNumber + ":" + source.line.lineNumber, source);
  return [...byLine.values()];
}

/**
 * Run local-only freight checks over already extracted page text.
 * No file, document text, customer identifier or rule result is transmitted.
 * Sources must be prepared by a browser PDF/OCR reader and remain in memory.
 */
export type FreightRuleOptions = {
  strictContainer?: boolean;
  strictWeight?: boolean;
  weightTolerancePercent?: number;
  incoterms?: boolean;
};

export function analyzeFreightPacket(
  documents: LocalFreightDocument[],
  options: FreightRuleOptions = {}
): FreightRulesResult {
  const flags: FreightRuleFlag[] = [];
  const records = flattenDocuments(documents);
  const strictContainer = options.strictContainer !== false;
  const strictWeight = options.strictWeight !== false;
  const tolerancePercent = Number.isFinite(options.weightTolerancePercent)
    ? Math.min(5, Math.max(0, options.weightTolerancePercent ?? 0.5))
    : 0.5;
  const checkIncoterms = options.incoterms !== false;

  // 01–02: ISO 6346 container identification and check digit.
  if (strictContainer) {
  const containers = extractContainers(records);
  for (const item of containers) {
    const result = validateISO6346ContainerNumber(item.value);
    if (!result.formatValid) {
      makeFlag(flags, "CONTAINER_FORMAT", "red", "Container number format needs review", result.error ?? "The container identifier does not match the ISO 6346 structure.", [item.source], CARRIER_RISK);
    } else if (!result.valid) {
      makeFlag(flags, "CONTAINER_CHECK_DIGIT", "red", "Container check digit does not match", item.value + " has supplied digit " + result.suppliedCheckDigit + "; ISO 6346 calculates " + result.calculatedCheckDigit + ". Check the printed source before requesting a correction.", [item.source], CARRIER_RISK);
    }
  }
  }
    const uniqueContainers = compareValues(containers, (value) => value.replace(/[\s-]/g, ""));
  if (uniqueContainers.length) {
    makeFlag(flags, "CONTAINER_CHECK_DIGIT", "amber", "Container identifiers differ across the packet", "The documents contain different container identifiers. Confirm that every file belongs to the same booking and container set.", uniqueContainers, CARRIER_RISK);
  }

  // 03–04: Master AWB format and Mod-7 digit. House AWBs are not inferred as MAWBs.
  const awbs = extractAirWaybills(records);
  for (const item of awbs) {
    const result = validateIataAirWaybillNumber(item.value);
    if (!result.formatValid) {
      makeFlag(flags, "AWB_FORMAT", "red", "Master AWB format needs review", result.error ?? "Expected an 11-digit Master AWB.", [item.source], CARRIER_RISK);
    } else if (!result.valid) {
      makeFlag(flags, "AWB_MOD7", "red", "Master AWB Mod-7 digit does not match", item.value + " has supplied digit " + result.suppliedCheckDigit + "; the Mod-7 calculation expects " + result.expectedCheckDigit + ". Confirm the printed airline-issued number.", [item.source], CARRIER_RISK);
    }
  }

  if (strictWeight) {
  const weights = extractWeights(records);
  // 05: The input unit must be recognizable before it can be normalized.
  for (const source of records) {
    if (/\b(?:GROSS|NET|VGM|TARE)\b/i.test(source.line.text)
      && /\b[0-9][0-9,]*(?:\.\d+)?\s*[A-Z]{2,5}\b/i.test(source.line.text)
      && !/\b(?:KG|KGS|LB|LBS|MT|MTS|TONNE|TONNES)\b/i.test(source.line.text)) {
      makeFlag(flags, "WEIGHT_UNIT", "amber", "Weight unit is not recognized", "Confirm whether the value is KG, LB or MT before comparing it with other documents.", [source], CARRIER_RISK);
    }
  }

  // 06: Net weight cannot be greater than gross weight within the same source.
  for (const gross of weights.filter((item) => item.kind === "gross")) {
    const net = weights.find((item) => item.kind === "net" && item.source.doc.id === gross.source.doc.id);
    if (net && net.kg > gross.kg + 1e-9) {
      makeFlag(flags, "NET_GROSS", "red", "Net weight exceeds gross weight", "Net weight is " + net.kg.toFixed(3) + " KG while gross weight is " + gross.kg.toFixed(3) + " KG after unit conversion. Verify both figures and units against the original source.", [gross.source, net.source], CARRIER_RISK);
    }
  }

  // 07: Compare B/L, invoice and packing-list gross weights in KG.
  const crossDocGross = weights.filter((item) => item.kind === "gross" && item.source.doc.kind !== "other");
  if (crossDocGross.length > 1) {
    const baseline = crossDocGross[0];
    const mismatches = crossDocGross.filter((item) => Math.abs(item.kg - baseline.kg) > Math.max(5, baseline.kg * (tolerancePercent / 100)));
    if (mismatches.length) {
      makeFlag(flags, "CROSS_DOCUMENT_GROSS", "amber", "Gross weight differs across documents", "The packet contains gross-weight values outside the saved " + tolerancePercent + "% tolerance. Confirm the authoritative figure with the source owner; Kyrqen does not choose which document is correct.", [baseline.source, ...mismatches.map((item) => item.source)], CARRIER_RISK);
    }
  }

  // 08: Compare the declared VGM with cargo gross + container tare.
  for (const vgm of weights.filter((item) => item.kind === "vgm")) {
    const sameDoc = weights.filter((item) => item.source.doc.id === vgm.source.doc.id);
    const gross = sameDoc.find((item) => item.kind === "gross");
    const tare = sameDoc.find((item) => item.kind === "tare");
    if (!gross || !tare) continue;
    const expected = gross.kg + tare.kg;
    const tolerance = Math.max(expected * 0.05, 500);
    if (Math.abs(vgm.kg - expected) > tolerance) {
      makeFlag(flags, "VGM_RECONCILIATION", "amber", "Declared VGM differs from gross cargo plus tare", "Declared VGM is " + vgm.kg.toFixed(3) + " KG; gross cargo plus tare is " + expected.toFixed(3) + " KG. The configured screen tolerance is the greater of 5% or 500 KG. Confirm the applicable method and source values.", [gross.source, tare.source, vgm.source], CARRIER_RISK);
    }
  }

  }

  // 09–10: Extract seal values and compare them across source documents.
  const seals = records.flatMap((source) => {
    const match = source.line.text.match(/\bSEAL(?:\s*(?:NO|NUMBER))?[:\s#-]*([A-Z0-9-]{1,})\b/i);
    return match?.[1] ? [{ value: match[1].toUpperCase(), source }] : [];
  });
  for (const item of seals) {
    if (!/^[A-Z0-9-]{4,}$/.test(item.value)) {
      makeFlag(flags, "SEAL_EXTRACTION", "amber", "Seal number needs manual confirmation", "The detected seal text does not match the expected alphanumeric format. Check the printed source.", [item.source], CARRIER_RISK);
    }
  }
  const sealMismatch = compareValues(seals, (value) => value);
  if (sealMismatch.length) {
    makeFlag(flags, "SEAL_CROSS_DOCUMENT", "red", "Seal numbers differ across the packet", "The documents show different seal identifiers. Verify the physical seal and the source owner's records before release.", sealMismatch, CARRIER_RISK);
  }

  // 11–12: Package quantity and unit-family reconciliation.
  const packages = extractPackages(records);
  if (packages.some((item) => !Number.isSafeInteger(item.count) || item.count <= 0)) {
    makeFlag(flags, "PACKAGE_COUNT", "amber", "Package count needs review", "A package quantity is zero, negative or outside the supported whole-number range.", packages.filter((item) => item.count <= 0).map((item) => item.source), CUSTOMS_RISK);
  }
  const packageFamilies = new Set(packages.map((item) => item.family));
  const packageGroups = new Map<PackageValue["family"], PackageValue[]>();
  for (const item of packages) {
    const group = packageGroups.get(item.family) ?? [];
    group.push(item);
    packageGroups.set(item.family, group);
  }
  for (const [family, group] of packageGroups) {
    const counts = new Set(group.map((item) => item.count));
    if (counts.size > 1) {
      makeFlag(flags, "PACKAGE_COUNT", "amber", "Package counts differ across documents", "The documents list different quantities in the " + family + " unit family. Confirm whether the source documents describe the same shipment scope and whether any revision was issued.", group.map((item) => item.source), CUSTOMS_RISK);
    }
  }
  if (packageFamilies.size > 1 && !hasPalletizationBreakdown(records)) {
    makeFlag(flags, "PACKAGE_UNIT", "amber", "Package units differ without a breakdown", "The packet mixes cartons, packages or pallets without a stated palletization breakdown. Confirm the packing hierarchy; do not assume the counts are directly comparable.", packages.map((item) => item.source), CUSTOMS_RISK);
  }

  if (checkIncoterms) {
  // 13–15: Incoterms tokens and freight payment wording. Flag for review, not as legal advice.
  const incoterms = extractIncoterms(records).filter((item) => INCOTERMS.has(item.value));
  const labelledTradeTerms = records.flatMap((source) => {
    const match = source.line.text.match(/\bINCOTERMS?(?:\s+2020)?\s*[:#=]?\s*([A-Z]{3})\b/i);
    return match ? [{ value: match[1].toUpperCase(), source }] : [];
  });
  for (const item of labelledTradeTerms.filter((entry) => !INCOTERMS.has(entry.value))) {
    makeFlag(flags, "INCOTERM_CODE", "amber", "Trade term requires manual review", item.value + " is not one of the eleven supported Incoterms 2020 codes. Check the contract wording and named place.", [item.source], CUSTOMS_RISK);
  }
  const freightTerms = records.flatMap((source) => {
    const line = source.line.text.toUpperCase();
    const prepaid = /\bFREIGHT\s+PREPAID\b|\bPREPAID\b/.test(line);
    const collect = /\bFREIGHT\s+COLLECT\b|\bCOLLECT\b/.test(line);
    return prepaid ? [{ value: "prepaid", source }] : collect ? [{ value: "collect", source }] : [];
  });
  const termPairs = incoterms.flatMap((term) => freightTerms.filter((freight) => {
    const code = term.value;
    return (["EXW", "FOB"].includes(code) && freight.value === "prepaid")
      || (["CFR", "CIF"].includes(code) && freight.value === "collect");
  }));
  if (termPairs.length) {
    const sources = uniqueSources([...termPairs.map((pair) => pair.source), ...incoterms.filter((term) => ["EXW", "FOB", "CFR", "CIF"].includes(term.value)).map((term) => term.source)]);
    makeFlag(flags, "INCOTERM_FREIGHT_PAIR", "amber", "Incoterm and freight wording needs confirmation", "The stated Incoterm and freight-payment wording may not describe the same commercial arrangement. This is a contract-review prompt, not a legal determination; confirm the named place and agreed freight payer.", sources, CUSTOMS_RISK);
  }

  }

  // 16–18: UN/LOCODE syntax and route endpoint sanity.
  const origins = extractPort(records, "origin");
  const destinations = extractPort(records, "destination");
  for (const item of origins) {
    const check = validateUNLocode(item.value);
    if (!check.structureValid || !check.countryCodeValid) {
      makeFlag(flags, "UNLOCODE_ORIGIN", "amber", "Origin UN/LOCODE needs review", item.value + " does not pass the five-character country/location syntax check. No live UNECE location registry is bundled in this browser mode.", [item.source], CUSTOMS_RISK);
    }
  }
  for (const item of destinations) {
    const check = validateUNLocode(item.value);
    if (!check.structureValid || !check.countryCodeValid) {
      makeFlag(flags, "UNLOCODE_DESTINATION", "amber", "Destination UN/LOCODE needs review", item.value + " does not pass the five-character country/location syntax check. No live UNECE location registry is bundled in this browser mode.", [item.source], CUSTOMS_RISK);
    }
  }
  if (origins.length && destinations.length && origins[0].value === destinations[0].value) {
    makeFlag(flags, "ROUTE_SANITY", "amber", "Origin and destination are identical", "The first origin and destination codes are the same. Confirm the route and the intended locations. This local check does not determine whether a code is an airport, seaport or inland terminal.", [origins[0].source, destinations[0].source], CUSTOMS_RISK);
  }

  // 19: Chronology guard for packing/cargo receipt/on-board dates.
  const dates = extractDates(records);
  const invoice = dates.find((item) => item.kind === "invoice");
  const packing = dates.find((item) => item.kind === "packing");
  const shipped = dates.find((item) => item.kind === "shipped_on_board");
  const received = dates.find((item) => item.kind === "cargo_receipt");
  if (invoice && shipped && shipped.timestamp < invoice.timestamp) {
    makeFlag(flags, "DATE_CHRONOLOGY", "amber", "On-board date precedes invoice date", "The shipped-on-board date is earlier than the invoice date. This can happen with late paperwork, but the chronology should be checked against the booking and original records.", [invoice.source, shipped.source], CUSTOMS_RISK);
  }
  if (packing && shipped && shipped.timestamp < packing.timestamp) {
    makeFlag(flags, "DATE_CHRONOLOGY", "amber", "On-board date precedes packing-list date", "The shipped-on-board date is earlier than the packing-list date. Confirm the dates and whether a revised packing list was issued.", [packing.source, shipped.source], CUSTOMS_RISK);
  }
  if (packing && received && received.timestamp < packing.timestamp) {
    makeFlag(flags, "DATE_CHRONOLOGY", "amber", "Cargo receipt date precedes packing-list date", "The recorded cargo-receipt date is earlier than the packing-list date. Confirm the document versions and timestamps.", [packing.source, received.source], CUSTOMS_RISK);
  }

  // 20–21: Dangerous-goods keywords prompt a supporting-document check.
  const dgLines = records.filter((source) => DG_PATTERN.test(source.line.text));
  if (dgLines.length) {
    makeFlag(flags, "DG_KEYWORD", "amber", "Cargo description contains dangerous-goods indicators", "The description contains a hazardous-goods term. A keyword match is not a classification; have a trained dangerous-goods reviewer confirm the applicable declaration and handling requirements.", dgLines, CUSTOMS_RISK);
    const hasReference = records.some((source) => DANGEROUS_GOODS_REFERENCE_PATTERN.test(source.line.text));
    if (!hasReference) {
      makeFlag(flags, "DG_SUPPORTING_DOC", "amber", "No MSDS/SDS or IMO DGD reference was found", "The text contains dangerous-goods indicators but no supporting safety-document reference was detected in the packet. A human reviewer must confirm the correct documents.", dgLines, CUSTOMS_RISK);
    }
  }

  // 22–24: HS structure, cross-document HS values and invoice references.
  const hs = records.flatMap((source) => matches(source, HS_PATTERN).map((match) => ({ value: match[0], source })));
  for (const item of hs) {
    if (!normalizeHSCode(item.value).structurallyValid) {
      makeFlag(flags, "HS_FORMAT", "amber", "HS code format needs review", item.value + " does not match a supported six-to-twelve digit HS structure.", [item.source], CUSTOMS_RISK);
    }
  }
  const hsMismatch = compareValues(hs, (value) => normalizeHSCode(value).hs6 ?? value.replace(/\D/g, ""));
  if (hsMismatch.length) {
    makeFlag(flags, "HS_CROSS_DOCUMENT", "amber", "HS code bases differ across documents", "The detected HS code bases differ. Confirm the product classification against the applicable national tariff schedule and certificate of origin.", hsMismatch, CUSTOMS_RISK);
  }

  const invoiceReferences = extractFieldValues(records, /\b(?:INVOICE\s*(?:NO|NUMBER|REF)|INV\s*NO)\s*[:#=-]?\s*([A-Z0-9][A-Z0-9/-]{2,})/i);
  const referenceMismatch = compareValues(invoiceReferences, (value) => value.replace(/[^A-Z0-9]/g, ""));
  if (referenceMismatch.length) {
    makeFlag(flags, "INVOICE_REFERENCE", "amber", "Invoice references differ across the packet", "The detected invoice references do not match exactly after punctuation normalization. Confirm that the certificate/consignment note belongs to this invoice and shipment.", referenceMismatch, CUSTOMS_RISK);
  }

  // 25: Compare only clearly labelled quote and billed lines in the same currency.
  const carrierCharges = extractCarrierCharges(records);
  const carrierGroups = new Map<string, CarrierChargeValue[]>();
  const missingCarrierReferenceLines: SourceRecord[] = [];
  for (const item of carrierCharges) {
    if (!item.reference) {
      missingCarrierReferenceLines.push(item.source);
      continue;
    }
    const key = item.reference + "|" + item.charge + "|" + item.currency;
    const group = carrierGroups.get(key) ?? [];
    group.push(item);
    carrierGroups.set(key, group);
  }
  const carrierOverages: Array<{ quote: CarrierChargeValue; billed: CarrierChargeValue; difference: number }> = [];
  const ambiguousCarrierLines: SourceRecord[] = [];
  const unmatchedCarrierLines: SourceRecord[] = [];
  for (const group of carrierGroups.values()) {
    const quotes = group.filter((item) => item.side === "quote");
    const billed = group.filter((item) => item.side === "billed");
    if (!quotes.length || !billed.length) {
      unmatchedCarrierLines.push(...group.map((item) => item.source));
      continue;
    }
    if (quotes.length !== 1 || billed.length !== 1) {
      ambiguousCarrierLines.push(...group.map((item) => item.source));
      continue;
    }
    const difference = billed[0].amount - quotes[0].amount;
    if (difference > 0.01) carrierOverages.push({ quote: quotes[0], billed: billed[0], difference });
  }
  if (missingCarrierReferenceLines.length) {
    makeFlag(
      flags,
      "CARRIER_CHARGE_VARIANCE",
      "amber",
      "Carrier booking reference is missing",
      "A quote or billed charge has no clear booking reference. Kyrqen did not compare it with another shipment.",
      missingCarrierReferenceLines,
      CARRIER_RISK
    );
  }
  if (unmatchedCarrierLines.length) {
    makeFlag(
      flags,
      "CARRIER_CHARGE_VARIANCE",
      "amber",
      "Carrier charge has no matching quote or invoice line",
      "No opposite-side charge with the same booking reference, charge name and currency was found. Check the packet before comparing amounts.",
      unmatchedCarrierLines,
      CARRIER_RISK
    );
  }
  if (ambiguousCarrierLines.length) {
    makeFlag(
      flags,
      "CARRIER_CHARGE_VARIANCE",
      "amber",
      "Carrier charge lines need a manual match",
      "More than one quote or billed line uses the same charge name and currency. Kyrqen did not guess which amounts belong together.",
      ambiguousCarrierLines,
      CARRIER_RISK
    );
  }
  if (carrierOverages.length) {
    const currencies = new Set(carrierOverages.map((item) => item.quote.currency));
    const overageText = carrierOverages.map((item) =>
      item.quote.charge + ": quoted " + item.quote.currency + " " + item.quote.amount.toFixed(2)
      + ", billed " + item.billed.amount.toFixed(2)
      + ", difference " + item.difference.toFixed(2)
    ).join("; ");
    const totalText = currencies.size === 1
      ? " Total potential overage: " + carrierOverages.reduce((total, item) => total + item.difference, 0).toFixed(2) + " " + carrierOverages[0].quote.currency + "."
      : " Differences are shown separately by currency; no mixed-currency total was calculated.";
    makeFlag(
      flags,
      "CARRIER_CHARGE_VARIANCE",
      "red",
      "Carrier invoice is above the recorded quote",
      overageText + "." + totalText + " Confirm the quote validity, billing units, taxes and accessorial terms before disputing.",
      carrierOverages.flatMap((item) => [item.quote.source, item.billed.source]),
      CARRIER_RISK
    );
  }

  return {
    engine: "kyrqen-local-rules",
    version: "1.1.0",
    activeRuleCount: KYRQEN_RULE_CATALOG.length,
    documentCount: documents.length,
    flags,
    status: flags.length ? "review_required" : "clear",
    limitations: [
      "All analysis in this API is deterministic and runs only on text already supplied by the caller. This function does not access a network, upload a file or save a document.",
      "UN/LOCODE checks validate syntax and country prefix only; a current UNECE reference dataset is not bundled.",
      "Incoterm and freight-payment pairings are review prompts, not legal interpretations of a sales contract.",
      "Dangerous-goods keywords are screening indicators, not a dangerous-goods classification.",
      "A check-digit pass does not prove container or shipment identity.",
      "All findings require source-document review by an authorized operator before any operational decision."
    ]
  };
}
