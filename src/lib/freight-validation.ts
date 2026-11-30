export type Iso6346Validation = {
  valid: boolean;
  expectedCheckDigit: number | null;
  formatted: string;
  error?: string;
};

export type ExtractedDoc = {
  id?: string;
  documentType?: "bill_of_lading" | "commercial_invoice" | "packing_list" | "consignment_note" | "other" | string;
  document_type?: string;
  grossWeight?: number | string | null;
  gross_weight?: number | string | null;
  grossWeightUnit?: string | null;
  weight_unit?: string | null;
  netWeight?: number | string | null;
  net_weight?: number | string | null;
  netWeightUnit?: string | null;
  net_weight_unit?: string | null;
  packageCount?: number | string | null;
  package_count?: number | string | null;
  totalPackages?: number | string | null;
  total_packages?: number | string | null;
  containerNumbers?: string[] | null;
  container_numbers?: string[] | null;
  incoterm?: string | null;
  incoterms?: string | null;
  freightTerms?: string | null;
  freight_payment_terms?: string | null;
};

export type DiscrepancySeverity = "critical" | "warning";

export type DiscrepancySignal = {
  code:
    | "GROSS_WEIGHT_VARIANCE"
    | "NET_WEIGHT_EXCEEDS_GROSS"
    | "PACKAGE_COUNT_MISMATCH"
    | "CONTAINER_LIST_MISMATCH"
    | "INCOTERM_FREIGHT_CONFLICT";
  severity: DiscrepancySeverity;
  field: string;
  title: string;
  message: string;
  observed: Record<string, string | number | string[] | null>;
};

const LETTER_VALUES: Readonly<Record<string, number>> = Object.freeze({
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18,
  I: 19, J: 20, K: 21, L: 23, M: 24, N: 25, O: 26, P: 27,
  Q: 28, R: 29, S: 30, T: 31, U: 32, V: 34, W: 35, X: 36,
  Y: 37, Z: 38
});

const CONTAINER_PATTERN = /^[A-Z]{3}[UJZ][0-9]{7}$/;
const PREFIX_PATTERN = /^[A-Z]{3}[UJZ][0-9]{6}$/;

function normalizeContainerNumber(value: string): string {
  return value.toUpperCase().replace(/[\s-]+/g, "");
}

function calculateCheckDigit(prefix: string): number {
  let weightedSum = 0;
  for (let index = 0; index < 10; index += 1) {
    const character = prefix[index];
    const value = /^[0-9]$/.test(character)
      ? Number(character)
      : LETTER_VALUES[character];
    weightedSum += value * (2 ** index);
  }
  const remainder = weightedSum % 11;
  return remainder === 10 ? 0 : remainder;
}

/**
 * Validates the ISO 6346 identifier structure and check digit.
 * A valid check digit does not prove that the container exists or is registered.
 */
export function validateIso6346Container(containerNumber: string): Iso6346Validation {
  const formatted = normalizeContainerNumber(containerNumber);

  if (!CONTAINER_PATTERN.test(formatted)) {
    return {
      valid: false,
      expectedCheckDigit: null,
      formatted,
      error: "Expected 4 letters followed by 7 digits; equipment category must be U, J or Z."
    };
  }

  const prefix = formatted.slice(0, 10);
  const expectedCheckDigit = calculateCheckDigit(prefix);
  const suppliedCheckDigit = Number(formatted[10]);
  const valid = expectedCheckDigit === suppliedCheckDigit;

  return {
    valid,
    expectedCheckDigit,
    formatted,
    ...(valid ? {} : {
      error: "ISO 6346 check digit mismatch. Expected final digit " + expectedCheckDigit + "."
    })
  };
}

function firstPresent(...values: unknown[]): unknown {
  return values.find((value) => value !== undefined && value !== null && value !== "");
}

function numeric(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/,/g, "").trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizedText(value: unknown): string {
  return typeof value === "string"
    ? value.trim().toUpperCase().replace(/\s+/g, " ")
    : "";
}

function normalizedContainers(doc: ExtractedDoc): string[] {
  const raw = firstPresent(doc.containerNumbers, doc.container_numbers);
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw
    .filter((value): value is string => typeof value === "string")
    .map(normalizeContainerNumber)
    .filter(Boolean))].sort();
}

function toKilograms(value: unknown, unit: unknown): number | null {
  const amount = numeric(value);
  if (amount === null) return null;
  const normalizedUnit = normalizedText(unit).replace(/[.\s]/g, "");
  const multiplier: Record<string, number> = {
    KG: 1, KGS: 1, KILOGRAM: 1, KILOGRAMS: 1,
    LB: 0.45359237, LBS: 0.45359237, POUND: 0.45359237, POUNDS: 0.45359237,
    MT: 1000, TONNE: 1000, TONNES: 1000,
    TON: 907.18474, TONS: 907.18474
  };
  if (!normalizedUnit) return amount;
  return multiplier[normalizedUnit] === undefined ? null : amount * multiplier[normalizedUnit];
}

function grossKg(doc: ExtractedDoc): number | null {
  return toKilograms(firstPresent(doc.grossWeight, doc.gross_weight), firstPresent(doc.grossWeightUnit, doc.weight_unit));
}

