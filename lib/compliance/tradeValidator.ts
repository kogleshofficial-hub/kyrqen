import { validateISO6346ContainerNumber } from "./iso6346.ts";
import {
  IncotermCodeSchema,
  TradeValidationInputSchema,
  type ContainerType,
  type IncotermCode,
  type TradeTransportMode,
  type TradeValidationInput,
  type WeightUnit
} from "./tradeSchemas.ts";

export type TradeFindingSeverity = "CRITICAL" | "WARNING" | "INFO";

export type TradeValidationFinding = {
  code: string;
  field: string;
  severity: TradeFindingSeverity;
  message: string;
  observed: unknown;
  source: "schema" | "deterministic_rule";
};

export type TradeValidationResult = {
  status: "PASS" | "REVIEW_REQUIRED" | "INVALID_INPUT";
  valid: boolean;
  normalized: TradeValidationInput | null;
  findings: TradeValidationFinding[];
  metadata: {
    engine: "kyrqen-deterministic-trade-validator";
    engineVersion: "1.0.0";
    validationScope: string[];
    limitations: string[];
  };
};

export type TradeValidationOptions = {
  /**
   * An optional current UN/LOCODE data set. When supplied, syntactically valid
   * codes are also checked for membership. Without it, the engine checks only
   * the five-letter structure and ISO alpha-2 country prefix.
   */
  knownLocodes?: ReadonlySet<string>;
  highVolumeUtilizationThreshold?: number;
};

export const CONTAINER_CAPACITY_CBM: Readonly<Record<ContainerType, number>> = Object.freeze({
  "20GP": 33.2,
  "40GP": 67.7,
  "40HC": 76.3
});

export const CONTAINER_CAPACITY_SOURCE_NOTE =
  "Nominal reference cubic capacities only. Actual internal dimensions vary by manufacturer, age and equipment owner; door dimensions, cargo geometry, dunnage, load distribution and payload limits are not calculated.";

const MARITIME_ONLY_INCOTERMS = new Set<IncotermCode>(["FAS", "FOB", "CFR", "CIF"]);
const VALID_MARITIME_MODES = new Set<TradeTransportMode>(["sea", "inland_waterway"]);
const INCOTERMS_2020_CODES = new Set<IncotermCode>([
  "EXW", "FCA", "FAS", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"
]);

// ISO 3166-1 alpha-2 country codes. This validates the country segment only;
// it does not prove that a complete UN/LOCODE exists in UNECE's location list.
const ISO_3166_ALPHA2 = new Set(
  `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`.split(/\s+/)
);

const WEIGHT_TO_KG: Readonly<Record<WeightUnit, number>> = Object.freeze({
  kg: 1,
  lb: 0.45359237,
  mt: 1_000,
  ton: 907.18474
});

const addFinding = (
  findings: TradeValidationFinding[],
  code: string,
  field: string,
  severity: TradeFindingSeverity,
  message: string,
  observed: unknown,
  source: TradeValidationFinding["source"] = "deterministic_rule"
): void => {
  findings.push({ code, field, severity, message, observed, source });
};

function normalizeWeightToKg(value: number, unit: WeightUnit): number {
  return value * WEIGHT_TO_KG[unit];
}

function normalizeContainerNumber(value: string): string {
  return value.replace(/[\s-]/g, "").toUpperCase();
}

export type IataAirWaybillValidation = {
  normalized: string;
  formatValid: boolean;
  valid: boolean;
  airlinePrefix: string | null;
  serialNumber: string | null;
  suppliedCheckDigit: number | null;
  expectedCheckDigit: number | null;
  suggestedCorrection: string | null;
  error?: string;
};

/**
 * Validates an airline-issued Master Air Waybill (MAWB) number.
 * Its 11 digits are: a 3-digit airline prefix, a 7-digit serial, and a
 * Modulus-7 check digit calculated from the serial only. This does not verify
 * that the airline prefix is currently allocated or that the shipment exists.
 * House AWB references must remain in their separate, forwarder-defined field.
 */
