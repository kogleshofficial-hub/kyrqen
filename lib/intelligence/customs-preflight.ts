export type CustomsPacketInput = {
  cargoDescription?: unknown;
  countryOfOrigin?: unknown;
  incoterms?: unknown;
  freightPaymentTerms?: unknown;
  hsCodes?: unknown;
  lineItems?: unknown;
  declaredValue?: unknown;
  declaredCurrency?: unknown;
  destinationCountry?: unknown;
  shipper?: unknown;
  consignee?: unknown;
  originPort?: unknown;
  destinationPort?: unknown;
  vessel?: unknown;
  grossWeight?: unknown;
  packageCount?: unknown;
  riskRules?: TradeRiskRule[];
  /** Extracted field data from the current source document; text is screened only for precautionary indicators. */
  sourceData?: unknown;
};

export type TradeRiskRule = {
  id: string;
  subject_type: "entity" | "vessel" | "port" | "country";
  rule_kind: "sanctions" | "restricted_port" | "restricted_country" | "internal_watchlist";
  match_value: string;
  normalized_value: string;
  jurisdiction: string | null;
  source_name: string;
  source_url: string | null;
  source_version: string;
  source_updated_at: string | null;
  active?: boolean;
};

export type CustomsFinding = {
  code: string;
  severity: "critical" | "warning" | "info";
  field: string;
  message: string;
  observed: unknown;
  recommendation: string;
  source?: {
    sourceName: string;
    sourceUrl: string | null;
    sourceVersion: string;
    sourceUpdatedAt: string | null;
    jurisdiction: string | null;
    ruleId: string;
  };
};

export type CustomsPreflightResult = {
  engine: "kyrqen-customs-preflight";
  engineVersion: "2.0.0";
  score: number;
  status: "HOLD" | "REVIEW" | "READY_FOR_HUMAN_REVIEW";
  findings: CustomsFinding[];
  disclaimer: string;
};

const vagueDescriptions = new Set([
  "parts", "general cargo", "goods", "cargo", "items", "products",
  "merchandise", "general merchandise", "consolidated cargo",
  "accessories", "miscellaneous", "spare parts"
]);

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function finiteNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value.replace(/,/g, "")) : NaN;
  return Number.isFinite(n) ? n : null;
}


const dangerousGoodsTextIndicators = [
  "lithium battery",
  "lithium batteries",
  "lithium cell",
  "lithium cells",
  "aerosol",
  "paint thinner",
  "compressor oil",
  "activated carbon"
] as const;

type SearchableText = { path: string; value: string };

function collectSearchableText(
  value: unknown,
  path: string,
  output: SearchableText[],
  depth = 0
): void {
  if (output.length >= 500 || depth > 10) return;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed) output.push({ path, value: trimmed.slice(0, 20_000) });
    return;
  }

  if (Array.isArray(value)) {
    value.slice(0, 100).forEach((item, index) => {
      collectSearchableText(item, path + "[" + index + "]", output, depth + 1);
    });
    return;
  }

  if (value && typeof value === "object") {
    Object.entries(value as Record<string, unknown>).slice(0, 100).forEach(([key, nested]) => {
      collectSearchableText(nested, path ? path + "." + key : key, output, depth + 1);
    });
  }
}

function normalizeScreeningText(value: string): string {
  return " " + value.normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\\s+/g, " ") + " ";
}

