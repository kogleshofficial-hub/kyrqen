import assert from "node:assert/strict";
import test from "node:test";
import { analyzeFreightPacket, inferDocumentKind, KYRQEN_RULE_CATALOG } from "./kyrqen-rules-engine.ts";
import { buildCarrierInvoiceSampleAudit, extractFreightPacketFields, groupFreightDocumentsByReference } from "./kyrqen-engine.ts";

function document(id, fileName, kind, lines) {
  return {
    id,
    fileName,
    kind,
    pages: [{
      pageNumber: 1,
      width: 612,
      height: 792,
      lines: lines.map((text, index) => ({
        text,
        lineNumber: index + 1,
        y: 40 + index * 18
      }))
    }]
  };
}

test("publishes 25 active deterministic rule definitions", () => {
  assert.equal(KYRQEN_RULE_CATALOG.length, 25);
});

test("flags ISO 6346 container check digit with page and line evidence and carrier-risk note", () => {
  const result = analyzeFreightPacket([
    document("bl", "bill-of-lading.pdf", "bill_of_lading", ["CONTAINER NO: MSKU9048215"])
  ]);
  const flag = result.flags.find((item) => item.code === "CONTAINER_CHECK_DIGIT");
  assert.ok(flag);
  assert.equal(flag.severity, "red");
  assert.equal(flag.evidence[0].pageNumber, 1);
  assert.equal(flag.evidence[0].lineNumber, 1);
  assert.equal(flag.risk.basis, "carrier_amendment");
});

test("validates Master AWB Mod-7 digits separately from the airline prefix", () => {
  const result = analyzeFreightPacket([
    document("awb", "master-awb.pdf", "air_waybill", ["MASTER AWB: 123-12345678"])
  ]);
  const flag = result.flags.find((item) => item.code === "AWB_MOD7");
  assert.ok(flag);
  assert.match(flag.message, /Mod-7/i);
});

test("flags net weight greater than gross after KG/LB/MT conversion", () => {
  const result = analyzeFreightPacket([
    document("pl", "packing-list.pdf", "packing_list", [
      "GROSS WEIGHT: 1 MT",
      "NET WEIGHT: 2 MT"
    ])
  ]);
  assert.ok(result.flags.some((item) => item.code === "NET_GROSS" && item.severity === "red"));
});

test("flags cross-document gross-weight differences", () => {
  const result = analyzeFreightPacket([
    document("bl", "bill-of-lading.pdf", "bill_of_lading", ["GROSS WEIGHT: 18,450 KG"]),
    document("pl", "packing-list.pdf", "packing_list", ["GROSS WEIGHT: 18,570 KG"])
  ]);
  assert.ok(result.flags.some((item) => item.code === "CROSS_DOCUMENT_GROSS"));
});

test("reconciles VGM against gross cargo plus container tare with the max 5 percent or 500 KG screen", () => {
  const result = analyzeFreightPacket([
    document("bl", "bill-of-lading.pdf", "bill_of_lading", [
      "GROSS WEIGHT: 10,000 KG",
      "TARE WEIGHT: 2,000 KG",
      "VERIFIED GROSS MASS: 20,000 KG"
    ])
  ]);
  assert.ok(result.flags.some((item) => item.code === "VGM_RECONCILIATION"));
});

test("flags inconsistent seal numbers across source documents", () => {
  const result = analyzeFreightPacket([
    document("bl", "bill-of-lading.pdf", "bill_of_lading", ["SEAL NO: ABCD-123456"]),
    document("pl", "packing-list.pdf", "packing_list", ["SEAL: WXYZ-987654"])
  ]);
  assert.ok(result.flags.some((item) => item.code === "SEAL_CROSS_DOCUMENT" && item.severity === "red"));
});

test("flags carton and pallet units when no palletization breakdown is supplied", () => {
  const result = analyzeFreightPacket([
    document("inv", "commercial-invoice.pdf", "commercial_invoice", ["120 CTNS"]),
    document("pl", "packing-list.pdf", "packing_list", ["10 PLTS"])
  ]);
  assert.ok(result.flags.some((item) => item.code === "PACKAGE_UNIT"));
});

test("flags possible Incoterm and freight wording conflict as an operator review prompt", () => {
  const result = analyzeFreightPacket([
    document("bl", "bill-of-lading.pdf", "bill_of_lading", [
      "INCOTERMS 2020: FOB PORT KLANG",
      "FREIGHT PREPAID"
    ])
  ]);
  const flag = result.flags.find((item) => item.code === "INCOTERM_FREIGHT_PAIR");
  assert.ok(flag);
  assert.match(flag.message, /not a legal determination/i);
});

test("checks UN/LOCODE syntax and identical route endpoints without claiming live registry membership", () => {
  const result = analyzeFreightPacket([
    document("bl", "bill-of-lading.pdf", "bill_of_lading", [
      "PORT OF LOADING: MYPKG",
      "PORT OF DISCHARGE: MYPKG"
    ])
  ]);
  assert.ok(result.flags.some((item) => item.code === "ROUTE_SANITY"));
  assert.ok(result.limitations.some((item) => item.includes("UNECE")));
});