export function validateIataAirWaybillNumber(value: string): IataAirWaybillValidation {
  const normalized = value.trim().replace(/[\s-]/g, "");

  if (!/^\d{11}$/.test(normalized)) {
    return {
      normalized,
      formatValid: false,
      valid: false,
      airlinePrefix: /^\d{3}/.test(normalized) ? normalized.slice(0, 3) : null,
      serialNumber: null,
      suppliedCheckDigit: null,
      expectedCheckDigit: null,
      suggestedCorrection: null,
      error: "A Master AWB must contain 11 digits: a 3-digit airline prefix, 7-digit serial number and 1 check digit."
    };
  }

  const airlinePrefix = normalized.slice(0, 3);
  const serialNumber = normalized.slice(3, 10);
  const suppliedCheckDigit = Number(normalized[10]);
  const expectedCheckDigit = Number(serialNumber) % 7;
  const valid = suppliedCheckDigit === expectedCheckDigit;

  return {
    normalized,
    formatValid: true,
    valid,
    airlinePrefix,
    serialNumber,
    suppliedCheckDigit,
    expectedCheckDigit,
    suggestedCorrection: valid ? null : normalized.slice(0, 10) + String(expectedCheckDigit),
    ...(valid ? {} : {
      error: `The Master AWB check digit is ${suppliedCheckDigit}; the Modulus-7 calculation expects ${expectedCheckDigit}. Verify the printed source before changing it.`
    })
  };
}

export type UNLocodeValidation = {
  normalized: string;
  structureValid: boolean;
  countryCodeValid: boolean;
  existsInReferenceDataset: boolean | null;
};

/**
 * Validate UN/LOCODE syntax and its ISO alpha-2 country prefix.
 * Membership is checked only when the caller provides a current UNECE data set.
 */
export function validateUNLocode(
  value: string,
  knownLocodes?: ReadonlySet<string>
): UNLocodeValidation {
  const normalized = value.replace(/\s+/g, "").toUpperCase();
  const structureValid = /^[A-Z]{2}[A-Z2-9]{3}$/.test(normalized);
  const countryCodeValid = structureValid
    && (ISO_3166_ALPHA2.has(normalized.slice(0, 2)) || normalized.slice(0, 2) === "XZ");
  const existsInReferenceDataset = knownLocodes
    ? structureValid && countryCodeValid && knownLocodes.has(normalized)
    : null;

  return {
    normalized,
    structureValid,
    countryCodeValid,
    existsInReferenceDataset
  };
}

export type HSCodeNormalization = {
  normalized: string;
  hs6: string | null;
  structurallyValid: boolean;
  chapter: string | null;
};

/**
 * Normalize common human-readable HS formats and validate a six-digit HS base
 * plus optional two-digit national extensions (8/10/12-digit forms).
 */
export function normalizeHSCode(value: string): HSCodeNormalization {
  const normalized = value.replace(/[.\s-]/g, "").toUpperCase();
  const structurallyValid = /^\d{6}(?:\d{2}){0,3}$/.test(normalized);
  const chapter = /^\d{2}/.test(normalized) ? normalized.slice(0, 2) : null;
  const chapterInInternationalRange = chapter !== null
    && Number(chapter) >= 1
    && Number(chapter) <= 97;

  return {
    normalized,
    hs6: structurallyValid && chapterInInternationalRange ? normalized.slice(0, 6) : null,
    structurallyValid: structurallyValid && chapterInInternationalRange,
    chapter
  };
}

