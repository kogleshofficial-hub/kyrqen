import assert from "node:assert/strict";
import test from "node:test";
import { adjacentRevisionPairs, diffDocumentRevision } from "./documentRevisionDiff.ts";

function doc(id, fileName, extractedData, createdAt, sha256 = id) {
  return { id, fileName, documentType: "commercial_invoice", createdAt, sha256, extractedData };
}

test("diffs only changed header fields and line-item values", () => {
  const before = doc("v1", "Invoice_v1.pdf", {
    invoice_number: "INV-1",
    declared_value: 1200,
    declared_currency: "USD",
    gross_weight: 500,
    weight_unit: "kg",
    line_items: [
      { description: "Steel bolts", quantity: 100, unit_price: 12, amount: 1200, hs_code: "731815" },
      { description: "Washers", quantity: 50, unit_price: 2, amount: 100, hs_code: "731822" }
    ]
  }, "2026-12-01T00:00:00.000Z");
  const after = doc("v2", "Invoice_v2.pdf", {
    invoice_number: "INV-1",
    declared_value: 1250,
    declared_currency: "USD",
    gross_weight: 540,
    weight_unit: "kg",
    line_items: [
      { description: "Steel bolts", quantity: 100, unit_price: 12.5, amount: 1250, hs_code: "731815" },
      { description: "Washers", quantity: 50, unit_price: 2, amount: 100, hs_code: "731822" }
    ]
  }, "2026-12-02T00:00:00.000Z");

  const changes = diffDocumentRevision(before, after);
  assert.deepEqual(changes.map((item) => item.key), [
    "gross_weight",
    "declared_value",
    "line_items.1.unit_price",
    "line_items.1.amount"
  ]);
  assert.equal(changes.find((item) => item.key === "gross_weight").beforeValue, "500");
  assert.equal(changes.find((item) => item.key === "gross_weight").afterValue, "540");
});

test("records added and removed line items", () => {
  const before = doc("a", "invoice-a.pdf", { line_items: [{ description: "A", quantity: 1 }] }, "2026-12-01T00:00:00Z");
  const after = doc("b", "invoice-b.pdf", { line_items: [{ description: "A", quantity: 1 }, { description: "B", quantity: 2 }] }, "2026-12-02T00:00:00Z");
  const changes = diffDocumentRevision(before, after);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].key, "line_item.added");
  assert.equal(changes[0].lineNumber, 2);
});

test("does not claim a change when document contents are identical", () => {
  const before = doc("a", "invoice-a.pdf", { gross_weight: 500 }, "2026-12-01T00:00:00Z", "same-hash");
  const after = doc("b", "invoice-b.pdf", { gross_weight: 500 }, "2026-12-02T00:00:00Z", "same-hash");
  assert.deepEqual(diffDocumentRevision(before, after), []);
});

test("returns adjacent pairs within each document type and preserves chronological order", () => {
  const a = doc("a", "invoice-v1.pdf", { invoice_number: "A" }, "2026-12-01T00:00:00Z");
  const b = doc("b", "invoice-v2.pdf", { invoice_number: "A" }, "2026-12-02T00:00:00Z");
  const c = { ...doc("c", "bl.pdf", {}, "2026-12-01T00:00:00Z"), documentType: "bill_of_lading" };
  const d = doc("d", "invoice-v3.pdf", { invoice_number: "A" }, "2026-12-03T00:00:00Z");
  const pairs = adjacentRevisionPairs([d, c, b, a]);
  assert.equal(pairs.length, 2);
  assert.deepEqual(pairs.map((pair) => [pair.before.id, pair.after.id]), [["a", "b"], ["b", "d"]]);
});
