import assert from "node:assert/strict";
import test from "node:test";
import { parseFreightDocumentText } from "./freightText.ts";

test("does not turn headings or placeholders into carrier, shipper, or route values", () => {
  const text = [
    "BILL OF LADING",
    "Document set includes the packing list and commercial invoice.",
    "Shipper / Exporter",
    "Carrier & Vessel Details",
    "Vessel: MSC AURORA / VOY. 614W",
    "Port of Loading: Yantian",
    "Port of Discharge: (DESTINATION)",
    "Container No.: MSCU5492817",
    "Incoterms: CIF"
  ].join("\n");

  const result = parseFreightDocumentText(text, "sample_bill_of_lading_kyrqen.pdf");
  assert.equal(result.extraction.document_type, "bill_of_lading");
  assert.equal(result.extraction.classification_source, "document_heading");
  assert.equal(result.extraction.carrier, null);
  assert.equal(result.extraction.shipper, null);
  assert.equal(result.extraction.origin_port, "Yantian");
  assert.equal(result.extraction.destination_port, null);
  assert.equal(result.extraction.vessel_or_flight_number, "MSC AURORA / VOY. 614W");
  assert.deepEqual(result.extraction.container_numbers, ["MSCU5492817"]);
  assert.equal(result.invalidContainerNumbers[0]?.suggestedCorrection, "MSCU5492810");
});

test("uses a file name as a hint only when the document has no clear title heading", () => {
  const result = parseFreightDocumentText(
    "SHIPPER / EXPORTER\nExample Export Sdn Bhd\nCarrier & Vessel Details",
    "sample_bill_of_lading_kyrqen.pdf"
  );

  assert.equal(result.extraction.document_type, "bill_of_lading");
  assert.equal(result.extraction.classification_source, "file_name");
  assert.ok(result.warnings.some((warning) => warning.includes("file name only")));
});

test("extracts explicitly labelled operational fields with evidence", () => {
  const text = [
    "COMMERCIAL INVOICE",
    "Invoice Number: INV-2026-884",
    "HS Code: 8542.31.00",
    "Invoice Total: USD 142,800.00",
    "Currency: USD",
    "Gross Weight: 18,450.00 KGS",
    "Net Weight: 18,200.00 KGS",
    "Number of Packages: 240 CARTONS",
    "Measurement CBM: 38.500 CBM",
    "SCAC Code: MAEU",
    "Origin UN/LOCODE: MYPKG",
    "Destination UN/LOCODE: USLAX",
    "Freight Payment Terms: PREPAID",
    "Incoterms 2020: FOB Port Klang"
  ].join("\n");

  const result = parseFreightDocumentText(text, "invoice.pdf");
  assert.equal(result.extraction.document_type, "commercial_invoice");
  assert.equal(result.extraction.bill_of_lading_number, null);
  assert.equal(result.extraction.hs_codes[0], "85423100");
  assert.equal(result.extraction.declared_value, 142800);
  assert.equal(result.extraction.declared_currency, "USD");
  assert.equal(result.extraction.gross_weight, 18450);
  assert.equal(result.extraction.net_weight, 18200);
  assert.equal(result.extraction.package_count, 240);
  assert.equal(result.extraction.measurement_cbm, 38.5);
  assert.equal(result.extraction.scac, "MAEU");
  assert.equal(result.extraction.origin_unlocode, "MYPKG");
  assert.equal(result.extraction.destination_unlocode, "USLAX");
  assert.equal(result.extraction.freight_payment_terms, "prepaid");
  assert.equal(result.extraction.incoterms, "FOB");
  assert.equal(result.fieldEvidence.gross_weight?.method, "explicit_label");
  assert.equal(result.fieldEvidence.gross_weight?.line_number, 6);
});

