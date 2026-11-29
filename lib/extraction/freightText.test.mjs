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

test("classifies and extracts a credit note without confusing it with a commercial invoice", () => {
  const text = [
    "CREDIT NOTE",
    "Credit Note Number: CN-2026-0041",
    "Original Invoice Number: INV-2026-0088",
    "Credit Note Reason: Short shipment",
    "Invoice Total: USD 1,250.00",
    "Currency: USD",
    "Shipment Reference: SHP-2408"
  ].join("\\n");
  const result = parseFreightDocumentText(text, "credit-note.pdf");
  assert.equal(result.extraction.document_type, "credit_note");
  assert.equal(result.extraction.credit_note_number, "CN-2026-0041");
  assert.equal(result.extraction.original_invoice_number, "INV-2026-0088");
  assert.equal(result.extraction.credit_note_reason, "Short shipment");
  assert.equal(result.extraction.invoice_total, 1250);
  assert.equal(result.extraction.shipment_reference, "SHP-2408");
});

test("classifies purchase orders and certificates of origin from explicit headings", () => {
  const purchaseOrder = parseFreightDocumentText(
    [
      "PURCHASE ORDER",
      "Purchase Order Number: PO-2026-120",
      "Supplier: Example Export Sdn Bhd",
      "Buyer: Example Import LLC",
      "Payment Terms: Net 30",
      "Grand Total: USD 940.50"
    ].join("\\n"),
    "purchase-order.pdf"
  );
  assert.equal(purchaseOrder.extraction.document_type, "purchase_order");
  assert.equal(purchaseOrder.extraction.purchase_order_number, "PO-2026-120");
  assert.equal(purchaseOrder.extraction.supplier, "Example Export Sdn Bhd");
  assert.equal(purchaseOrder.extraction.buyer, "Example Import LLC");
  assert.equal(purchaseOrder.extraction.invoice_total, 940.5);

  const certificate = parseFreightDocumentText(
    [
      "CERTIFICATE OF ORIGIN",
      "Certificate Number: COO-2026-77",
      "Country of Origin: Malaysia",
      "Origin Criteria: Wholly Obtained"
    ].join("\\n"),
    "origin-certificate.pdf"
  );
  assert.equal(certificate.extraction.document_type, "certificate_of_origin");
  assert.equal(certificate.extraction.certificate_number, "COO-2026-77");
  assert.equal(certificate.extraction.country_of_origin, "Malaysia");
  assert.equal(certificate.extraction.origin_criteria, "Wholly Obtained");
});
