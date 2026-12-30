import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCarrierDisputeDraft,
  buildCarrierInvoiceAudit
} from "./carrier-invoice-audit.ts";

const base = {
  organization_id: "org-a",
  shipment_id: "shipment-a",
  charge_kind: "quoted_freight",
  currency: "USD",
  description: "Ocean Freight / Port Klang",
  reference_number: "REF-1"
};

test("flags a potential overage only for one exact tenant and shipment quote/invoice pair", () => {
  const result = buildCarrierInvoiceAudit([
    { ...base, id: "quote-1", direction: "customer_quote", amount: 1800 },
    { ...base, id: "invoice-1", direction: "vendor_invoice", amount: 1950, reference_number: "INV-77" }
  ]);

  assert.equal(result.summary.vendorInvoiceLines, 1);
  assert.equal(result.summary.potentialOverages, 1);
  assert.equal(result.comparisons[0].status, "potential_overage");
  assert.equal(result.comparisons[0].varianceAmount, 150);
  assert.equal(result.comparisons[0].variancePercent, 8.333333333333332);
  const draft = buildCarrierDisputeDraft(result.comparisons[0]);
  assert.ok(draft);
  assert.match(draft.subject, /shipment-a/);
  assert.match(draft.body, /potential variance/i);
  assert.match(draft.body, /No payment instruction has been changed/);
});

test("uses a rounding tolerance and does not flag equal or lower vendor amounts", () => {
  const result = buildCarrierInvoiceAudit([
    { ...base, id: "quote-1", direction: "customer_quote", amount: 1000 },
    { ...base, id: "invoice-1", direction: "vendor_invoice", amount: 1000.01 }
  ]);

  assert.equal(result.comparisons[0].status, "within_quote");
  assert.equal(buildCarrierDisputeDraft(result.comparisons[0]), null);
});

test("refuses ambiguous many-to-one matches rather than summing guessed pairs", () => {
  const result = buildCarrierInvoiceAudit([
    { ...base, id: "quote-1", direction: "customer_quote", amount: 1000 },
    { ...base, id: "quote-2", direction: "customer_quote", amount: 1050 },
    { ...base, id: "invoice-1", direction: "vendor_invoice", amount: 1200 }
  ]);

  assert.equal(result.comparisons[0].status, "ambiguous");
  assert.equal(result.comparisons[0].varianceAmount, null);
  assert.equal(result.summary.ambiguousMatches, 1);
  assert.equal(buildCarrierDisputeDraft(result.comparisons[0]), null);
});

test("keeps vendor invoices without a quote visible without inventing a baseline", () => {
  const result = buildCarrierInvoiceAudit([
    { ...base, id: "invoice-1", direction: "vendor_invoice", amount: 1200 }
  ]);

  assert.equal(result.comparisons[0].status, "no_quote");
  assert.equal(result.comparisons[0].quoteAmount, null);
  assert.equal(result.comparisons[0].varianceAmount, null);
});

test("does not cross-match currencies, organisations, shipments or different charge descriptions", () => {
  const result = buildCarrierInvoiceAudit([
    { ...base, id: "quote-a", direction: "customer_quote", amount: 1000 },
    { ...base, id: "invoice-gbp", direction: "vendor_invoice", amount: 1200, currency: "GBP" },
    { ...base, id: "invoice-org", direction: "vendor_invoice", amount: 1300, organization_id: "org-b" },
    { ...base, id: "invoice-shipment", direction: "vendor_invoice", amount: 1400, shipment_id: "shipment-b" },
    { ...base, id: "invoice-desc", direction: "vendor_invoice", amount: 1500, description: "Port handling" }
  ]);

  assert.equal(result.comparisons.length, 4);
  assert.ok(result.comparisons.every((item) => item.status === "no_quote"));
});

test("normalises case, punctuation and accents in matching descriptions", () => {
  const result = buildCarrierInvoiceAudit([
    { ...base, id: "quote-1", direction: "customer_quote", amount: 1000, description: "CAFÉ & Ocean-Freight" },
    { ...base, id: "invoice-1", direction: "vendor_invoice", amount: 1100, description: "cafe and ocean freight" }
  ]);

  assert.equal(result.comparisons[0].status, "potential_overage");
});

test("matches customer quote and vendor freight charge categories as the same freight type", () => {
  const result = buildCarrierInvoiceAudit([
    { ...base, id: "quote-1", direction: "customer_quote", charge_kind: "quoted_freight", amount: 1000 },
    { ...base, id: "invoice-1", direction: "vendor_invoice", charge_kind: "vendor_freight", amount: 1100 }
  ]);

  assert.equal(result.comparisons.length, 1);
  assert.equal(result.comparisons[0].status, "potential_overage");
  assert.equal(result.comparisons[0].varianceAmount, 100);
});