test("flags impossible shipped-on-board chronology", () => {
  const result = analyzeFreightPacket([
    document("pl", "packing-list.pdf", "packing_list", ["PACKING LIST DATE: 2026-04-12"]),
    document("bl", "bill-of-lading.pdf", "bill_of_lading", ["SHIPPED ON BOARD DATE: 2026-04-10"])
  ]);
  assert.ok(result.flags.some((item) => item.code === "DATE_CHRONOLOGY"));
});

test("dangerous-goods indicators prompt human review and missing supporting-document reference", () => {
  const result = analyzeFreightPacket([
    document("inv", "commercial-invoice.pdf", "commercial_invoice", ["CARGO DESCRIPTION: lithium battery packs"])
  ]);
  assert.ok(result.flags.some((item) => item.code === "DG_KEYWORD"));
  assert.ok(result.flags.some((item) => item.code === "DG_SUPPORTING_DOC"));
});

test("compares HS code bases and invoice references with cited source lines", () => {
  const result = analyzeFreightPacket([
    document("invoice", "commercial-invoice.pdf", "commercial_invoice", [
      "INVOICE NO: INV-2026-004",
      "HS CODE: 8507.60"
    ]),
    document("co", "certificate-of-origin.pdf", "certificate_of_origin", [
      "INVOICE NO: INV-2026-005",
      "HS CODE: 8504.40"
    ])
  ]);
  assert.ok(result.flags.some((item) => item.code === "HS_CROSS_DOCUMENT"));
  assert.ok(result.flags.some((item) => item.code === "INVOICE_REFERENCE"));
});

test("every generated flag includes a non-empty evidence citation and risk note", () => {
  const result = analyzeFreightPacket([
    document("bl", "bill-of-lading.pdf", "bill_of_lading", [
      "CONTAINER NO: MSKU9048215",
      "GROSS WEIGHT: 18,450 KG",
      "FREIGHT PREPAID",
      "INCOTERMS 2020: FOB PORT KLANG"
    ]),
    document("pl", "packing-list.pdf", "packing_list", [
      "GROSS WEIGHT: 18,570 KG",
      "SEAL: WXYZ-987654",
      "100 CTNS"
    ])
  ]);
  assert.ok(result.flags.length > 0);
  for (const flag of result.flags) {
    assert.ok(flag.evidence.length > 0);
    assert.ok(flag.evidence.every((item) => item.pageNumber > 0 && item.lineNumber > 0 && item.sourceLine.length > 0));
    assert.ok(flag.risk.label.length > 0);
  }
});


test("flags an unsupported Incoterm code only when it is explicitly labelled", () => {
  const result = analyzeFreightPacket([
    document("invoice", "commercial-invoice.pdf", "commercial_invoice", [
      "INCOTERMS 2020: FOO SHANGHAI"
    ])
  ]);
  const flag = result.flags.find((item) => item.code === "INCOTERM_CODE");
  assert.ok(flag);
  assert.match(flag.message, /FOO/);
});


test("flags malformed labelled container identifiers instead of silently skipping them", () => {
  const result = analyzeFreightPacket([
    document("bl", "bill-of-lading.pdf", "bill_of_lading", [
      "CONTAINER NO: MSKU123"
    ])
  ]);
  assert.ok(result.flags.some((item) => item.code === "CONTAINER_FORMAT"));
});

test("flags malformed labelled Master AWB numbers for format review", () => {
  const result = analyzeFreightPacket([
    document("awb", "master-air-waybill.pdf", "air_waybill", [
      "MASTER AWB NO: 123-4567"
    ])
  ]);
  assert.ok(result.flags.some((item) => item.code === "AWB_FORMAT"));
});

test("flags short extracted seal values for manual source confirmation", () => {
  const result = analyzeFreightPacket([
    document("bl", "bill-of-lading.pdf", "bill_of_lading", [
      "SEAL NO: ABC"
    ])
  ]);
  assert.ok(result.flags.some((item) => item.code === "SEAL_EXTRACTION"));
});


test("flags an on-board date that predates the invoice date", () => {
  const result = analyzeFreightPacket([
    document("invoice", "commercial-invoice.pdf", "commercial_invoice", [
      "INVOICE DATE: 2026-08-12"
    ]),
    document("bl", "bill-of-lading.pdf", "bill_of_lading", [
      "SHIPPED ON BOARD DATE: 2026-08-10"
    ])
  ]);
  assert.ok(result.flags.some((item) => item.code === "DATE_CHRONOLOGY"));
});


test("flags differing package counts when documents use the same package unit family", () => {
  const result = analyzeFreightPacket([
    document("invoice", "commercial-invoice.pdf", "commercial_invoice", ["120 CTNS"]),
    document("packing", "packing-list.pdf", "packing_list", ["118 CTNS"])
  ]);
  assert.ok(result.flags.some((item) => item.code === "PACKAGE_COUNT"));
});


