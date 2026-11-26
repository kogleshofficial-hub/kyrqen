import assert from "node:assert/strict";
import test from "node:test";
import { parseFreightDocumentText } from "./freightText.ts";

test("classifies commercial invoices and normalizes invoice reference, total and currency", () => {
  const result = parseFreightDocumentText([
    "COMMERCIAL INVOICE",
    "Invoice Number: INV-2026-884",
    "Seller / Exporter: Aero Components Sdn Bhd",
    "Buyer / Importer: Northstar Labs",
    "Invoice Total: USD 142,800.00",
    "Currency: USD",
    "HS Code: 8542.31.00"
  ].join("\n"), "invoice.pdf");

  assert.equal(result.extraction.document_type, "commercial_invoice");
  assert.equal(result.extraction.invoice_number, "INV-2026-884");
  assert.equal(result.extraction.tracking_reference, "INV-2026-884");
  assert.equal(result.extraction.total_value, 142800);
  assert.equal(result.extraction.currency, "USD");
  assert.equal(result.extraction.declared_value, 142800);
  assert.equal(result.extraction.declared_currency, "USD");
  assert.deepEqual(result.extraction.line_items, []);
  assert.ok(result.extraction.review_flags.some((flag) => flag.field === "line_items"));
});

test("classifies proforma invoices separately while keeping the canonical invoice type", () => {
  const result = parseFreightDocumentText([
    "PROFORMA INVOICE",
    "Proforma Invoice No: PI-0042",
    "Total Amount: EUR 1,250.00",
    "Currency: EUR"
  ].join("\n"), "proforma.pdf");

  assert.equal(result.extraction.document_type, "commercial_invoice");
  assert.equal(result.extraction.invoice_kind, "proforma");
  assert.equal(result.extraction.invoice_number, "PI-0042");
  assert.equal(result.extraction.tracking_reference, "PI-0042");
  assert.equal(result.extraction.currency, "EUR");
});

test("classifies an air waybill and maps departure and destination airports", () => {
  const result = parseFreightDocumentText([
    "AIR WAYBILL",
    "AWB Number: 999-12345675",
    "Shipper: Export House",
    "Consignee: Import House",
    "Airport of Departure: Kuala Lumpur International Airport",
    "Airport of Destination: Sydney Airport"
  ].join("\n"), "air-cargo.pdf");

  assert.equal(result.extraction.document_type, "consignment_note");
  assert.equal(result.extraction.consignment_note_kind, "air_waybill");
  assert.equal(result.extraction.tracking_number, "999-12345675");
  assert.equal(result.extraction.tracking_reference, "999-12345675");
  assert.equal(result.extraction.origin, "Kuala Lumpur International Airport");
  assert.equal(result.extraction.destination, "Sydney Airport");
  assert.deepEqual(result.extraction.container_numbers, []);
  assert.deepEqual(result.invalidContainerNumbers, []);
});

test("classifies CMR road consignment notes without requiring container numbers", () => {
  const result = parseFreightDocumentText([
    "CMR",
    "CMR No: CMR-MY-2026-008",
    "Consignor: Export House",
    "Consignee: Import House",
    "Place of Taking Over: Nilai, Malaysia",
    "Place of Delivery: Singapore"
  ].join("\n"), "cmr.pdf");

  assert.equal(result.extraction.document_type, "consignment_note");
  assert.equal(result.extraction.consignment_note_kind, "cmr");
  assert.equal(result.extraction.tracking_reference, "CMR-MY-2026-008");
  assert.equal(result.extraction.origin, "Nilai, Malaysia");
  assert.equal(result.extraction.destination, "Singapore");
  assert.deepEqual(result.extraction.container_numbers, []);
  assert.deepEqual(result.invalidContainerNumbers, []);
});

test("classifies road waybills from headings and accepts CN numbers", () => {
  const result = parseFreightDocumentText([
    "ROAD WAYBILL",
    "CN No: CN-2026-1044",
    "Consignor: Seller",
    "Consignee: Buyer",
    "Origin: Johor Bahru",
    "Destination: Bangkok"
  ].join("\n"), "road-waybill.pdf");

  assert.equal(result.extraction.document_type, "consignment_note");
  assert.equal(result.extraction.consignment_note_kind, "road_waybill");
  assert.equal(result.extraction.tracking_reference, "CN-2026-1044");
  assert.equal(result.extraction.origin, "Johor Bahru");
  assert.equal(result.extraction.destination, "Bangkok");
  assert.deepEqual(result.extraction.container_numbers, []);
});

test("classifies courier waybill filenames when the document heading is absent", () => {
  const result = parseFreightDocumentText(
    "Waybill No: CW-845029\nShipper: Seller\nConsignee: Buyer",
    "courier-waybill.pdf"
  );

  assert.equal(result.extraction.document_type, "consignment_note");
  assert.equal(result.extraction.classification_source, "file_name");
  assert.equal(result.extraction.tracking_reference, "CW-845029");
});

test("maps B/L numbers to the unified tracking reference without changing legacy B/L fields", () => {
  const result = parseFreightDocumentText([
    "BILL OF LADING",
    "Master B/L No: MAEU9284710",
    "House B/L No: HBL-MY-104"
  ].join("\n"), "ocean-bill.pdf");

  assert.equal(result.extraction.document_type, "bill_of_lading");
  assert.equal(result.extraction.bill_of_lading_number, "MAEU9284710");
  assert.equal(result.extraction.house_bill_of_lading_number, "HBL-MY-104");
  assert.equal(result.extraction.tracking_reference, "MAEU9284710");
});
