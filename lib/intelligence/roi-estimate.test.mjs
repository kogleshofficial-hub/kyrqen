import assert from "node:assert/strict";
import test from "node:test";
import { estimateOperationalValue } from "./roi-estimate.ts";

test("models manual review hours from packets and minutes", () => {
  const result = estimateOperationalValue({
    packetCount: 500,
    minutesPerPacket: 45,
    hourlyCostPerHour: 0,
    workloadReductionPercent: 0,
    monthlyExposure: 0,
    exposureReductionPercent: 0,
    plannedPlanPrice: 0
  });
  assert.equal(result.manualReviewHours, 375);
  assert.equal(result.hoursReleased, 0);
});

test("uses operator-entered reduction assumptions and costs", () => {
  const result = estimateOperationalValue({
    packetCount: 500,
    minutesPerPacket: 45,
    hourlyCostPerHour: 30,
    workloadReductionPercent: 20,
    monthlyExposure: 12500,
    exposureReductionPercent: 10,
    plannedPlanPrice: 1490
  });
  assert.equal(result.manualReviewHours, 375);
  assert.equal(result.hoursReleased, 75);
  assert.equal(result.laborValue, 2250);
  assert.equal(result.exposureValue, 1250);
  assert.equal(result.netModeledValue, 2010);
});

test("does not report a positive saving when reduction assumptions are zero", () => {
  const result = estimateOperationalValue({
    packetCount: 500,
    minutesPerPacket: 45,
    hourlyCostPerHour: 30,
    workloadReductionPercent: 0,
    monthlyExposure: 12500,
    exposureReductionPercent: 0,
    plannedPlanPrice: 1490
  });
  assert.equal(result.netModeledValue, -1490);
});

test("rejects negative and non-finite inputs", () => {
  const base = {
    packetCount: 10,
    minutesPerPacket: 10,
    hourlyCostPerHour: 10,
    workloadReductionPercent: 0,
    monthlyExposure: 0,
    exposureReductionPercent: 0,
    plannedPlanPrice: 0
  };
  assert.throws(() => estimateOperationalValue({ ...base, packetCount: -1 }), RangeError);
  assert.throws(() => estimateOperationalValue({ ...base, monthlyExposure: Number.NaN }), RangeError);
  assert.throws(() => estimateOperationalValue({ ...base, plannedPlanPrice: Number.POSITIVE_INFINITY }), RangeError);
});

test("rejects reduction assumptions outside the 0 to 100 range", () => {
  const base = {
    packetCount: 10,
    minutesPerPacket: 10,
    hourlyCostPerHour: 10,
    workloadReductionPercent: 0,
    monthlyExposure: 0,
    exposureReductionPercent: 0,
    plannedPlanPrice: 0
  };
  assert.throws(() => estimateOperationalValue({ ...base, workloadReductionPercent: 101 }), RangeError);
  assert.throws(() => estimateOperationalValue({ ...base, exposureReductionPercent: -1 }), RangeError);
});


test("prices included packets at the base monthly rate", async () => {
  const { calculatePacketPlanPrice } = await import("./roi-estimate.ts");
  assert.equal(calculatePacketPlanPrice({ packetCount: 300, includedPackets: 300, baseMonthlyPrice: 290, overagePricePerPacket: 1.2 }), 290);
});

test("adds the published per-packet overage only above the included volume", async () => {
  const { calculatePacketPlanPrice } = await import("./roi-estimate.ts");
  assert.equal(calculatePacketPlanPrice({ packetCount: 301, includedPackets: 300, baseMonthlyPrice: 290, overagePricePerPacket: 1.2 }), 291.2);
  assert.equal(calculatePacketPlanPrice({ packetCount: 500, includedPackets: 300, baseMonthlyPrice: 290, overagePricePerPacket: 1.2 }), 530);
});

test("rejects fractional packet quantities and negative plan prices", async () => {
  const { calculatePacketPlanPrice } = await import("./roi-estimate.ts");
  assert.throws(() => calculatePacketPlanPrice({ packetCount: 1.5, includedPackets: 300, baseMonthlyPrice: 290, overagePricePerPacket: 1.2 }), RangeError);
  assert.throws(() => calculatePacketPlanPrice({ packetCount: 300, includedPackets: 300, baseMonthlyPrice: -1, overagePricePerPacket: 1.2 }), RangeError);
});


test("matches the default Growth Forwarder ROI scenario without rounding intermediate hours", async () => {
  const { calculatePacketPlanPrice } = await import("./roi-estimate.ts");
  const plannedPlanPrice = calculatePacketPlanPrice({
    packetCount: 200,
    includedPackets: 300,
    baseMonthlyPrice: 49,
    overagePricePerPacket: 0.25
  });
  const result = estimateOperationalValue({
    packetCount: 200,
    minutesPerPacket: 20,
    hourlyCostPerHour: 12,
    workloadReductionPercent: 65,
    monthlyExposure: 450,
    exposureReductionPercent: 50,
    plannedPlanPrice
  });

  assert.equal(plannedPlanPrice, 49);
  assert.ok(Math.abs(result.hoursReleased - 43.333333333333336) < 1e-9);
  assert.ok(Math.abs(result.laborValue - 520) < 1e-9);
  assert.ok(Math.abs(result.exposureValue - 225) < 1e-9);
  assert.ok(Math.abs(result.netModeledValue - 696) < 1e-9);
});