function validateContainerNumbers(
  input: TradeValidationInput,
  findings: TradeValidationFinding[]
): void {
  const normalizedNumbers = input.containerNumbers.map(normalizeContainerNumber);
  const seen = new Set<string>();

  for (const [index, containerNumber] of normalizedNumbers.entries()) {
    if (seen.has(containerNumber)) {
      addFinding(
        findings,
        "DUPLICATE_CONTAINER_NUMBER",
        `containerNumbers.${index}`,
        "WARNING",
        "The same container identifier appears more than once in this shipment input.",
        containerNumber
      );
      continue;
    }
    seen.add(containerNumber);

    const result = validateISO6346ContainerNumber(containerNumber);
    if (!result.formatValid) {
      addFinding(
        findings,
        "CONTAINER_NUMBER_FORMAT_INVALID",
        `containerNumbers.${index}`,
        "CRITICAL",
        "The container identifier does not match the ISO 6346 identification format. Check the source document; the engine does not invent a replacement identifier.",
        { supplied: containerNumber, error: result.error }
      );
    } else if (!result.valid) {
      addFinding(
        findings,
        "CONTAINER_CHECK_DIGIT_INVALID",
        `containerNumbers.${index}`,
        "CRITICAL",
        "The ISO 6346 check digit does not match the calculated value. Verify the original container marking before approval.",
        {
          supplied: containerNumber,
          suppliedCheckDigit: result.suppliedCheckDigit,
          calculatedCheckDigit: result.calculatedCheckDigit
        }
      );
    }
  }

  const plannedContainerCount = input.containerPlan.reduce((sum, line) => sum + line.quantity, 0);
  if (normalizedNumbers.length > 0 && plannedContainerCount > 0 && normalizedNumbers.length !== plannedContainerCount) {
    addFinding(
      findings,
      "CONTAINER_PLAN_COUNT_MISMATCH",
      "containerPlan",
      "WARNING",
      "The number of container identifiers does not match the total quantity in the container plan.",
      { identifiedContainers: normalizedNumbers.length, plannedContainers: plannedContainerCount }
    );
  }
}

function validateWeights(input: TradeValidationInput, findings: TradeValidationFinding[]): void {
  if (!input.grossWeight || !input.netWeight) return;

  const grossKg = normalizeWeightToKg(input.grossWeight.value, input.grossWeight.unit);
  const netKg = normalizeWeightToKg(input.netWeight.value, input.netWeight.unit);

  if (netKg - grossKg > Math.max(0.000001, grossKg * 1e-9)) {
    addFinding(
      findings,
      "NET_WEIGHT_EXCEEDS_GROSS_WEIGHT",
      "netWeight",
      "CRITICAL",
      "Net cargo weight exceeds gross cargo weight after conversion to kilograms. Verify both source values, units and decimal separators.",
      {
        grossWeight: input.grossWeight,
        netWeight: input.netWeight,
        grossWeightKg: Number(grossKg.toFixed(6)),
        netWeightKg: Number(netKg.toFixed(6))
      }
    );
  }

  if (input.grossWeight.unit !== input.netWeight.unit) {
    addFinding(
      findings,
      "WEIGHT_UNITS_NORMALIZED_FOR_COMPARISON",
      "grossWeight.unit",
      "INFO",
      "Gross and net weights use different units; the comparison was normalized to kilograms without modifying the submitted values.",
      { grossUnit: input.grossWeight.unit, netUnit: input.netWeight.unit }
    );
  }
}

function validateContainerCapacity(
  input: TradeValidationInput,
  findings: TradeValidationFinding[],
  threshold: number
): void {
  if (input.volumeCbm === undefined || input.containerPlan.length === 0) return;

  const totalCapacity = input.containerPlan.reduce(
    (sum, line) => sum + CONTAINER_CAPACITY_CBM[line.type] * line.quantity,
    0
  );

  if (input.volumeCbm > totalCapacity + 1e-9) {
    addFinding(
      findings,
      "CARGO_VOLUME_EXCEEDS_NOMINAL_CONTAINER_CAPACITY",
      "volumeCbm",
      "CRITICAL",
      "Declared cargo volume exceeds the combined nominal internal cubic capacity of the selected container plan. Recheck the cargo measurement and equipment selection; this is a volume comparison, not a load-plan certification.",
      {
        cargoVolumeCbm: input.volumeCbm,
        nominalCapacityCbm: Number(totalCapacity.toFixed(3)),
        containerPlan: input.containerPlan,
        reference: CONTAINER_CAPACITY_SOURCE_NOTE
      }
    );
    return;
  }

  const utilization = totalCapacity === 0 ? 0 : input.volumeCbm / totalCapacity;
  if (utilization >= threshold) {
    addFinding(
      findings,
      "CARGO_VOLUME_HIGH_NOMINAL_UTILIZATION",
      "volumeCbm",
      "WARNING",
      `Declared cargo volume uses ${(utilization * 100).toFixed(1)}% of nominal container cubic capacity. Actual usable volume may be lower because of cargo geometry, packaging, dunnage and loading restrictions.`,
      {
        cargoVolumeCbm: input.volumeCbm,
        nominalCapacityCbm: Number(totalCapacity.toFixed(3)),
        utilizationPercent: Number((utilization * 100).toFixed(2)),
        reference: CONTAINER_CAPACITY_SOURCE_NOTE
      }
    );
  }
}