test("keeps B/L identifiers separate from generic tracking numbers", () => {
  const result = parseFreightDocumentText(
    [
      "BILL OF LADING",
      "Master B/L No: MAEU9284710",
      "House B/L No: HBL-MY-104",
      "Booking Reference: BK-2026-0088"
    ].join("\n"),
    "ocean-bill.pdf"
  );

  assert.equal(result.extraction.bill_of_lading_number, "MAEU9284710");
  assert.equal(result.extraction.house_bill_of_lading_number, "HBL-MY-104");
  assert.equal(result.extraction.booking_reference, "BK-2026-0088");
  assert.equal(result.extraction.tracking_number, null);
});


test("classifies road consignment notes and delivery orders without requiring containers", () => {
  const consignment = parseFreightDocumentText([
    "CMR",
    "Consignment Note No: CMR-MY-2026-443",
    "Consignor: Example Export Sdn Bhd",
    "Consignee: Example Retail Pty Ltd",
    "Place of Loading: Nilai",
    "Place of Delivery: Port Klang",
    "Vehicle Registration: VBC 1234",
    "Driver Name: Amir Rahman",
    "Number of Packages: 18 PALLETS",
    "Gross Weight: 4,800 KGS"
  ].join("\n"), "cmr-consignment.pdf");

  assert.equal(consignment.extraction.document_type, "consignment_note");
  assert.equal(consignment.extraction.transport_mode, "road");
  assert.equal(consignment.extraction.primary_reference_number, "CMR-MY-2026-443");
  assert.equal(consignment.extraction.vehicle_registration, "VBC 1234");
  assert.equal(consignment.extraction.driver_name, "Amir Rahman");
  assert.equal(consignment.extraction.package_count, 18);
  assert.deepEqual(consignment.extraction.container_numbers, []);

  const delivery = parseFreightDocumentText([
    "DELIVERY ORDER",
    "Delivery Order No: DO-2026-1108",
    "Shipper: Example Logistics",
    "Consignee: Example Receiver",
    "Place of Receipt: Shah Alam",
    "Place of Delivery: Kuala Lumpur"
  ].join("\n"), "delivery-order.pdf");

  assert.equal(delivery.extraction.document_type, "delivery_order");
  assert.equal(delivery.extraction.transport_mode, "road");
  assert.equal(delivery.extraction.primary_reference_number, "DO-2026-1108");
  assert.deepEqual(delivery.extraction.container_numbers, []);
});

test("classifies air waybills and extracts AWB references without treating them as container IDs", () => {
  const result = parseFreightDocumentText([
    "AIR WAYBILL",
    "Air Waybill No: 618-12345675",
    "Shipper: Example Exporter",
    "Consignee: Example Importer",
    "Airport of Departure: Kuala Lumpur",
    "Airport of Destination: Sydney",
    "Flight Number: MH123",
    "Gross Weight: 825 KGS"
  ].join("\n"), "shipment.pdf");

  assert.equal(result.extraction.document_type, "air_waybill");
  assert.equal(result.extraction.transport_mode, "air");
  assert.equal(result.extraction.air_waybill_number, "618-12345675");
  assert.equal(result.extraction.primary_reference_number, "618-12345675");
  assert.deepEqual(result.extraction.container_numbers, []);
});

test("uses a commercial invoice number as the primary document reference", () => {
  const result = parseFreightDocumentText([
    "COMMERCIAL INVOICE",
    "Invoice Number: INV-MY-2026-0088",
    "Shipper: Example Exporter",
    "Consignee: Example Buyer",
    "Invoice Total: USD 18,750.00",
    "Currency: USD"
  ].join("\n"), "export.pdf");

  assert.equal(result.extraction.document_type, "commercial_invoice");
  assert.equal(result.extraction.invoice_number, "INV-MY-2026-0088");
  assert.equal(result.extraction.primary_reference_number, "INV-MY-2026-0088");
  assert.equal(result.extraction.declared_value, 18750);
  assert.equal(result.extraction.declared_currency, "USD");
});