test("carrier audit sample shows the exact USD 185 difference across freight and THC", () => {
  const audit = buildCarrierInvoiceSampleAudit();
  assert.equal(audit.summary.potentialOverages, 2);
  assert.equal(audit.comparisons.reduce((sum, item) => sum + (item.varianceAmount ?? 0), 0), 185);
});


test("classifies a document from its printed heading when the file name gives no clue", () => {
  const scanned = document("scan", "attachment-01.pdf", undefined, [
    "COMMERCIAL INVOICE",
    "INVOICE NO: INV-2026-77"
  ]);
  assert.equal(inferDocumentKind(scanned), "commercial_invoice");
});

test("low-confidence OCR lines are held for manual review with source evidence", () => {
  const scanned = document("scan", "scan.pdf", "commercial_invoice", [
    "INVOICE NO: INV-2026-77"
  ]);
  scanned.pages[0].lines[0].confidence = 42;
  const result = analyzeFreightPacket([scanned]);
  const flag = result.flags.find((item) => item.code === "OCR_CONFIDENCE");
  assert.ok(flag);
  assert.equal(flag.severity, "amber");
  assert.equal(flag.title, "Not sure · Check manually");
  assert.equal(flag.evidence[0].pageNumber, 1);
  assert.equal(flag.evidence[0].lineNumber, 1);
});

test("extracts party, route, equipment and weight fields with page and line citations", () => {
  const bill = document("bl", "attachment-a.pdf", undefined, [
    "BILL OF LADING",
    "SHIPPER: Example Export Sdn Bhd",
    "CONSIGNEE: Example Import BV",
    "NOTIFY PARTY: Example Notify Ltd",
    "BOOKING REF: BKG-2026-22",
    "INVOICE NO: INV-2026-22",
    "CONTAINER NO: MSKU6639870",
    "GROSS WEIGHT: 18,570 KG",
    "PORT OF LOADING: MYPKG",
    "PORT OF DISCHARGE: NLRTM"
  ]);
  const invoice = document("inv", "attachment-b.pdf", undefined, [
    "COMMERCIAL INVOICE",
    "BOOKING REF: BKG-2026-22",
    "INVOICE NO: INV-2026-22",
    "HS CODE: 8507.60",
    "120 CTNS"
  ]);
  const fields = extractFreightPacketFields([bill, invoice]);
  assert.ok(fields.some((field) => field.key === "shipper" && field.value === "Example Export Sdn Bhd"));
  assert.ok(fields.some((field) => field.key === "consignee" && field.value === "Example Import BV"));
  assert.ok(fields.some((field) => field.key === "container_number" && field.value === "MSKU6639870"));
  assert.ok(fields.some((field) => field.key === "hs_code" && field.value === "8507.60"));
  const shipper = fields.find((field) => field.key === "shipper");
  assert.equal(shipper.evidence.pageNumber, 1);
  assert.equal(shipper.evidence.lineNumber, 2);
  const bookingGroup = groupFreightDocumentsByReference([bill, invoice]).find((group) => group.reference === "BKG-2026-22");
  assert.equal(bookingGroup.documents.length, 2);
});

test("marks low-confidence extracted values as not sure instead of presenting them as confirmed", () => {
  const scanned = document("scan", "scan.pdf", undefined, ["SHIPPER: Example Export Sdn Bhd"]);
  scanned.pages[0].lines[0].confidence = 58;
  const field = extractFreightPacketFields([scanned]).find((item) => item.key === "shipper");
  assert.equal(field.evidence.manualReview, true);
  assert.equal(field.evidence.ocrConfidence, 58);
});

test("clean sample references and values do not trigger the configured freight flags", () => {
  const result = analyzeFreightPacket([
    document("bl", "BL-0200.pdf", "bill_of_lading", [
      "INVOICE NO: INV-2026-0200",
      "CONTAINER NO: MSKU6639870",
      "GROSS WEIGHT: 18,570 KG",
      "NET WEIGHT: 17,900 KG",
      "SEAL NO: ABCD-123456",
      "INCOTERMS 2020: FOB PORT KLANG",
      "FREIGHT COLLECT",
      "PORT OF LOADING: MYPKG",
      "PORT OF DISCHARGE: NLRTM"
    ]),
    document("invoice", "INV-0200.pdf", "commercial_invoice", [
      "INVOICE NO: INV-2026-0200",
      "120 CTNS",
      "GROSS WEIGHT: 18,570 KG",
      "NET WEIGHT: 17,900 KG",
      "HS CODE: 8507.60"
    ]),
    document("packing", "PL-0200.pdf", "packing_list", [
      "INVOICE NO: INV-2026-0200",
      "120 CTNS",
      "GROSS WEIGHT: 18,570 KG",
      "NET WEIGHT: 17,900 KG",
      "SEAL: ABCD-123456"
    ]),
    document("co", "CO-0200.pdf", "certificate_of_origin", [
      "INVOICE NO: INV-2026-0200",
      "HS CODE: 8507.60"
    ])
  ]);
  assert.equal(result.flags.length, 0);
});
