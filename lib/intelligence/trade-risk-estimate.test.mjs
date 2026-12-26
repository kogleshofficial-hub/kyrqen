import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateTradeRiskEstimate,
  MODELED_DISCREPANCY_RATE,
  MODELED_MANUAL_REVIEW_MINUTES
} from "./trade-risk-estimate.ts";

test("models the requested default scenario with transparent arithmetic", () => {
  const result = calculateTradeRiskEstimate(1500, 1150);
  assert.equal(MODELED_DISCREPANCY_RATE, 0.042);
  assert.equal(MODELED_MANUAL_REVIEW_MINUTES, 14);
  assert.equal(result.estimatedDiscrepancies, 63);
  assert.equal(result.monthlyExposureUsd, 72450);
  assert.equal(result.annualExposureUsd, 869400);
  assert.equal(result.manualReviewHours, 350);
});

test("rounds estimated exception counts to whole packets", () => {
  const result = calculateTradeRiskEstimate(101, 450);
  assert.equal(result.estimatedDiscrepancies, 4);
  assert.equal(result.monthlyExposureUsd, 1800);
});

test("rejects non-finite, fractional-volume and negative-cost inputs", () => {
  assert.throws(() => calculateTradeRiskEstimate(Number.NaN, 500), TypeError);
  assert.throws(() => calculateTradeRiskEstimate(100.5, 500), RangeError);
  assert.throws(() => calculateTradeRiskEstimate(100, -1), RangeError);
});
