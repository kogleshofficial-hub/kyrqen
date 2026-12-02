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


test("classifies a consignment note from its heading", () => {
  const result = parseFreightDocumentText([
    "CONSIGNMENT NOTE",
    "Shipment Reference: CN-4455",
    "Shipper: Example Export Sdn Bhd",
    "Consignee: Example Import Sdn Bhd",
    "Port of Loading: Nilai",
    "Port of Discharge: Port Klang"
  ].join("\n"), "consignment-note.pdf");
  assert.equal(result.extraction.document_type, "consignment_note");
  assert.equal(result.extraction.shipper, "Example Export Sdn Bhd");
  assert.equal(result.extraction.consignee, "Example Import Sdn Bhd");
});

test("classifies a delivery order from its heading", () => {
  const result = parseFreightDocumentText("DELIVERY ORDER\nShipment Reference: DO-7788", "release.pdf");
  assert.equal(result.extraction.document_type, "delivery_order");
});

test("classifies an air waybill from its heading", () => {
  const result = parseFreightDocumentText("AIR WAYBILL\nShipment Reference: 123-45678901", "air.pdf");
  assert.equal(result.extraction.document_type, "air_waybill");
});


test("classifies a credit note filename as a supporting trade record", () => {
  const result = parseFreightDocumentText("Supplier: Example Export Sdn Bhd", "credit-note-2026-010.pdf");
  assert.equal(result.extraction.document_type, "other");
  assert.equal(result.extraction.classification_source, "file_name");
});


test("classifies a Certificate of Origin from its heading or filename", () => {
  const heading = parseFreightDocumentText([
    "CERTIFICATE OF ORIGIN",
    "Certificate Number: CO-2026-0041",
    "Country of Origin: Malaysia",
    "Manufacturer: Example Export Sdn Bhd"
  ].join("\n"), "origin-document.pdf");
  assert.equal(heading.extraction.document_type, "certificate_of_origin");
  assert.equal(heading.extraction.classification_source, "document_heading");

  const filename = parseFreightDocumentText(
    "Manufacturer: Example Export Sdn Bhd",
    "certificate-of-origin-2026.pdf"
  );
  assert.equal(filename.extraction.document_type, "certificate_of_origin");
  assert.equal(filename.extraction.classification_source, "file_name");
});