function validateUnlocodes(
  input: TradeValidationInput,
  findings: TradeValidationFinding[],
  knownLocodes?: ReadonlySet<string>
): void {
  const entries: Array<["originUnlocode" | "destinationUnlocode", string | undefined]> = [
    ["originUnlocode", input.originUnlocode],
    ["destinationUnlocode", input.destinationUnlocode]
  ];

  for (const [field, rawValue] of entries) {
    if (!rawValue) continue;
    const result = validateUNLocode(rawValue, knownLocodes);

    if (!result.structureValid || !result.countryCodeValid) {
      addFinding(
        findings,
        "UNLOCODE_FORMAT_INVALID",
        field,
        "CRITICAL",
        "The location code must contain five letters: an ISO 3166-1 alpha-2 country prefix followed by a three-letter location code.",
        result
      );
    } else if (result.existsInReferenceDataset === false) {
      addFinding(
        findings,
        "UNLOCODE_NOT_FOUND_IN_REFERENCE_DATASET",
        field,
        "CRITICAL",
        "The syntactically valid UN/LOCODE was not found in the supplied reference data set. Confirm that the data set is current and check the source document.",
        result
      );
    } else if (result.existsInReferenceDataset === null) {
      addFinding(
        findings,
        "UNLOCODE_MEMBERSHIP_NOT_VERIFIED",
        field,
        "INFO",
        "The code passed structural checks, but no UNECE location-code data set was supplied. Location existence and transport functions have not been verified.",
        result
      );
    }
  }
}

function validateIncoterms(input: TradeValidationInput, findings: TradeValidationFinding[]): void {
  const declaration = input.incoterms;
  if (!declaration) return;

  const codeParse = IncotermCodeSchema.safeParse(declaration.code.toUpperCase());
  if (!codeParse.success || !INCOTERMS_2020_CODES.has(declaration.code.toUpperCase() as IncotermCode)) {
    addFinding(
      findings,
      "INCOTERM_CODE_UNRECOGNIZED",
      "incoterms.code",
      "CRITICAL",
      "The supplied code is not one of the eleven Incoterms 2020 rules.",
      declaration.code
    );
    return;
  }

  const code = declaration.code.toUpperCase() as IncotermCode;
  if (!declaration.version) {
    addFinding(
      findings,
      "INCOTERM_VERSION_NOT_DECLARED",
      "incoterms.version",
      "WARNING",
      "The Incoterms edition was not stated. Confirm that the contractual term is Incoterms 2020 before relying on these rule checks.",
      { code }
    );
  } else if (declaration.version !== "2020") {
    addFinding(
      findings,
      "INCOTERM_VERSION_NOT_2020",
      "incoterms.version",
      "CRITICAL",
      "This validator implements Incoterms 2020 only. A different edition cannot be safely interpreted using the 2020 rule checks.",
      declaration.version
    );
  }

  if (!declaration.namedPlace) {
    addFinding(
      findings,
      "INCOTERM_NAMED_PLACE_MISSING",
      "incoterms.namedPlace",
      "CRITICAL",
      "The named place or port required to identify the agreed Incoterm delivery point is missing.",
      { code }
    );
  } else if (MARITIME_ONLY_INCOTERMS.has(code) && declaration.namedPlaceKind && declaration.namedPlaceKind !== "port") {
    addFinding(
      findings,
      "INCOTERM_MARITIME_PORT_REQUIRED",
      "incoterms.namedPlaceKind",
      "CRITICAL",
      "FAS, FOB, CFR and CIF are sea and inland-waterway rules and require a named port in the declaration.",
      { code, namedPlace: declaration.namedPlace, namedPlaceKind: declaration.namedPlaceKind }
    );
  } else if (MARITIME_ONLY_INCOTERMS.has(code) && !declaration.namedPlaceKind) {
    addFinding(
      findings,
      "INCOTERM_NAMED_PLACE_TYPE_NOT_CONFIRMED",
      "incoterms.namedPlaceKind",
      "WARNING",
      "A maritime Incoterm was supplied with a named place, but its type was not identified as a port. Confirm the precise named port in the contract.",
      { code, namedPlace: declaration.namedPlace }
    );
  }

  const mode = input.transportMode;
  if (MARITIME_ONLY_INCOTERMS.has(code)) {
    if (mode && !VALID_MARITIME_MODES.has(mode)) {
      addFinding(
        findings,
        "INCOTERM_MODE_INCOMPATIBLE",
        "transportMode",
        "CRITICAL",
        `${code} is a sea and inland-waterway Incoterm rule and is not appropriate for the declared ${mode} transport mode. Confirm the contractual term and actual transport arrangement.`,
        { code, transportMode: mode }
      );
    } else if (!mode) {
      addFinding(
        findings,
        "INCOTERM_MODE_NOT_PROVIDED",
        "transportMode",
        "WARNING",
        `${code} is a sea and inland-waterway rule, but the transport mode was not supplied for compatibility checking.`,
        { code }
      );
    }
  }

  if (code === "CIF" || code === "CIP") {
    addFinding(
      findings,
      "INCOTERM_INSURANCE_REVIEW_REQUIRED",
      "incoterms.code",
      "INFO",
      `${code} includes seller-arranged insurance obligations under Incoterms 2020. The engine does not verify an insurance policy, coverage amount, exclusions or insurer confirmation.`,
      { code }
    );
  }
}

