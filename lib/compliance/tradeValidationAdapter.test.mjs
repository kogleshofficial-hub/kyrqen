import assert from "node:assert/strict";
import test from "node:test";
import { buildTradeValidationInput } from "./tradeValidationAdapter.ts";
import { validateTradeRecord } from "./tradeValidator.ts";

test("projects explicit shipment packet data into normalized trade checks", () => {
  const input = buildTradeValidationInput([
    {
      fileName: "bill-of-lading.pdf",
      extractedData: {
        container_numbers: ["CSQU 305438 3", "TGHU7591234"],
        gross_weight: 1500,
        weight_unit: "KGS",
        net_weight: 1400,
        net_weight_unit: "kg",
        measurement_cbm: 18.4,
        origin_unlocode: "MY KUL",
        destination_unlocode: "SG SIN",
        incoterms: "FOB Port Klang (Incoterms 2020)",
        transport_mode: "sea",
        container_type: "40HC",
        hs_codes: ["01012100"],
        line_items: [
          { item_reference: "ITEM-01", hs_code: "01012100" }
        ]
      }
    },
    {
      fileName: "commercial-invoice.pdf",
      extractedData: {
        container_numbers: ["CSQU3054383"],
        hs_codes: ["01012100"],
        line_items: [
          { item_reference: "ITEM-01", hs_code: "01012199" }
        ]
      }
    }
  ]);

  assert.deepEqual(input.containerNumbers, ["CSQU3054383", "TGHU7591234"]);
  assert.deepEqual(input.containerPlan, [{ type: "40HC", quantity: 2 }]);
  assert.deepEqual(input.grossWeight, { value: 1500, unit: "kg" });
  assert.deepEqual(input.netWeight, { value: 1400, unit: "kg" });
  assert.equal(input.volumeCbm, 18.4);
  assert.equal(input.originUnlocode, "MYKUL");
  assert.equal(input.destinationUnlocode, "SGSIN");
  assert.deepEqual(input.incoterms, {
    code: "FOB",
    version: "2020",
    namedPlace: "Port Klang"
  });
  assert.deepEqual(input.hsCodes, ["01012100"]);
  assert.equal(input.hsCodeComparisons.length, 2);
  const validation = validateTradeRecord(input);
  assert.equal(validation.findings.some((finding) => finding.code === "HS_CODE_CROSS_DOCUMENT_BASE_MISMATCH"), false);
  assert.equal(validation.findings.some((finding) => finding.code === "UNLOCODE_MEMBERSHIP_NOT_VERIFIED"), true);
});

test("does not guess a transport mode, named place, container plan, or weight unit", () => {
  const input = buildTradeValidationInput([{
    fileName: "invoice.pdf",
    extractedData: {
      incoterms: "FOB",
      gross_weight: 100,
      net_weight: 80,
      container_numbers: ["CSQU3054383"],
      origin_unlocode: "MYKUL"
    }
  }]);

  assert.equal(input.transportMode, undefined);
  assert.equal(input.incoterms?.namedPlace, undefined);
  assert.deepEqual(input.containerPlan, []);
  assert.equal(input.grossWeight, undefined);
  assert.equal(input.netWeight, undefined);
});

test("passes malformed location codes and transport modes to the validator instead of dropping them", () => {
  const input = buildTradeValidationInput([{
    fileName: "bill.pdf",
    extractedData: {
      origin_unlocode: "MYKU0",
      transport_mode: "spaceship"
    }
  }]);
  const result = validateTradeRecord(input);
  assert.equal(result.status, "INVALID_INPUT");
  assert.equal(result.findings.some((finding) => finding.code === "TRADE_INPUT_SCHEMA_INVALID"), true);
});
