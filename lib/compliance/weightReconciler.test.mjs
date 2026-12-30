import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeWeightToKilograms,
  reconcileGrossAndNetWeight
} from "./weightReconciler.ts";

test("keeps kilograms unchanged", () => {
  assert.equal(normalizeWeightToKilograms(1250, "KG"), 1250);
});

test("converts pounds to kilograms using the international pound", () => {
  assert.equal(normalizeWeightToKilograms(100, "LB"), 45.359237);
});

test("converts metric tonnes to kilograms", () => {
  assert.equal(normalizeWeightToKilograms(1.25, "MT"), 1250);
});

test("reconciles weights supplied in different units", () => {
  const result = reconcileGrossAndNetWeight({
    gross: 1.2,
    grossUnit: "MT",
    net: 1000,
    netUnit: "KG"
  });
  assert.equal(result.grossKg, 1200);
  assert.equal(result.netKg, 1000);
  assert.equal(result.packagingKg, 200);
  assert.equal(result.isConsistent, true);
});

test("flags net weight above gross weight", () => {
  const result = reconcileGrossAndNetWeight({
    gross: 18,
    grossUnit: "MT",
    net: 18100,
    netUnit: "KG"
  });
  assert.equal(result.isConsistent, false);
  assert.equal(result.packagingKg, -100);
});

test("rejects negative and non-finite weights", () => {
  assert.throws(() => normalizeWeightToKilograms(-1, "KG"), RangeError);
  assert.throws(() => normalizeWeightToKilograms(Number.NaN, "KG"), RangeError);
  assert.throws(() => normalizeWeightToKilograms(Number.POSITIVE_INFINITY, "KG"), RangeError);
});

test("rejects an unsupported unit at runtime", () => {
  assert.throws(() => normalizeWeightToKilograms(1, "TON"), RangeError);
});