function netKg(doc: ExtractedDoc): number | null {
  return toKilograms(firstPresent(doc.netWeight, doc.net_weight), firstPresent(doc.netWeightUnit, doc.net_weight_unit, doc.grossWeightUnit, doc.weight_unit));
}

function packageCount(doc: ExtractedDoc): number | null {
  return numeric(firstPresent(doc.packageCount, doc.package_count, doc.totalPackages, doc.total_packages));
}

function documentType(doc: ExtractedDoc | undefined): string {
  if (!doc) return "";
  return normalizedText(firstPresent(doc.documentType, doc.document_type)).toLowerCase();
}

function addNetWeightFinding(doc: ExtractedDoc, label: string, signals: DiscrepancySignal[]): void {
  const gross = grossKg(doc);
  const net = netKg(doc);
  if (gross === null || net === null || net <= gross) return;
  signals.push({
    code: "NET_WEIGHT_EXCEEDS_GROSS",
    severity: "critical",
    field: "net_weight",
    title: "Net weight exceeds gross weight",
    message: label + " net weight is greater than gross weight after conversion to kilograms.",
    observed: {
      gross_weight_kg: Number(gross.toFixed(3)),
      net_weight_kg: Number(net.toFixed(3))
    }
  });
}

function packageMismatch(
  left: ExtractedDoc,
  right: ExtractedDoc,
  leftLabel: string,
  rightLabel: string,
  signals: DiscrepancySignal[]
): void {
  const leftCount = packageCount(left);
  const rightCount = packageCount(right);
  if (leftCount === null || rightCount === null || leftCount === rightCount) return;
  signals.push({
    code: "PACKAGE_COUNT_MISMATCH",
    severity: "warning",
    field: "package_count",
    title: "Package-count mismatch",
    message: leftLabel + " records " + leftCount + " packages while " + rightLabel + " records " + rightCount + ".",
    observed: { [leftLabel]: leftCount, [rightLabel]: rightCount }
  });
}

/**
 * Deterministically compares a Bill of Lading with any supplied invoice and
 * packing list. Missing values are ignored rather than guessed.
 */
export function compareShipmentPacket(
  bl: ExtractedDoc,
  ci?: ExtractedDoc,
  pl?: ExtractedDoc
): DiscrepancySignal[] {
  const signals: DiscrepancySignal[] = [];
  const blGross = grossKg(bl);

  if (pl) {
    const plGross = grossKg(pl);
    if (blGross !== null && plGross !== null) {
      const absoluteDifference = Math.abs(blGross - plGross);
      const denominator = Math.max(Math.abs(blGross), Math.abs(plGross));
      const variancePercent = denominator === 0 ? 0 : (absoluteDifference / denominator) * 100;

      if (absoluteDifference > 5 || variancePercent > 0.5) {
        signals.push({
          code: "GROSS_WEIGHT_VARIANCE",
          severity: "warning",
          field: "gross_weight",
          title: "Gross-weight variance",
          message: "Packing List and Bill of Lading differ by " + absoluteDifference.toFixed(2) + " KG (" + variancePercent.toFixed(2) + "%).",
          observed: {
            bill_of_lading_kg: Number(blGross.toFixed(3)),
            packing_list_kg: Number(plGross.toFixed(3)),
            variance_kg: Number(absoluteDifference.toFixed(3)),
            variance_percent: Number(variancePercent.toFixed(3))
          }
        });
      }
    }

    addNetWeightFinding(pl, "Packing List", signals);
    packageMismatch(bl, pl, "Bill of Lading", "Packing List", signals);

    const blContainers = normalizedContainers(bl);
    const plContainers = normalizedContainers(pl);
    if (blContainers.length && plContainers.length
      && (blContainers.length !== plContainers.length || blContainers.some((value, index) => value !== plContainers[index]))) {
      signals.push({
        code: "CONTAINER_LIST_MISMATCH",
        severity: "warning",
        field: "container_numbers",
        title: "Container-list mismatch",
        message: "The Bill of Lading and Packing List contain different container identifier lists.",
        observed: { bill_of_lading: blContainers, packing_list: plContainers }
      });
    }
  }

  addNetWeightFinding(bl, "Bill of Lading", signals);

  if (ci) {
    packageMismatch(bl, ci, "Bill of Lading", "Commercial Invoice", signals);
  }

  const incoterm = normalizedText(firstPresent(ci?.incoterm, ci?.incoterms, bl.incoterm, bl.incoterms))
    .match(/\b(CIF|CFR)\b/)?.[1];
  const freightTerms = normalizedText(firstPresent(bl.freightTerms, bl.freight_payment_terms));
  if (incoterm && /^(?:FREIGHT\s+)?COLLECT$/.test(freightTerms)) {
    signals.push({
      code: "INCOTERM_FREIGHT_CONFLICT",
      severity: "warning",
      field: "freight_payment_terms",
      title: "Incoterm and freight-payment conflict",
      message: incoterm + " normally indicates freight arranged and paid to the named destination, while the Bill of Lading says freight collect. Verify the contractual arrangements.",
      observed: { incoterm, freight_payment_terms: freightTerms }
    });
  }

  return signals;
}
