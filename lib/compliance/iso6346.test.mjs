import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateISO6346CheckDigit,
  getISO6346CheckDigitBreakdown,
  validateISO6346ContainerNumber
} from "./iso6346.ts";

test("calculates the published ISO 6346 reference example", () => {
  assert.equal(calculateISO6346CheckDigit("CSQU305438"), 3);
  assert.equal(validateISO6346ContainerNumber("CSQU3054383").valid, true);
});

test("exposes the same weighted ISO 6346 terms used by the validator", () => {
  const breakdown = getISO6346CheckDigitBreakdown("MSKU904821");
  assert.equal(breakdown.weightedSum, 2872);
  assert.equal(breakdown.remainder, 1);
  assert.equal(breakdown.calculatedCheckDigit, 1);
  assert.equal(breakdown.terms.length, 10);
  assert.deepEqual(
    breakdown.terms.slice(0, 4).map(({ character, characterValue, weight, product }) => [character, characterValue, weight, product]),
    [["M", 24, 1, 24], ["S", 30, 2, 60], ["K", 21, 4, 84], ["U", 32, 8, 256]]
  );
});

test("does not silently approve an incorrect supplied check digit", () => {
  const invalid = validateISO6346ContainerNumber("MSKU4829104");
  assert.equal(invalid.valid, false);
  assert.equal(invalid.calculatedCheckDigit, 3);
  assert.equal(invalid.suggestedCorrection, "MSKU4829103");
});

test("rejects the second unverified sample without changing its identifier", () => {
  const invalid = validateISO6346ContainerNumber("MSKU4829109");
  assert.equal(invalid.valid, false);
  assert.equal(invalid.calculatedCheckDigit, 3);
  assert.equal(invalid.suggestedCorrection, "MSKU4829103");
});

test("normalizes spaces and hyphens before validation", () => {
  assert.equal(validateISO6346ContainerNumber("CSQU 305438 3").valid, true);
  assert.equal(validateISO6346ContainerNumber("CSQU-305438-3").normalized, "CSQU3054383");
});

test("rejects invalid ISO 6346 shape", () => {
  const invalid = validateISO6346ContainerNumber("ABCD1234");
  assert.equal(invalid.formatValid, false);
  assert.equal(invalid.valid, false);
  assert.equal(invalid.calculatedCheckDigit, null);
});

test("returns a calculated digit for the supplied MAEU sample without assuming it is valid", () => {
  const result = validateISO6346ContainerNumber("MAEU9284710");
  assert.equal(result.calculatedCheckDigit, 2);
  assert.equal(result.valid, false);
});