function addDangerousGoodsIndicatorFindings(
  findings: CustomsFinding[],
  sourceData: unknown,
  fallback: unknown
): void {
  const searchable: SearchableText[] = [];
  collectSearchableText(sourceData ?? fallback, "source_document", searchable);
  if (!searchable.length) return;

  for (const indicator of dangerousGoodsTextIndicators) {
    const phrase = " " + indicator + " ";
    const locations = searchable
      .filter((entry) => normalizeScreeningText(entry.value).includes(phrase))
      .map((entry) => entry.path)
      .slice(0, 20);
    if (!locations.length) continue;

    add(findings, {
      code: "DG_POTENTIAL_INDICATOR_REVIEW",
      severity: "warning",
      field: "dangerous_goods_screening",
      message: "A dangerous-goods screening phrase appears in the extracted source text. This is a precautionary indicator only; it does not classify the goods or establish that the shipment is regulated.",
      observed: { indicator, sourceLocations: [...new Set(locations)] },
      recommendation: "Obtain and review the applicable current safety data sheet (SDS/MSDS). Have a qualified dangerous-goods professional verify the goods against the current rules for the intended transport mode and carrier before booking or release. Keep the decision with an authorized operator."
    });
  }
}

function add(findings: CustomsFinding[], finding: CustomsFinding): void {
  findings.push(finding);
}