function validateHSCodes(input: TradeValidationInput, findings: TradeValidationFinding[]): void {
  for (const [index, rawCode] of input.hsCodes.entries()) {
    const normalized = normalizeHSCode(rawCode);
    if (!normalized.structurallyValid || normalized.hs6 === null) {
      addFinding(
        findings,
        "HS_CODE_FORMAT_INVALID",
        `hsCodes.${index}`,
        "CRITICAL",
        "HS codes must contain a six-digit international HS base, optionally followed by two-digit national extensions (8, 10 or 12 digits). The international HS chapter range is 01 through 97.",
        { supplied: rawCode, normalized: normalized.normalized, chapter: normalized.chapter }
      );
      continue;
    }

    if (normalized.normalized.length > 6) {
      addFinding(
        findings,
        "HS_CODE_NATIONAL_EXTENSION_PRESENT",
        `hsCodes.${index}`,
        "INFO",
        "The code contains a national tariff extension beyond the internationally harmonized six-digit HS level. Kyrqen checks its six-digit structure but does not validate the destination country's tariff nomenclature.",
        { supplied: rawCode, normalized: normalized.normalized, hs6: normalized.hs6 }
      );
    }
  }

  const declarationsByItem = new Map<string, Array<{
    sourceDocument: string;
    code: string;
    hs6: string;
  }>>();

  for (const [index, declaration] of input.hsCodeComparisons.entries()) {
    const normalized = normalizeHSCode(declaration.code);
    if (!normalized.structurallyValid || !normalized.hs6) {
      addFinding(
        findings,
        "HS_CODE_COMPARISON_FORMAT_INVALID",
        `hsCodeComparisons.${index}.code`,
        "CRITICAL",
        "An HS declaration comparison contains a malformed or out-of-range HS code.",
        { ...declaration, normalized: normalized.normalized }
      );
      continue;
    }

    const group = declarationsByItem.get(declaration.itemReference) ?? [];
    group.push({
      sourceDocument: declaration.sourceDocument,
      code: normalized.normalized,
      hs6: normalized.hs6
    });
    declarationsByItem.set(declaration.itemReference, group);
  }

  for (const [itemReference, declarations] of declarationsByItem) {
    const uniqueBases = [...new Set(declarations.map((entry) => entry.hs6))];
    if (declarations.length > 1 && uniqueBases.length > 1) {
      addFinding(
        findings,
        "HS_CODE_CROSS_DOCUMENT_BASE_MISMATCH",
        "hsCodeComparisons",
        "CRITICAL",
        "The same goods-item reference has different six-digit HS bases across source documents. This is a reconciliation exception, not a customs-classification decision; compare the original declarations and obtain qualified classification review where required.",
        { itemReference, declarations }
      );
    }
  }
}

