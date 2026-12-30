import test from "node:test";
import assert from "node:assert/strict";
import { buildPassThroughRecoverySummary } from "./pass-through-recovery.ts";

test("groups unbilled and billed pass-through charges by currency without mixing currencies", () => {
  const result = buildPassThroughRecoverySummary([
    { id: "a", organization_id: "org-a", shipment_id: "s1", direction: "pass_through", description: "Port storage", amount: 180, currency: "MYR", customer_billed: false },
    { id: "b", organization_id: "org-a", shipment_id: "s2", direction: "pass_through", description: "Inspection", amount: 50, currency: "MYR", customer_billed: true },
    { id: "c", organization_id: "org-a", shipment_id: "s3", direction: "pass_through", description: "Fumigation", amount: 75, currency: "USD", customer_billed: false },
    { id: "d", organization_id: "org-a", shipment_id: "s4", direction: "customer_invoice", description: "Freight", amount: 900, currency: "MYR", customer_billed: true }
  ]);

  assert.equal(result.totalPassThroughCharges, 3);
  assert.equal(result.unbilledCount, 2);
  assert.equal(result.billedCount, 1);
  assert.deepEqual(result.currencies, [
    { currency: "MYR", unbilledCount: 1, unbilledAmount: 180, billedCount: 1, billedAmount: 50 },
    { currency: "USD", unbilledCount: 1, unbilledAmount: 75, billedCount: 0, billedAmount: 0 }
  ]);
});

test("does not silently count invalid amounts as recoverable money", () => {
  const result = buildPassThroughRecoverySummary([
    { id: "a", organization_id: "org-a", shipment_id: "s1", direction: "pass_through", description: "Port storage", amount: "not-a-number", currency: "MYR", customer_billed: false }
  ]);

  assert.equal(result.totalPassThroughCharges, 1);
  assert.equal(result.invalidAmountCount, 1);
  assert.equal(result.unbilledCount, 0);
  assert.equal(result.currencies[0].unbilledAmount, 0);
});

test("ignores non-pass-through and malformed tenant records", () => {
  const result = buildPassThroughRecoverySummary([
    { id: "a", organization_id: "org-a", shipment_id: "s1", direction: "vendor_invoice", description: "Freight", amount: 100, currency: "USD", customer_billed: false },
    { id: "b", organization_id: "", shipment_id: "s2", direction: "pass_through", description: "Storage", amount: 200, currency: "USD", customer_billed: false }
  ]);

  assert.equal(result.totalPassThroughCharges, 0);
  assert.equal(result.currencies.length, 0);
});
