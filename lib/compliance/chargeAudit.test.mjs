import assert from "node:assert/strict";
import test from "node:test";
import { extractCarrierChargeLineItems } from "./chargeLineItems.ts";
import {
  buildCustomsReviewWarnings,
  extractGoodsDescriptions,
  suggestHsCodes
} from "../hs-classifier.ts";

test("extracts labelled carrier charge lines and currency from freight text", () => {
  const text = [
    "OCEAN FREIGHT USD 1,200.00",
    "BAF fuel surcharge USD 90.00",
    "THC terminal handling USD 150.00",
    "Documentation fee USD 45.00",
    "Detention / Demurrage USD 0.00",
    "Grand Total USD 1,485.00"
  ].join("\n");

  const result = extractCarrierChargeLineItems(text, null);
  assert.equal(result.length, 6);
  assert.equal(result.find((item) => item.code === "base_ocean_freight")?.amount, 1200);
  assert.equal(result.find((item) => item.code === "baf_fuel_surcharge")?.amount, 90);
  assert.equal(result.find((item) => item.code === "thc_terminal_handling")?.amount, 150);
  assert.equal(result.find((item) => item.code === "documentation_fee")?.amount, 45);
  assert.equal(result.find((item) => item.code === "detention_demurrage")?.amount, 0);
  assert.equal(result.find((item) => item.code === "total_amount")?.amount, 1485);
  assert.equal(result.every((item) => item.currency === "USD"), true);
});

test("extracts product descriptions and produces an explicitly review-only HS suggestion", () => {
  const goods = extractGoodsDescriptions("DESCRIPTION OF GOODS: Smartphone, 128GB, black");
  assert.equal(goods.length, 1);
  const suggestions = suggestHsCodes(goods);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].hs_code, "851713");
  assert.equal(suggestions[0].review_required, true);
  assert.equal(suggestions[0].method, "curated_keyword_rule");
  assert.ok(suggestions[0].confidence_score <= 100);
});

test("does not invent an HS code for an ambiguous generic goods description", () => {
  const suggestions = suggestHsCodes([
    { description: "Assorted industrial goods", source_snippet: "Assorted industrial goods" }
  ]);
  assert.deepEqual(suggestions, []);
});

test("flags dangerous-goods keywords and missing customs preparation details", () => {
  const warnings = buildCustomsReviewWarnings({
    sourceText: "DESCRIPTION: Lithium-ion battery pack",
    incoterms: null,
    netWeight: null,
    grossWeight: null
  });
  const codes = warnings.map((warning) => warning.code);
  assert.ok(codes.includes("dangerous_goods_keyword"));
  assert.ok(codes.includes("missing_country_of_origin"));
  assert.ok(codes.includes("missing_incoterms"));
  assert.ok(codes.includes("missing_net_weight"));
  assert.ok(codes.includes("missing_gross_weight"));
});

test("uses the extracted document currency when a charge line omits it", () => {
  const result = extractCarrierChargeLineItems(
    ["Ocean freight 1,200.00", "BAF surcharge 90.00"].join("\n"),
    "myr"
  );
  assert.equal(result.find((item) => item.code === "base_ocean_freight")?.currency, "MYR");
  assert.equal(result.find((item) => item.code === "baf_fuel_surcharge")?.currency, "MYR");
});
