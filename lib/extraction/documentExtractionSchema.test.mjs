
import assert from "node:assert/strict";
import test from "node:test";
import {
  ShipmentExtractionSchema,
  InvoiceLineItemSchema
} from "./documentExtractionSchema.ts";

const base = {
  document_type: "commercial_invoice",
  classification_source: "ai_model",
  shipment_reference: "INV-2026-004",
  bill_of_lading_number: null,
  house_bill_of_lading_number: null,
  invoice_number: "INV-2026-004",
  invoice_kind: "proforma",
  consignment_note_kind: null,
  tracking_reference: "INV-2026-004",
  booking_reference: null,
  tracking_number: null,
  carrier: null,
  scac: null,
  vessel_or_flight_number: null,
  shipper: "Exporter Ltd",
  consignee: "Importer Ltd",
  notify_party: null,
  origin: "Port Klang",
  destination: "Sydney",
  origin_port: "Port Klang",
  destination_port: "Sydney",
  origin_unlocode: null,
  destination_unlocode: null,
  container_numbers: [],
  gross_weight: null,
  weight_unit: null,
  net_weight: null,
  net_weight_unit: null,
  package_count: null,
  package_unit: null,
  measurement_cbm: null,
  incoterms: null,
  trade_terms: null,
  freight_payment_terms: null,
  declared_value: 1250,
  declared_currency: "EUR",
  total_value: 1250,
  currency: "EUR",
  hs_codes: [],
  cargo_description: null,
  line_items: [{
    description: "Electronic components",
    hs_code: "85423100",
    quantity: 50,
    quantity_unit: "pcs",
    unit_price: 25,
    line_total: 1250,
    currency: "EUR"
  }],
  low_confidence_fields: [],
  review_flags: []
};

test("validates a complete invoice extraction including line items", () => {
  const parsed = ShipmentExtractionSchema.parse(base);
  assert.equal(parsed.document_type, "commercial_invoice");
  assert.equal(parsed.line_items[0]?.hs_code, "85423100");
  assert.equal(parsed.total_value, 1250);
  assert.equal(parsed.currency, "EUR");
});

test("accepts consignment notes with an empty container list", () => {
  const parsed = ShipmentExtractionSchema.parse({
    ...base,
    document_type: "consignment_note",
    invoice_number: null,
    invoice_kind: null,
    tracking_reference: "AWB-001",
    shipment_reference: "AWB-001",
    invoice_number: null,
    line_items: [],
    total_value: null,
    currency: null,
    declared_value: null,
    declared_currency: null,
    consignment_note_kind: "air_waybill"
  });
  assert.equal(parsed.document_type, "consignment_note");
  assert.deepEqual(parsed.container_numbers, []);
});

test("rejects incomplete line-item objects rather than silently filling fields", () => {
  const result = InvoiceLineItemSchema.safeParse({
    description: "Parts",
    quantity: 2
  });
  assert.equal(result.success, false);
});