/**
 * Deterministic freight-data validation. The function never changes source
 * values, creates shipment records, certifies customs compliance or confirms a
 * carrier action. It returns review signals for a human operator.
 */
export function validateTradeRecord(
  rawInput: unknown,
  options: TradeValidationOptions = {}
): TradeValidationResult {
  const metadata: TradeValidationResult["metadata"] = {
    engine: "kyrqen-deterministic-trade-validator",
    engineVersion: "1.0.0",
    validationScope: [
      "ISO 6346 container identifier format and check digit",
      "gross versus net weight comparison using kilogram normalization",
      "nominal CBM reference capacity for 20GP, 40GP and 40HC container plans",
      "UN/LOCODE five-letter structure and ISO alpha-2 country prefix",
      "Incoterms 2020 code, named delivery point and transport-mode logic",
      "HS six-digit base structure and cross-document item-reference consistency"
    ],
    limitations: [
      "A valid ISO 6346 check digit does not prove that a container exists, is registered or is assigned to this shipment.",
      "UN/LOCODE membership is not confirmed unless a current UNECE reference data set is supplied.",
      "Container cubic capacities are nominal references, not guarantees of usable volume, payload, safe loading or equipment suitability.",
      "HS checks do not classify goods, establish legal tariff treatment, validate country-specific extensions or replace official customs nomenclature.",
      "Incoterms checks do not interpret the contract, verify risk transfer facts, insurance coverage, customs obligations or legal compliance.",
      "Every critical finding requires review against original evidence by an authorized human operator."
    ]
  };

  const parsed = TradeValidationInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    const findings = parsed.error.issues.map((issue) => ({
      code: "TRADE_INPUT_SCHEMA_INVALID",
      field: issue.path.map(String).join(".") || "input",
      severity: "CRITICAL" as const,
      message: issue.message,
      observed: { code: issue.code },
      source: "schema" as const
    }));

    return {
      status: "INVALID_INPUT",
      valid: false,
      normalized: null,
      findings,
      metadata
    };
  }

  const input = parsed.data;
  const findings: TradeValidationFinding[] = [];
  const utilizationThreshold = options.highVolumeUtilizationThreshold ?? 0.9;

  if (!Number.isFinite(utilizationThreshold) || utilizationThreshold <= 0 || utilizationThreshold > 1) {
    throw new RangeError("highVolumeUtilizationThreshold must be greater than 0 and at most 1.");
  }

  validateContainerNumbers(input, findings);
  validateWeights(input, findings);
  validateContainerCapacity(input, findings, utilizationThreshold);
  validateUnlocodes(input, findings, options.knownLocodes);
  validateIncoterms(input, findings);
  validateHSCodes(input, findings);

  const hasCritical = findings.some((finding) => finding.severity === "CRITICAL");
  const hasUnverifiedLocode = findings.some(
    (finding) => finding.code === "UNLOCODE_MEMBERSHIP_NOT_VERIFIED"
  );
  const status = hasCritical || hasUnverifiedLocode ? "REVIEW_REQUIRED" : "PASS";

  return {
    status,
    // A syntactically valid but unverified UN/LOCODE is not a clean pass.
    // It requires authoritative reference-data confirmation before release.
    valid: !hasCritical && !hasUnverifiedLocode,
    normalized: {
      ...input,
      containerNumbers: input.containerNumbers.map(normalizeContainerNumber),
      originUnlocode: input.originUnlocode?.replace(/\s+/g, "").toUpperCase(),
      destinationUnlocode: input.destinationUnlocode?.replace(/\s+/g, "").toUpperCase(),
      hsCodes: input.hsCodes.map((code) => normalizeHSCode(code).normalized)
    },
    findings,
    metadata
  };
}

export type { TradeValidationInput } from "./tradeSchemas.ts";