export function runCustomsPreflight(input: CustomsPacketInput): CustomsPreflightResult {
  const findings: CustomsFinding[] = [];
  const description = text(input.cargoDescription);
  const origin = text(input.countryOfOrigin);
  const incoterm = text(input.incoterms).toUpperCase().match(/\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/)?.[1] ?? "";
  const freight = text(input.freightPaymentTerms).toLowerCase();
  const hsCodes = Array.isArray(input.hsCodes) ? input.hsCodes.map(text).filter(Boolean) : [];
  const riskRules = Array.isArray(input.riskRules) ? input.riskRules : [];

  if (!description) {
    add(findings, { code: "CARGO_DESCRIPTION_MISSING", severity: "critical", field: "cargo_description", message: "A specific goods description is missing.", observed: input.cargoDescription ?? null, recommendation: "Use the actual commercial product name, material, function and relevant model/type from the source documents." });
  } else if (vagueDescriptions.has(description.toLowerCase()) || description.length < 8) {
    add(findings, { code: "CARGO_DESCRIPTION_VAGUE", severity: "warning", field: "cargo_description", message: "The goods description is too broad to support a reliable customs review.", observed: description, recommendation: "Replace generic wording with a factual description grounded in the invoice, packing list and product specification. Do not add material, use or model details unless the source supports them." });
  }

  if (!origin) {
    add(findings, { code: "COUNTRY_OF_ORIGIN_MISSING", severity: "warning", field: "origin_country", message: "Country of origin was not identified in the reviewed packet.", observed: null, recommendation: "Obtain the origin declaration or certificate from the exporter and verify product-specific origin rules. Country of export is not necessarily country of origin." });
  }

  if (!text(input.destinationCountry) && !text(input.destinationPort)) {
    add(findings, { code: "DESTINATION_NOT_IDENTIFIED", severity: "warning", field: "destination", message: "No destination country or destination port was identified. Import requirements cannot be scoped reliably.", observed: null, recommendation: "Confirm the final import country and port from the transport instructions. Requirements vary by importing jurisdiction." });
  }
  if (!text(input.shipper)) {
    add(findings, { code: "SHIPPER_MISSING", severity: "warning", field: "shipper", message: "The shipper or exporter was not identified in the reviewed packet.", observed: null, recommendation: "Confirm the legal shipper/exporter from the source documents before filing." });
  }
  if (!text(input.consignee)) {
    add(findings, { code: "CONSIGNEE_MISSING", severity: "warning", field: "consignee", message: "The consignee or importer was not identified in the reviewed packet.", observed: null, recommendation: "Confirm the legal consignee/importer and registration details required by the destination customs authority." });
  }
  if (input.grossWeight === null || input.grossWeight === undefined || input.grossWeight === "") {
    add(findings, { code: "GROSS_WEIGHT_MISSING", severity: "warning", field: "gross_weight", message: "Gross weight was not identified in the reviewed packet.", observed: input.grossWeight ?? null, recommendation: "Confirm gross weight and units from the verified transport/packing source. Do not infer weight from net weight." });
  }
  if (input.packageCount === null || input.packageCount === undefined || input.packageCount === "") {
    add(findings, { code: "PACKAGE_COUNT_MISSING", severity: "warning", field: "package_count", message: "Package count was not identified in the reviewed packet.", observed: input.packageCount ?? null, recommendation: "Confirm the number and type of packages from the packing list or transport document. Exact filing requirements depend on the destination jurisdiction." });
  }
  if (input.declaredValue === null || input.declaredValue === undefined || input.declaredValue === "") {
    add(findings, { code: "DECLARED_VALUE_MISSING", severity: "warning", field: "declared_value", message: "A declared invoice/customs value was not identified in the reviewed packet.", observed: null, recommendation: "Obtain the commercial value and correct currency from the current commercial invoice. Customs valuation may require separate adjustments and valuation rules." });
  }
  if (!text(input.declaredCurrency)) {
    add(findings, { code: "DECLARED_CURRENCY_MISSING", severity: "warning", field: "declared_currency", message: "The declared value currency was not identified.", observed: null, recommendation: "Confirm the invoice currency and the destination customs conversion rules." });
  }

  if (!incoterm) {
    add(findings, { code: "INCOTERM_MISSING_OR_UNRECOGNIZED", severity: "warning", field: "incoterms", message: "A recognized Incoterms 2020 rule was not identified.", observed: input.incoterms ?? null, recommendation: "Confirm the agreed Incoterms rule and named place from the sales contract or commercial invoice." });
  }

  if (incoterm && freight) {
    const buyerNormallyArrangesMainCarriage = ["EXW", "FCA", "FAS", "FOB"].includes(incoterm);
    const sellerNormallyArrangesMainCarriage = ["CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"].includes(incoterm);
    if ((buyerNormallyArrangesMainCarriage && freight === "prepaid") || (sellerNormallyArrangesMainCarriage && freight === "collect")) {
      add(findings, { code: "INCOTERM_FREIGHT_TERM_REVIEW", severity: "warning", field: "freight_payment_terms", message: "The freight payment marking may not align with the usual carriage allocation under the stated Incoterm.", observed: { incoterm, freightPaymentTerms: freight }, recommendation: "Check the named place, contract, transport booking and bill-of-lading freight clause. This is a review signal, not proof of an error; third-party arrangements and local practices can change the payer." });
    }
  }

  if (hsCodes.length === 0) {
    add(findings, { code: "HS_CODE_MISSING", severity: "warning", field: "hs_codes", message: "No HS code was identified in the packet.", observed: [], recommendation: "Request the supplier's proposed HS code and verify classification against the importing country's tariff schedule. Kyrqen does not infer or certify tariff classification." });
  } else if (hsCodes.some(code => !/^\d{6}(?:\d{2}(?:\d{2})?)?$/.test(code.replace(/[. -]/g, "")))) {
    add(findings, { code: "HS_CODE_FORMAT_REVIEW", severity: "warning", field: "hs_codes", message: "At least one HS code has an unexpected digit format.", observed: hsCodes, recommendation: "Verify the code length and national tariff extension against the destination customs tariff." });
  }

  const items = Array.isArray(input.lineItems) ? input.lineItems.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item)) : [];
  addDangerousGoodsIndicatorFindings(findings, input.sourceData, { cargoDescription: input.cargoDescription, lineItems: input.lineItems });
  for (const [index, item] of items.entries()) {
    const qty = finiteNumber(item.quantity);
    const unitPrice = finiteNumber(item.unit_price);
    const amount = finiteNumber(item.amount);
    if (qty !== null && unitPrice !== null && amount !== null && Math.abs(qty * unitPrice - amount) > Math.max(0.02, Math.abs(amount) * 0.005)) {
      add(findings, { code: "LINE_ITEM_ARITHMETIC_MISMATCH", severity: "warning", field: "line_items", message: "A line-item extension does not match quantity multiplied by unit price within a small rounding tolerance.", observed: { line: index + 1, quantity: qty, unitPrice, amount, calculated: qty * unitPrice }, recommendation: "Compare the source invoice and check discounts, units, tax treatment and currency rounding before accepting the declared value." });
    }
  }

  const declaredValue = finiteNumber(input.declaredValue);
  if (declaredValue !== null && declaredValue < 0) {
    add(findings, { code: "DECLARED_VALUE_INVALID", severity: "critical", field: "declared_value", message: "The declared value is negative.", observed: declaredValue, recommendation: "Verify the invoice total, currency and credit-note status against the original source." });
  }

  const screeningSubjects: Array<{ subjectType: TradeRiskRule["subject_type"]; field: string; values: string[] }> = [
    { subjectType: "entity", field: "shipper", values: [text(input.shipper)] },
    { subjectType: "entity", field: "consignee", values: [text(input.consignee)] },
    { subjectType: "vessel", field: "vessel", values: [text(input.vessel)] },
    { subjectType: "port", field: "port", values: [text(input.originPort), text(input.destinationPort)] },
    { subjectType: "country", field: "country", values: [origin, text(input.destinationCountry)] }
  ];
  for (const rule of riskRules.filter((item) => item.rule_kind === "sanctions" && !item.source_updated_at)) {
    add(findings, {
      code: "TRADE_RISK_SOURCE_DATE_UNKNOWN",
      severity: "warning",
      field: "sanctions_screening",
      message: "A configured sanctions reference does not record when its source data was last updated.",
      observed: { sourceName: rule.source_name, sourceVersion: rule.source_version },
      recommendation: "Refresh the reference from its authorized publisher and record the download/update date. Without an update date, Kyrqen cannot assess whether the reference is current.",
      source: {
        sourceName: rule.source_name,
        sourceUrl: rule.source_url,
        sourceVersion: rule.source_version,
        sourceUpdatedAt: null,
        jurisdiction: rule.jurisdiction,
        ruleId: rule.id
      }
    });
  }

  const configuredSanctions = riskRules.some((rule) => rule.rule_kind === "sanctions");
  if (!configuredSanctions) {
    add(findings, {
      code: "SANCTIONS_DATA_NOT_CONFIGURED",
      severity: "info",
      field: "sanctions_screening",
      message: "No tenant-managed sanctions reference rules are configured. Kyrqen cannot report this packet as sanctions-cleared.",
      observed: null,
      recommendation: "Import only reference data your organization is licensed or otherwise authorized to use, and record its jurisdiction, source version and update date. A cleared result is not a legal opinion."
    });
  }

  for (const rule of riskRules.filter((item) => item.source_updated_at)) {
    const updatedAt = Date.parse(rule.source_updated_at as string);
    if (Number.isFinite(updatedAt) && Date.now() - updatedAt > 14 * 24 * 60 * 60 * 1000) {
      add(findings, {
        code: "TRADE_RISK_SOURCE_STALE",
        severity: "warning",
        field: "sanctions_screening",
        message: "At least one configured trade-risk source is more than 14 days old.",
        observed: { sourceName: rule.source_name, sourceUpdatedAt: rule.source_updated_at, sourceVersion: rule.source_version },
        recommendation: "Refresh the source from its authorized publisher and record the new version before relying on the screening result.",
        source: {
          sourceName: rule.source_name,
          sourceUrl: rule.source_url,
          sourceVersion: rule.source_version,
          sourceUpdatedAt: rule.source_updated_at,
          jurisdiction: rule.jurisdiction,
          ruleId: rule.id
        }
      });
    }
  }

  for (const subject of screeningSubjects) {
    const actualValues = subject.values.filter(Boolean).map((value) => value.normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .replace(/&/g, " AND ")
      .replace(/[^A-Z0-9]+/g, " ")
      .trim()
      .replace(/\s+/g, " "));
    if (!actualValues.length) continue;

    for (const rule of riskRules.filter((item) => item.active !== false && item.subject_type === subject.subjectType)) {
      const expected = String(rule.normalized_value || rule.match_value).normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/&/g, " AND ")
        .replace(/[^A-Z0-9]+/g, " ")
        .trim()
        .replace(/\s+/g, " ");
      if (!expected || !actualValues.some((value) => value === expected)) continue;

      const isSanctions = rule.rule_kind === "sanctions";
      add(findings, {
        code: isSanctions ? "SANCTIONS_POTENTIAL_MATCH"
          : rule.rule_kind === "restricted_port" ? "RESTRICTED_PORT_POTENTIAL_MATCH"
            : rule.rule_kind === "restricted_country" ? "RESTRICTED_COUNTRY_POTENTIAL_MATCH"
              : "INTERNAL_TRADE_WATCHLIST_MATCH",
        severity: isSanctions || rule.rule_kind !== "internal_watchlist" ? "critical" : "warning",
        field: subject.field,
        message: "An exact text match was found against a tenant-managed trade-risk rule. This is an unverified potential match, not a legal determination.",
        observed: { matchedValue: rule.match_value, subjectType: rule.subject_type, ruleKind: rule.rule_kind },
        recommendation: "Pause customs release and compare the complete source-list entry, jurisdiction, identifiers, dates and transaction context. Record a documented compliance decision; do not treat a name or port text match alone as proof of designation.",
        source: {
          sourceName: rule.source_name,
          sourceUrl: rule.source_url,
          sourceVersion: rule.source_version,
          sourceUpdatedAt: rule.source_updated_at,
          jurisdiction: rule.jurisdiction,
          ruleId: rule.id
        }
      });
    }
  }

  const penalty = findings.reduce((sum, finding) => sum + (finding.severity === "critical" ? 35 : finding.severity === "warning" ? 12 : 0), 0);
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const status = findings.some(f => f.severity === "critical") ? "HOLD" : findings.length ? "REVIEW" : "READY_FOR_HUMAN_REVIEW";

  return {
    engine: "kyrqen-customs-preflight",
    engineVersion: "2.0.0",
    score,
    status,
    findings,
    disclaimer: "This is a deterministic document-quality and tenant-reference screening tool, not a customs authority decision, legal sanctions determination, dangerous-goods classification, tariff ruling, valuation benchmark or guarantee of clearance. Dangerous-goods phrase indicators and risk-list matches are precautionary signals requiring qualified human investigation. No customs filing or shipment commit is performed."
  };
}

