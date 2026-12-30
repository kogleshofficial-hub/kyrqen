import test from "node:test";
import assert from "node:assert/strict";
import { parseMt700, reviewLetterOfCredit } from "./letterOfCredit.ts";

const approvedDocuments = [
  {
    file_name: "invoice.pdf",
    document_type: "commercial_invoice",
    processing_status: "processed",
    extraction_review_status: "approved",
    extracted_data: {
      shipper: "Acme Export Sdn Bhd",
      consignee: "Example Imports Pte Ltd",
      declared_value: 1000,
      declared_currency: "USD",
      incoterms: "FOB",
      document_specific_fields: {
        supplier_name: "Acme Export Sdn Bhd",
        buyer_name: "Example Imports Pte Ltd",
        invoice_total: "USD 1,000.00"
      }
    }
  },
  {
    file_name: "bill-of-lading.pdf",
    document_type: "bill_of_lading",
    processing_status: "processed",
    extraction_review_status: "approved",
    extracted_data: {
      shipper: "Acme Export Sdn Bhd",
      consignee: "Example Imports Pte Ltd",
      origin_port: "Port Klang",
      destination_port: "Singapore",
      on_board_date: "2026-12-20",
      incoterms: "FOB"
    }
  },
  {
    file_name: "packing-list.pdf",
    document_type: "packing_list",
    processing_status: "processed",
    extraction_review_status: "approved",
    extracted_data: {}
  }
];

const mt700 = `:20:LC-2026-001
:31D:270131SINGAPORE
:32B:USD1000,00
:39A:10/10
:44E:PORT KLANG
:44F:SINGAPORE
:44C:261230
:45A:FOB GOODS AS DESCRIBED IN THE COMMERCIAL INVOICE
:46A:SIGNED COMMERCIAL INVOICE
FULL SET OF BILL OF LADING
PACKING LIST
:50:EXAMPLE IMPORTS PTE LTD
:59:ACME EXPORT SDN BHD
:47A:ALL DOCUMENTS MUST QUOTE THE CREDIT NUMBER`;

test("parses MT700 tags and joins continuation lines", () => {
  const tags = parseMt700(mt700);
  assert.equal(tags["32B"], "USD1000,00");
  assert.match(tags["46A"], /BILL OF LADING/);
  assert.match(tags["46A"], /PACKING LIST/);
});

test("reports matching core fields without treating formatting differences as discrepancies", () => {
  const report = reviewLetterOfCredit(mt700, approvedDocuments);
  assert.equal(report.status, "NO_CONFLICTS_FOUND");
  assert.equal(report.summary.conflicts, 0);
  assert.ok(report.checks.some((item) => item.code === "PORT_OF_LOADING" && item.status === "MATCH"));
  assert.ok(report.checks.some((item) => item.code === "INVOICE_AMOUNT" && item.status === "MATCH"));
});

test("flags a currency conflict", () => {
  const docs = structuredClone(approvedDocuments);
  docs[0].extracted_data.declared_currency = "EUR";
  const report = reviewLetterOfCredit(mt700, docs);
  assert.ok(report.checks.some((item) => item.code === "CURRENCY" && item.status === "CONFLICT"));
  assert.equal(report.status, "CONFLICTS_FOUND");
});

test("applies an explicitly stated amount tolerance", () => {
  const docs = structuredClone(approvedDocuments);
  docs[0].extracted_data.declared_value = 1100;
  docs[0].extracted_data.document_specific_fields.invoice_total = "USD 1,100.00";
  const report = reviewLetterOfCredit(mt700, docs);
  assert.equal(report.checks.find((item) => item.code === "INVOICE_AMOUNT")?.status, "MATCH", JSON.stringify(report.checks));
});

test("flags a shipment after the latest shipment date", () => {
  const docs = structuredClone(approvedDocuments);
  docs[1].extracted_data.on_board_date = "2027-01-02";
  const report = reviewLetterOfCredit(mt700, docs);
  assert.ok(report.checks.some((item) => item.code === "LATEST_SHIPMENT_DATE" && item.status === "CONFLICT"));
});

test("requires an MT700 tag instead of silently producing an empty report", () => {
  assert.throws(() => reviewLetterOfCredit("This is not a tagged SWIFT message", approvedDocuments), /No recognizable MT700 fields/);
});

test("keeps missing or unmapped document requirements in review rather than auto-rejecting", () => {
  const docs = approvedDocuments.filter((doc) => doc.document_type !== "packing_list");
  const report = reviewLetterOfCredit(mt700, docs);
  assert.ok(report.checks.some((item) => item.code === "REQUIRED_DOCUMENTS" && item.status === "REVIEW"));
});

test("accepts option-letter variants for applicant and beneficiary fields", () => {
  const optionMessage = mt700.replace(":50:EXAMPLE IMPORTS PTE LTD", ":50K:EXAMPLE IMPORTS PTE LTD");
  const report = reviewLetterOfCredit(optionMessage, approvedDocuments);
  assert.ok(report.checks.some((item) => item.code === "APPLICANT" && item.status === "MATCH"));
});

test("does not present an incomplete evidence check as no conflicts found", () => {
  const report = reviewLetterOfCredit(":20:ONLY-A-REFERENCE", approvedDocuments);
  assert.equal(report.status, "REVIEW_REQUIRED");
  assert.ok(report.summary.notAssessed > 0);
});

test("recognizes European grouped invoice amount formatting", () => {
  const docs = structuredClone(approvedDocuments);
  docs[0].extracted_data.document_specific_fields.invoice_total = "USD 1.000,00";
  const report = reviewLetterOfCredit(mt700, docs);
  assert.ok(report.checks.some((item) => item.code === "INVOICE_AMOUNT" && item.status === "MATCH"));
});
