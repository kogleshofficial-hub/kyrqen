import assert from "node:assert/strict";
import test from "node:test";
import { parseTradeDocumentFields } from "./tradeDocumentParser.ts";

test("extracts commercial invoice identifiers, dates and labelled totals with source evidence", () => {
  const result = parseTradeDocumentFields([
    "COMMERCIAL INVOICE",
    "Invoice Number: INV-2026-884",
    "Invoice Date: 29 November 2026",
    "Due Date: 29 December 2026",
    "Subtotal: USD 10,000.00",
    "SST Amount: USD 800.00",
    "SST Rate: 8%",
    "Invoice Total: USD 10,800.00",
    "Payment Terms: NET 30"
  ].join("\n"));

  assert.equal(result.document_specific_fields.invoice_number, "INV-2026-884");
  assert.equal(result.document_specific_fields.invoice_date, "29 November 2026");
  assert.equal(result.document_specific_fields.due_date, "29 December 2026");
  assert.equal(result.document_specific_fields.subtotal_amount, "USD 10,000.00");
  assert.equal(result.document_specific_fields.tax_amount, "USD 800.00");
  assert.equal(result.document_specific_fields.tax_rate, "8%");
  assert.equal(result.document_specific_fields.invoice_total, "USD 10,800.00");
  assert.equal(result.document_specific_fields.payment_terms, "NET 30");
  assert.equal(result.fieldEvidence.invoice_number.line_number, 2);
});

test("classifies and extracts credit-note references without treating them as shipment references", () => {
  const result = parseTradeDocumentFields([
    "CREDIT NOTE",
    "Credit Note No: CN-2026-010",
    "Credit Note Date: 29 November 2026",
    "Original Invoice Number: INV-2026-884",
    "Reason for Credit: Freight overcharge",
    "Total Credit: MYR 450.00"
  ].join("\n"));

  assert.equal(result.document_specific_fields.document_subtype, "credit_note");
  assert.equal(result.document_specific_fields.credit_note_number, "CN-2026-010");
  assert.equal(result.document_specific_fields.original_invoice_number, "INV-2026-884");
  assert.equal(result.document_specific_fields.credit_reason, "Freight overcharge");
  assert.equal(result.document_specific_fields.credited_total, "MYR 450.00");
  assert.equal(result.document_specific_fields.invoice_number, null);
});

test("extracts purchase order and consignment note identifiers", () => {
  const result = parseTradeDocumentFields([
    "PURCHASE ORDER",
    "PO Number: PO-7788",
    "Order Date: 2026-11-28",
    "Supplier: Example Export Sdn Bhd",
    "Buyer: Example Import Sdn Bhd",
    "Consignment Note Number: CN-4455"
  ].join("\n"));

  assert.equal(result.document_specific_fields.document_subtype, "purchase_order");
  assert.equal(result.document_specific_fields.purchase_order_number, "PO-7788");
  assert.equal(result.document_specific_fields.order_date, "2026-11-28");
  assert.equal(result.document_specific_fields.supplier_name, "Example Export Sdn Bhd");
  assert.equal(result.document_specific_fields.buyer_name, "Example Import Sdn Bhd");
  assert.equal(result.document_specific_fields.consignment_note_number, "CN-4455");
});


test("recognizes a supporting trade document from a filename when no heading is present", () => {
  const result = parseTradeDocumentFields(
    "Supplier: Example Export Sdn Bhd\\nBuyer: Example Import Sdn Bhd",
    "credit-note-2026-010.pdf"
  );
  assert.equal(result.document_specific_fields.document_subtype, "credit_note");
  assert.equal(result.fieldEvidence.document_subtype.method, "file_name");
});


test("keeps Master AWB numbers separate from forwarder-issued House AWB references", () => {
  const result = parseTradeDocumentFields([
    "AIR WAYBILL",
    "Master Air Waybill Number: 020-12345675",
    "House Air Waybill Number: HAWB-KUL-7788",
    "Flight Number: MH123"
  ].join("\n"));

  assert.equal(result.document_specific_fields.master_air_waybill_number, "020-12345675");
  assert.equal(result.document_specific_fields.air_waybill_number, null);
  assert.equal(result.document_specific_fields.house_air_waybill_number, "HAWB-KUL-7788");
  assert.equal(result.document_specific_fields.flight_number, "MH123");
  assert.equal(result.fieldEvidence.master_air_waybill_number.line_number, 2);
});


test("extracts common Malaysian tax-invoice labels with source evidence", () => {
  const result = parseTradeDocumentFields([
    "COMMERCIAL INVOICE",
    "Tax Invoice ID: MY-TAX-204",
    "Tarikh Invois: 28 Disember 2026",
    "Nama Pembekal: Kuala Lumpur Components Sdn Bhd",
    "Bill To: Singapore Distribution Pte Ltd",
    "Jumlah Kecil: MYR 1,000.00",
    "Jumlah SST: MYR 80.00",
    "Kadar SST: 8%",
    "Jumlah Invois: MYR 1,080.00"
  ].join("\n"));

  assert.equal(result.document_specific_fields.invoice_number, "MY-TAX-204");
  assert.equal(result.document_specific_fields.invoice_date, "28 Disember 2026");
  assert.equal(result.document_specific_fields.supplier_name, "Kuala Lumpur Components Sdn Bhd");
  assert.equal(result.document_specific_fields.buyer_name, "Singapore Distribution Pte Ltd");
  assert.equal(result.document_specific_fields.subtotal_amount, "MYR 1,000.00");
  assert.equal(result.document_specific_fields.tax_amount, "MYR 80.00");
  assert.equal(result.document_specific_fields.tax_rate, "8%");
  assert.equal(result.document_specific_fields.invoice_total, "MYR 1,080.00");
  assert.equal(result.fieldEvidence.invoice_total.matched_label, "Jumlah Invois");
  assert.equal(result.fieldEvidence.invoice_total.line_number, 9);
});

test("extracts road consignment references and delivery details from common label variants", () => {
  const result = parseTradeDocumentFields([
    "ROAD CONSIGNMENT NOTE",
    "Consignment Ref: CN-MY-009",
    "Pick Up From: Nilai, Negeri Sembilan",
    "Delivery Location: Port Klang, Selangor",
    "Vehicle Registration No: NDE 2048",
    "Driver's Name: Ahmad",
    "Tarikh Penghantaran: 30 Disember 2026"
  ].join("\n"));

  assert.equal(result.document_specific_fields.consignment_note_number, "CN-MY-009");
  assert.equal(result.document_specific_fields.pickup_address, "Nilai, Negeri Sembilan");
  assert.equal(result.document_specific_fields.delivery_address, "Port Klang, Selangor");
  assert.equal(result.document_specific_fields.vehicle_registration, "NDE 2048");
  assert.equal(result.document_specific_fields.driver_name, "Ahmad");
  assert.equal(result.document_specific_fields.delivery_date, "30 Disember 2026");
  assert.equal(result.fieldEvidence.consignment_note_number.line_number, 2);
});

test("does not confuse a credit note reference with a consignment note reference", () => {
  const result = parseTradeDocumentFields([
    "CREDIT NOTE",
    "Credit Note No: CR-2026-18",
    "Original Invoice No: INV-2026-884",
    "Total Credit: MYR 450.00"
  ].join("\n"));

  assert.equal(result.document_specific_fields.credit_note_number, "CR-2026-18");
  assert.equal(result.document_specific_fields.original_invoice_number, "INV-2026-884");
  assert.equal(result.document_specific_fields.consignment_note_number, null);
});
