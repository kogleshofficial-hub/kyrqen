export type SopRuleType =
  | "required_document_field"
  | "document_field_contains"
  | "document_type_required"
  | "weight_variance_max_percent";

export type SopRule = {
  id: string;
  name: string;
  client_field: "shipper" | "consignee";
  client_value: string;
  rule_type: SopRuleType;
  target_document_type: string | null;
  target_field: string | null;
  expected_text: string | null;
  max_variance_pct: number | string | null;
  severity: "blocking" | "warning";
  active: boolean;
};

export type SopDocument = {
  id: string;
  fileName: string;
  documentType: string;
  extractedData: Record<string, unknown>;
};

export type SopFinding = {
  ruleId: string;
  ruleName: string;
  ruleType: SopRuleType;
  clientValue: string;
  severity: "blocking" | "warning";
  message: string;
  targetDocumentType: string | null;
  targetField: string | null;
  observed: Record<string, unknown>;
};

export function sopWarningsAcknowledgementFingerprint(findings: SopFinding[]): string {
  return JSON.stringify(findings
    .filter((finding) => finding.severity === "warning")
    .map((finding) => ({ ruleId: finding.ruleId, observed: finding.observed })));
}

function normalized(value: unknown): string {
  return typeof value === "string"
    ? value.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
    : "";
}

function fieldValue(data: Record<string, unknown>, path: string | null): unknown {
  if (!path) return null;
  let current: unknown = data;
  for (const part of path.split(".")) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return null;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function present(value: unknown): boolean {
  return value !== null && value !== undefined && value !== ""
    && !(Array.isArray(value) && value.length === 0);
}

function kilograms(value: unknown, unit: unknown): number | null {
  const amount = typeof value === "number" ? value : Number(String(value ?? ""));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const normalizedUnit = String(unit ?? "").trim().toLowerCase();
  if (["kg", "kgs", "kilogram", "kilograms"].includes(normalizedUnit)) return amount;
  if (["lb", "lbs", "pound", "pounds"].includes(normalizedUnit)) return amount * 0.45359237;
  if (["mt", "tonne", "tonnes", "metric ton", "metric tons"].includes(normalizedUnit)) return amount * 1000;
  if (["ton", "tons", "short ton", "short tons"].includes(normalizedUnit)) return amount * 907.18474;
  return null;
}

function appliesToClient(rule: SopRule, documents: SopDocument[]): boolean {
  const wanted = normalized(rule.client_value);
  if (!wanted) return false;
  return documents.some((document) => normalized(document.extractedData[rule.client_field]) === wanted);
}

/**
 * Evaluates workspace-authored SOP rules against a shipment draft.
 * Rules are deterministic client controls, not statutory or customs rules.
 */
export function evaluateSopRules(rules: SopRule[], documents: SopDocument[]): SopFinding[] {
  const stableDocuments = [...documents].sort((left, right) => left.id.localeCompare(right.id));
  const activeRules = rules
    .filter((rule) => rule.active && appliesToClient(rule, stableDocuments))
    .sort((left, right) => left.id.localeCompare(right.id));
  const findings: SopFinding[] = [];

  for (const rule of activeRules) {
    const matchingDocuments = stableDocuments.filter((document) =>
      !rule.target_document_type || document.documentType === rule.target_document_type
    );

    if (rule.rule_type === "document_type_required") {
      const exists = matchingDocuments.length > 0;
      if (!exists) {
        findings.push({
          ruleId: rule.id,
          ruleName: rule.name,
          ruleType: rule.rule_type,
          clientValue: rule.client_value,
          severity: rule.severity,
          message: "Required document type is missing for this client.",
          targetDocumentType: rule.target_document_type,
          targetField: null,
          observed: { available_document_types: stableDocuments.map((document) => document.documentType) }
        });
      }
      continue;
    }

    if (rule.rule_type === "required_document_field") {
      const values = matchingDocuments.map((document) => ({
        fileName: document.fileName,
        value: fieldValue(document.extractedData, rule.target_field)
      }));
      if (!values.some((entry) => present(entry.value))) {
        findings.push({
          ruleId: rule.id,
          ruleName: rule.name,
          ruleType: rule.rule_type,
          clientValue: rule.client_value,
          severity: rule.severity,
          message: "A field required by this client's SOP is missing.",
          targetDocumentType: rule.target_document_type,
          targetField: rule.target_field,
          observed: { checked_documents: values }
        });
      }
      continue;
    }

    if (rule.rule_type === "document_field_contains") {
      const values = matchingDocuments.map((document) => ({
        fileName: document.fileName,
        value: fieldValue(document.extractedData, rule.target_field)
      }));
      const expected = normalized(rule.expected_text);
      const satisfied = values.some((entry) =>
        typeof entry.value === "string" && normalized(entry.value).includes(expected)
      );
      if (!satisfied) {
        findings.push({
          ruleId: rule.id,
          ruleName: rule.name,
          ruleType: rule.rule_type,
          clientValue: rule.client_value,
          severity: rule.severity,
          message: "The required client-specific text was not found in the configured document field.",
          targetDocumentType: rule.target_document_type,
          targetField: rule.target_field,
          observed: { expected_text: rule.expected_text, checked_documents: values }
        });
      }
      continue;
    }

    if (rule.rule_type === "weight_variance_max_percent") {
      const allowedVariancePct = typeof rule.max_variance_pct === "number"
        ? rule.max_variance_pct
        : Number(rule.max_variance_pct);
      if (!Number.isFinite(allowedVariancePct) || allowedVariancePct <= 0) continue;

      const weights = stableDocuments.flatMap((document) => {
        const value = kilograms(document.extractedData.gross_weight, document.extractedData.weight_unit);
        return value === null ? [] : [{
          fileName: document.fileName,
          grossWeightKg: value
        }];
      });
      if (weights.length < 2) continue;

      const minimum = Math.min(...weights.map((entry) => entry.grossWeightKg));
      const maximum = Math.max(...weights.map((entry) => entry.grossWeightKg));
      const variancePct = minimum > 0 ? ((maximum - minimum) / minimum) * 100 : 0;
      if (variancePct > allowedVariancePct) {
        findings.push({
          ruleId: rule.id,
          ruleName: rule.name,
          ruleType: rule.rule_type,
          clientValue: rule.client_value,
          severity: rule.severity,
          message: "Gross-weight variance exceeds this client's configured tolerance.",
          targetDocumentType: null,
          targetField: "gross_weight",
          observed: {
            maximumVariancePct: Number(variancePct.toFixed(4)),
            allowedVariancePct,
            weights
          }
        });
      }
    }
  }

  return findings;
}
