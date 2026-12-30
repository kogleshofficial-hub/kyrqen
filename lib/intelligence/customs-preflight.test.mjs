import test from "node:test";
import assert from "node:assert/strict";
import { runCustomsPreflight, diffDocumentRevisions } from "./customs-preflight.ts";

test("customs preflight flags vague descriptions and missing origin", () => {
  const result = runCustomsPreflight({ cargoDescription: "general cargo", incoterms: "FOB", freightPaymentTerms: "prepaid" });
  assert.equal(result.status, "REVIEW");
  assert.ok(result.findings.some(f => f.code === "CARGO_DESCRIPTION_VAGUE"));
  assert.ok(result.findings.some(f => f.code === "COUNTRY_OF_ORIGIN_MISSING"));
  assert.ok(result.findings.some(f => f.code === "INCOTERM_FREIGHT_TERM_REVIEW"));
});

test("customs preflight detects line item arithmetic without inventing market prices", () => {
  const result = runCustomsPreflight({
    cargoDescription: "Stainless steel fasteners, M8 hex bolts",
    countryOfOrigin: "Malaysia",
    incoterms: "FCA",
    freightPaymentTerms: "collect",
    hsCodes: ["731815"],
    lineItems: [{ description: "Bolts", quantity: 10, unit_price: 2, amount: 25 }]
  });
  assert.ok(result.findings.some(f => f.code === "LINE_ITEM_ARITHMETIC_MISMATCH"));
  assert.equal(result.findings.some(f => f.code.includes("MARKET")), false);
});


test("dangerous-goods phrase indicators trigger a precautionary human review", () => {
  const result = runCustomsPreflight({
    cargoDescription: "Industrial supplies",
    countryOfOrigin: "Malaysia",
    destinationCountry: "Singapore",
    sourceData: {
      line_items: [
        { description: "Lithium battery cells" },
        { description: "Aerosol can" },
        { description: "Compressor oil" }
      ]
    }
  });
  const findings = result.findings.filter(f => f.code === "DG_POTENTIAL_INDICATOR_REVIEW");
  assert.equal(findings.length, 3);
  assert.ok(findings.every(f => f.severity === "warning"));
  assert.equal(result.status, "REVIEW");
  assert.ok(findings.some(f => JSON.stringify(f.observed).includes("lithium battery")));
  assert.ok(findings.every(f => /safety data sheet/i.test(f.recommendation)));
  assert.match(result.disclaimer, /not a customs authority decision/i);
  assert.match(result.disclaimer, /dangerous-goods classification/i);
});

test("ordinary product descriptions do not create dangerous-goods phrase alerts", () => {
  const result = runCustomsPreflight({
    cargoDescription: "Cotton garments",
    sourceData: { line_items: [{ description: "Cotton shirts and woven trousers" }] }
  });
  assert.equal(result.findings.some(f => f.code === "DG_POTENTIAL_INDICATOR_REVIEW"), false);
});

test("preflight never reports a customs clearance guarantee", () => {
  const result = runCustomsPreflight({});
  assert.equal(result.engine, "kyrqen-customs-preflight");
  assert.match(result.disclaimer, /not a customs authority decision/i);
});

test("revision diff flags bank and beneficiary changes as critical", () => {
  const changes = diffDocumentRevisions(
    { invoice_number: "INV-1", beneficiary_bank: { iban: "OLD123", swift: "ABCDEF" } },
    { invoice_number: "INV-1", beneficiary_bank: { iban: "NEW456", swift: "ABCDEF" } }
  );
  assert.equal(changes.length, 1);
  assert.equal(changes[0].risk, "critical");
  assert.match(changes[0].reason, /out-of-band/i);
});

test("revision diff handles nested values and added or removed fields", () => {
  const changes = diffDocumentRevisions(
    { line_items: [{ qty: 1, price: 10 }], notes: "old" },
    { line_items: [{ qty: 2, price: 10 }], extra: true, notes: "new" }
  );
  assert.ok(changes.some(c => c.path === "line_items"));
  assert.ok(changes.some(c => c.path === "extra" && c.risk === "warning"));
  assert.ok(changes.some(c => c.path === "notes"));
});
