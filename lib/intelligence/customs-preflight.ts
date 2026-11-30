export type CustomsPacketInput = {
  cargoDescription?: unknown;
  countryOfOrigin?: unknown;
  incoterms?: unknown;
  freightPaymentTerms?: unknown;
  hsCodes?: unknown;
  lineItems?: unknown;
  declaredValue?: unknown;
  declaredCurrency?: unknown;
};

export type CustomsFinding = {
  code: string;
  severity: "critical" | "warning" | "info";
  field: string;
  message: string;
  observed: unknown;
  recommendation: string;
};

export type CustomsPreflightResult = {
  engine: "kyrqen-customs-preflight";
  engineVersion: "1.0.0";
  score: number;
  status: "HOLD" | "REVIEW" | "READY_FOR_HUMAN_REVIEW";
  findings: CustomsFinding[];
  disclaimer: string;
};

const vagueDescriptions = new Set([
  "parts", "general cargo", "goods", "cargo", "items", "products",
  "merchandise", "accessories", "miscellaneous", "spare parts"
]);

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function finiteNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value.replace(/,/g, "")) : NaN;
  return Number.isFinite(n) ? n : null;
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

  if (!description) {
    add(findings, { code: "CARGO_DESCRIPTION_MISSING", severity: "critical", field: "cargo_description", message: "A specific goods description is missing.", observed: input.cargoDescription ?? null, recommendation: "Use the actual commercial product name, material, function and relevant model/type from the source documents." });
  } else if (vagueDescriptions.has(description.toLowerCase()) || description.length < 8) {
    add(findings, { code: "CARGO_DESCRIPTION_VAGUE", severity: "warning", field: "cargo_description", message: "The goods description is too broad to support a reliable customs review.", observed: description, recommendation: "Replace generic wording with a factual description grounded in the invoice, packing list and product specification. Do not add material, use or model details unless the source supports them." });
  }

  if (!origin) {
    add(findings, { code: "COUNTRY_OF_ORIGIN_MISSING", severity: "warning", field: "origin_country", message: "Country of origin was not identified in the reviewed packet.", observed: null, recommendation: "Obtain the origin declaration or certificate from the exporter and verify product-specific origin rules. Country of export is not necessarily country of origin." });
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

  const penalty = findings.reduce((sum, finding) => sum + (finding.severity === "critical" ? 35 : finding.severity === "warning" ? 12 : 0), 0);
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const status = findings.some(f => f.severity === "critical") ? "HOLD" : findings.length ? "REVIEW" : "READY_FOR_HUMAN_REVIEW";

  return {
    engine: "kyrqen-customs-preflight",
    engineVersion: "1.0.0",
    score,
    status,
    findings,
    disclaimer: "This is a deterministic document-quality preflight, not a customs authority decision, legal opinion, tariff ruling, valuation benchmark or guarantee of clearance. No customs filing or shipment commit is performed."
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
