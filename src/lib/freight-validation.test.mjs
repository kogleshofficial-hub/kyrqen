import assert from "node:assert/strict";
import test from "node:test";
import {
  compareShipmentPacket,
  validateIso6346Container
} from "./freight-validation.ts";

test("validates the published ISO 6346 reference example", () => {
  assert.deepEqual(validateIso6346Container("CSQU3054383"), {
    valid: true,
    expectedCheckDigit: 3,
    formatted: "CSQU3054383"
  });
});

test("normalizes formatting and letter case before check-digit validation", () => {
  const result = validateIso6346Container("csqu 305438 3");
  assert.equal(result.valid, true);
  assert.equal(result.formatted, "CSQU3054383");
});

test("rejects the supplied fictional sample container with an invalid check digit", () => {
  const result = validateIso6346Container("MSKU9048215");
  assert.equal(result.valid, false);
  assert.equal(result.expectedCheckDigit, 1);
  assert.match(result.error ?? "", /Expected final digit 1/);
});

test("rejects invalid ISO 6346 structure and equipment category", () => {
  const result = validateIso6346Container("ABCD1234567");
  assert.equal(result.valid, false);
  assert.equal(result.expectedCheckDigit, null);
  assert.match(result.error ?? "", /equipment category/);
});

test("flags gross-weight variance above 5 kg or 0.5 percent", () => {
  const signals = compareShipmentPacket(
    { documentType: "bill_of_lading", grossWeight: 18450, grossWeightUnit: "kg" },
    undefined,
    { documentType: "packing_list", grossWeight: 18570, grossWeightUnit: "kg" }
  );
  assert.equal(signals[0].code, "GROSS_WEIGHT_VARIANCE");
  assert.equal(signals[0].observed.variance_kg, 120);
});

test("does not flag a gross-weight variance within both tolerances", () => {
  const signals = compareShipmentPacket(
    { grossWeight: 1000, weight_unit: "kg" },
    undefined,
    { gross_weight: 1004, weight_unit: "kg" }
  );
  assert.equal(signals.length, 0);
});

test("normalizes pounds and kilograms before comparing gross weight", () => {
  const signals = compareShipmentPacket(
    { gross_weight: 1000, weight_unit: "kg" },
    undefined,
    { gross_weight: 2204.62, weight_unit: "lb" }
  );
  assert.equal(signals.length, 0);
});

test("flags net weight greater than gross weight after unit conversion", () => {
  const signals = compareShipmentPacket(
    { gross_weight: 5, weight_unit: "mt", net_weight: 6000, net_weight_unit: "kg" }
  );
  assert.equal(signals.length, 1);
  assert.equal(signals[0].code, "NET_WEIGHT_EXCEEDS_GROSS");
  assert.equal(signals[0].severity, "critical");
});

test("flags package count differences against both packing list and invoice", () => {
  const signals = compareShipmentPacket(
    { package_count: 24 },
    { total_packages: 25 },
    { package_count: 26 }
  );
  assert.equal(signals.filter((signal) => signal.code === "PACKAGE_COUNT_MISMATCH").length, 2);
});

test("flags container list mismatches after normalization", () => {
  const signals = compareShipmentPacket(
    { container_numbers: ["MSKU9048215", "CSQU3054383"] },
    undefined,
    { containerNumbers: ["CSQU3054383", "TGHU1234560"] }
  );
  assert.ok(signals.some((signal) => signal.code === "CONTAINER_LIST_MISMATCH"));
});

test("flags CIF/CFR against freight collect", () => {
  const signals = compareShipmentPacket(
    { freight_payment_terms: "FREIGHT COLLECT" },
    { incoterms: "CIF SINGAPORE" }
  );
  assert.ok(signals.some((signal) => signal.code === "INCOTERM_FREIGHT_CONFLICT"));
});

test("does not invent a conflict when source data is missing", () => {
  assert.deepEqual(compareShipmentPacket({}), []);
});
