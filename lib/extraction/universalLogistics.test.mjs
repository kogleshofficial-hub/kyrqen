import assert from "node:assert/strict";
import test from "node:test";
import {
  extractUniversalLogisticsSupplement,
  toLogisticsFieldValues
} from "./universalLogistics.ts";

test("classifies a road consignment note and extracts its CN reference", () => {
  const text = [
    "CONSIGNMENT NOTE",
    "CN No.: CN-2026-001",
    "Mode of Transport: Road",
    "Shipper: Nilai Export Sdn Bhd",
    "Consignee: Penang Receiver Sdn Bhd",
    "Vehicle Plate: NDA 1234",
    "Driver Name: Ahmad Bin Ali",
    "Origin: Nilai, Malaysia",
    "Destination: Penang, Malaysia",
    "Gross Weight: 1.5 MT"
  ].join("\n");
  const supplement = extractUniversalLogisticsSupplement({}, text, "cn-2026-001.pdf");
  assert.equal(supplement.document_type, "consignment_note");
  assert.equal(supplement.primary_reference_number, "CN-2026-001");
  assert.equal(supplement.transport_mode, "road");
  assert.equal(supplement.vehicle_plate_number, "NDA 1234");
  assert.equal(supplement.driver_name, "Ahmad Bin Ali");
});

test("classifies a delivery order and maps its reference", () => {
  const supplement = extractUniversalLogisticsSupplement(
    {},
    "DELIVERY ORDER\nDO No.: DO-7771\nOrigin: Port Klang\nDestination: Shah Alam",
    "delivery-order.pdf"
  );
  assert.equal(supplement.document_type, "delivery_order");
  assert.equal(supplement.primary_reference_number, "DO-7771");
});

test("classifies a commercial invoice and does not treat its amount as a reference", () => {
  const supplement = extractUniversalLogisticsSupplement(
    { declared_value: 1200, declared_currency: "MYR" },
    "COMMERCIAL INVOICE\nInvoice No.: INV-0042\nTotal Amount: MYR 1,200.00",
    "invoice.pdf"
  );
  assert.equal(supplement.document_type, "commercial_invoice");
  assert.equal(supplement.primary_reference_number, "INV-0042");
});

test("classifies an air waybill and selects the AWB number", () => {
  const supplement = extractUniversalLogisticsSupplement(
    {},
    "AIR WAYBILL\nAWB No.: 232-12345675\nFlight No: MH123",
    "air-waybill.pdf"
  );
  assert.equal(supplement.document_type, "air_waybill");
  assert.equal(supplement.primary_reference_number, "232-12345675");
  assert.equal(supplement.transport_mode, "air");
});

test("classifies customs K1 and extracts the customs declaration reference", () => {
  const supplement = extractUniversalLogisticsSupplement(
    {},
    "CUSTOMS FORM K1\nCustoms Ref: K1-99821",
    "customs.pdf"
  );
  assert.equal(supplement.document_type, "customs_declaration");
  assert.equal(supplement.primary_reference_number, "K1-99821");
});

test("maps legacy extraction fields to normalized canonical logistics values", () => {
  const supplement = {
    document_type: "consignment_note" as const,
    primary_reference_number: "CN-01",
    transport_mode: "road" as const,
    vehicle_plate_number: "NDA 1234",
    driver_name: "Ahmad"
  };
  const values = toLogisticsFieldValues({
    shipper: "Exporter Sdn Bhd",
    consignee: "Receiver Sdn Bhd",
    origin_port: "Nilai",
    destination_port: "Port Klang",
    vessel_or_flight_number: null,
    gross_weight: 1500,
    weight_unit: "kg",
    package_count: 12,
    declared_value: null,
    declared_currency: null,
    container_numbers: []
  }, supplement);

  assert.equal(values.primary_reference_number, "CN-01");
  assert.equal(values.shipper_or_seller, "Exporter Sdn Bhd");
  assert.equal(values.consignee_or_buyer, "Receiver Sdn Bhd");
  assert.equal(values.gross_weight_kg, 1500);
  assert.equal(values.vehicle_plate_number, "NDA 1234");
});

test("normalizes metric tonnes to kilograms without inventing a unit", () => {
  const supplement = {
    document_type: "packing_list" as const,
    primary_reference_number: "PL-01",
    transport_mode: "unknown" as const,
    vehicle_plate_number: null,
    driver_name: null
  };
  const tonne = toLogisticsFieldValues({
    gross_weight: 1.25,
    weight_unit: "mt",
    container_numbers: []
  }, supplement);
  const unspecified = toLogisticsFieldValues({
    gross_weight: 1.25,
    weight_unit: null,
    container_numbers: []
  }, supplement);
  assert.equal(tonne.gross_weight_kg, 1250);
  assert.equal(unspecified.gross_weight_kg, null);
});