export type RevisionChange = {
  path: string;
  before: unknown;
  after: unknown;
  risk: "critical" | "warning" | "info";
  reason: string;
};

const sensitiveBankKey = /(?:iban|swift|bic|bank|beneficiar|account|routing|sort.?code|payment.?instruction)/i;

function stable(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value === null) return "null";
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (typeof value === "object") {
    return "{" + Object.keys(value as Record<string, unknown>).sort().map(key => JSON.stringify(key) + ":" + stable((value as Record<string, unknown>)[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function diffDocumentRevisions(before: unknown, after: unknown): RevisionChange[] {
  const changes: RevisionChange[] = [];
  const visit = (left: unknown, right: unknown, path: string): void => {
    if (stable(left) === stable(right)) return;
    if (left && right && typeof left === "object" && typeof right === "object" && !Array.isArray(left) && !Array.isArray(right)) {
      const keys = new Set([...Object.keys(left as object), ...Object.keys(right as object)]);
      for (const key of [...keys].sort()) {
        visit((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key], path ? path + "." + key : key);
      }
      return;
    }
    const sensitive = sensitiveBankKey.test(path);
    changes.push({
      path: path || "$",
      before: left ?? null,
      after: right ?? null,
      risk: sensitive ? "critical" : left === undefined || right === undefined ? "warning" : "info",
      reason: sensitive ? "Payment or beneficiary detail changed; independently verify using a trusted out-of-band contact." : left === undefined || right === undefined ? "Field was added or removed in the revised document." : "Field value changed between document revisions."
    });
  };
  visit(before, after, "");
  return changes;
}
