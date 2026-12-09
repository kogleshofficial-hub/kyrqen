import assert from "node:assert/strict";
import test from "node:test";
import { evaluateSopRules, sopWarningsAcknowledgementFingerprint } from "./sopRules.ts";

const documents = [
  {
    id: "bl",
    fileName: "BL.pdf",
    documentType: "bill_of_lading",
    extractedData: {
      shipper: "Acme Manufacturing Sdn Bhd",
      gross_weight: 1000,
      weight_unit: "kg",
      document_specific_fields: { marks_and_numbers: "CARTONS PO-7788" }
    }
  },
  {
    id: "pl",
    fileName: "Packing.pdf",
    documentType: "packing_list",
    extractedData: {
      shipper: "Acme Manufacturing Sdn Bhd",
      gross_weight: 1003,
      weight_unit: "kg"
    }
  }
];

function rule(overrides) {
  return {
    id: "rule-1",
    name: "Client SOP",
    client_field: "shipper",
    client_value: "Acme Manufacturing Sdn Bhd",
    rule_type: "required_document_field",
    target_document_type: "bill_of_lading",
    target_field: "document_specific_fields.marks_and_numbers",
    expected_text: null,
    max_variance_pct: null,
    severity: "blocking",
    active: true,
    ...overrides
  };
}

test("satisfies a client-specific required field when it exists in the selected document", () => {
  assert.deepEqual(evaluateSopRules([rule({})], documents), []);
});

test("flags a missing client-specific field and retains its source file context", () => {
  const changed = documents.map((document) => ({
    ...document,
    extractedData: { ...document.extractedData, document_specific_fields: {} }
  }));
  const findings = evaluateSopRules([rule({})], changed);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, "blocking");
  assert.equal(findings[0].observed.checked_documents[0].fileName, "BL.pdf");
});

test("checks text requirements only in the configured document and field", () => {
  const findings = evaluateSopRules([
    rule({ rule_type: "document_field_contains", expected_text: "PO-7788" })
  ], documents);
  assert.deepEqual(findings, []);

  const missing = evaluateSopRules([
    rule({ rule_type: "document_field_contains", expected_text: "PO-9999" })
  ], documents);
  assert.equal(missing.length, 1);
});

test("enforces client-specific weight tolerance after normalizing weight units", () => {
  const findings = evaluateSopRules([
    rule({
      rule_type: "weight_variance_max_percent",
      target_document_type: null,
      target_field: "gross_weight",
      max_variance_pct: 0.2,
      severity: "warning"
    })
  ], documents);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, "warning");
  assert.ok(findings[0].observed.maximumVariancePct > 0.2);
});

test("does not apply client rules to other shippers or inactive rules", () => {
  const otherClient = documents.map((document) => ({
    ...document,
    extractedData: { ...document.extractedData, shipper: "Different Exporter Ltd" }
  }));
  assert.deepEqual(evaluateSopRules([rule({})], otherClient), []);
  assert.deepEqual(evaluateSopRules([rule({ active: false })], documents), []);
});

test("flags a missing required document type", () => {
  const findings = evaluateSopRules([
    rule({
      rule_type: "document_type_required",
      target_document_type: "certificate_of_origin",
      target_field: null
    })
  ], documents);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /document type is missing/);
});

test("accepts database numeric strings for configured weight tolerances", () => {
  const findings = evaluateSopRules([
    rule({
      rule_type: "weight_variance_max_percent",
      target_document_type: null,
      target_field: null,
      max_variance_pct: "0.2",
      severity: "warning"
    })
  ], documents);
  assert.equal(findings.length, 1);
  assert.ok(findings[0].observed.maximumVariancePct > 0.2);
});

test("produces the same warning acknowledgement fingerprint regardless of packet row order", () => {
  const configuredRule = rule({
    rule_type: "weight_variance_max_percent",
    target_document_type: null,
    target_field: null,
    max_variance_pct: 0.2,
    severity: "warning"
  });
  const forward = evaluateSopRules([configuredRule], documents);
  const reversed = evaluateSopRules([configuredRule], [...documents].reverse());
  assert.equal(
    sopWarningsAcknowledgementFingerprint(forward),
    sopWarningsAcknowledgementFingerprint(reversed)
  );
});
