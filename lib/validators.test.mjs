import assert from "node:assert/strict";
import test from "node:test";
import {
  isIso4217CurrencyCode,
  normalizeWeightToKg,
  validateUniversalDocumentFields
} from "./validators.ts";

test("road consignment note completeness does not require shipping containers", () => {
  const missing = validateUniversalDocumentFields("consignment_note", {
    primary_reference_number: "CMR-2026-1234",
    shipper: "Exporter Sdn Bhd",
    consignee: "Receiver Pty Ltd",
    origin_port: "Nilai",
    destination_port: "Port Klang",
    package_count: 12,
    gross_weight: 420,
    container_numbers: []
  });

  assert.deepEqual(missing, []);
});

test("delivery order can pass with gross weight and no container number", () => {
  const missing = validateUniversalDocumentFields("delivery_order", {
    primary_reference_number: "DO-2026-007",
    shipper: "Warehouse A",
    consignee: "Receiver B",
    origin_port: "Shah Alam",
    destination_port: "Kuala Lumpur",
    package_count: null,
    gross_weight: 85,
    container_numbers: []
  });

  assert.deepEqual(missing, []);
});

test("commercial invoice requires parties, amount and ISO currency", () => {
  const missing = validateUniversalDocumentFields("commercial_invoice", {
    primary_reference_number: "INV-2026-88",
    shipper: "Exporter Sdn Bhd",
    consignee: "Buyer Pty Ltd",
    declared_value: null,
    declared_currency: "US"
  });

  assert.deepEqual(missing, ["declared_value", "declared_currency"]);
});

test("unclassified and unsupported document types remain blocked for review", () => {
  const missing = validateUniversalDocumentFields("unknown", {
    primary_reference_number: "REF-123",
    shipper: "Sender",
    consignee: "Receiver"
  });

  assert.ok(missing.includes("document_type_requires_manual_classification"));
});

test("kg conversion supports kilograms, pounds and metric tonnes but refuses ambiguous tons", () => {
  assert.equal(normalizeWeightToKg(10, "kg"), 10);
  assert.equal(normalizeWeightToKg(100, "lb"), 45.359);
  assert.equal(normalizeWeightToKg(1.25, "mt"), 1250);
  assert.equal(normalizeWeightToKg(1, "ton"), null);
  assert.equal(normalizeWeightToKg(-1, "kg"), null);
});

test("ISO currency validation rejects incomplete and non-letter codes", () => {
  assert.equal(isIso4217CurrencyCode("USD"), true);
  assert.equal(isIso4217CurrencyCode("usd"), true);
  assert.equal(isIso4217CurrencyCode("US"), false);
  assert.equal(isIso4217CurrencyCode("12D"), false);
});
