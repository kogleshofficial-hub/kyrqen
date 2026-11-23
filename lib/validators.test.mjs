import assert from "node:assert/strict";
import test from "node:test";
import { validateLogisticsDocument } from "./validators.ts";
import type { LogisticsFieldValues } from "../types/logistics.ts";

function base(document_type: LogisticsFieldValues["document_type"]): LogisticsFieldValues {
  return {
    document_type,
    primary_reference_number: "DOC-2026-001",
    transport_mode: "road",
    shipper_or_seller: "Example Exporter Sdn Bhd",
    consignee_or_buyer: "Example Receiver Sdn Bhd",
    origin: "Nilai, Malaysia",
    destination: "Port Klang, Malaysia",
    vehicle_plate_number: null,
    driver_name: null,
    vessel_or_flight: null,
    container_numbers: [],
    package_count: 12,
    gross_weight_kg: 240,
    total_amount: null,
    currency: null,
    trade_terms: null
  };
}

test("accepts a consignment note without ocean containers", () => {
  const result = validateLogisticsDocument(base("consignment_note"));
  assert.equal(result.valid, true);
  assert.deepEqual(result.missing_fields, []);
});

test("accepts a delivery order with package count and no container numbers", () => {
  const result = validateLogisticsDocument({
    ...base("delivery_order"),
    container_numbers: [],
    gross_weight_kg: null,
    vehicle_plate_number: "NDA 1234"
  });
  assert.equal(result.valid, true);
  assert.deepEqual(result.missing_fields, []);
});

test("requires both seller, buyer, amount and ISO currency for an invoice", () => {
  const complete = validateLogisticsDocument({
    ...base("commercial_invoice"),
    transport_mode: "unknown",
    total_amount: 1250.5,
    currency: "MYR"
  });
  assert.equal(complete.valid, true);

  const incomplete = validateLogisticsDocument({
    ...base("commercial_invoice"),
    shipper_or_seller: null,
    total_amount: null,
    currency: "Ringgit"
  });
  assert.equal(incomplete.valid, false);
  assert.ok(incomplete.missing_fields.includes("shipper_or_seller"));
  assert.ok(incomplete.missing_fields.includes("total_amount"));
  assert.ok(incomplete.missing_fields.includes("currency"));
});

test("reports bad ISO 6346 digits as a warning without blocking a B/L draft", () => {
  const result = validateLogisticsDocument({
    ...base("bill_of_lading"),
    transport_mode: "sea",
    container_numbers: ["MSKU4829104"]
  });
  assert.equal(result.valid, true);
  assert.deepEqual(result.missing_fields, []);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /ISO 6346/);
});

test("requires both package count and gross weight for a packing list", () => {
  const complete = validateLogisticsDocument(base("packing_list"));
  assert.equal(complete.valid, true);

  const incomplete = validateLogisticsDocument({
    ...base("packing_list"),
    gross_weight_kg: null
  });
  assert.equal(incomplete.valid, false);
  assert.ok(incomplete.missing_fields.includes("gross_weight_kg"));
});

test("requires shipment parties and route for an air waybill", () => {
  const complete = validateLogisticsDocument({
    ...base("air_waybill"),
    transport_mode: "air"
  });
  assert.equal(complete.valid, true);

  const incomplete = validateLogisticsDocument({
    ...base("air_waybill"),
    origin: null
  });
  assert.equal(incomplete.valid, false);
  assert.ok(incomplete.missing_fields.includes("origin"));
});

test("requires a document reference and at least one trading party universally", () => {
  const result = validateLogisticsDocument({
    ...base("consignment_note"),
    primary_reference_number: null,
    shipper_or_seller: null,
    consignee_or_buyer: null
  });
  assert.equal(result.valid, false);
  assert.ok(result.missing_fields.includes("primary_reference_number"));
  assert.ok(result.missing_fields.includes("shipper_or_seller_or_consignee_or_buyer"));
});
