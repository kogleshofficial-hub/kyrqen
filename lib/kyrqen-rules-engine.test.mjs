import assert from "node:assert/strict";
import test from "node:test";
import { analyzeFreightPacket, KYRQEN_RULE_CATALOG } from "./kyrqen-rules-engine.ts";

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


test("ignores company names and loose labels that are not strict ISO 6346 tokens", () => {
  const result = analyzeFreightPacket([
    document("bl", "Combined_BOL_Shipping_Doc_and_Commercial_Invoice_Test.pdf", "bill_of_lading", [
      "MALAYSIA PRECISION ELECTRONICS SDN. BHD.",
      "CONTAINER",
      "LINE",
      "CONTAINER NO: MALAYSIA",
      "CONTAINER NO: PRECISION",
      "CONTAINER NO: MSKU123",
      "SHIPPER: MALAYSIA PRECISION ELECTRONICS SDN. BHD."
    ])
  ]);
  assert.equal(result.flags.some((item) => item.code === "CONTAINER_FORMAT"), false);
  assert.equal(result.flags.some((item) => item.code === "CONTAINER_CHECK_DIGIT"), false);
});

test("catches PMCU4829104 once and keeps every page and line citation", () => {
  const source = {
    id: "bol",
    fileName: "Combined_BOL_Shipping_Doc_and_Commercial_Invoice_Test.pdf",
    kind: "bill_of_lading",
    pages: [
      {
        pageNumber: 1,
        width: 612,
        height: 792,
        lines: [
          { text: "MALAYSIA PRECISION ELECTRONICS SDN. BHD.", lineNumber: 4, y: 90 },
          { text: "CONTAINER NO: PMCU4829104", lineNumber: 18, y: 350 },
          { text: "CONTAINER NO: PMCU4829104", lineNumber: 21, y: 410 }
        ]
      },
      {
        pageNumber: 2,
        width: 612,
        height: 792,
        lines: [
          { text: "CONTAINER: PMCU 482910 4", lineNumber: 7, y: 150 },
          { text: "SHIPPER: MALAYSIA PRECISION ELECTRONICS SDN. BHD.", lineNumber: 10, y: 210 }
        ]
      }
    ]
  };
  const result = analyzeFreightPacket([source]);
  const containerFlags = result.flags.filter((item) => item.code === "CONTAINER_CHECK_DIGIT");
  assert.equal(containerFlags.length, 1);
  assert.match(containerFlags[0].message, /PMCU4829104 has supplied digit 4; ISO 6346 calculates 6/);
  assert.deepEqual(
    containerFlags[0].evidence.map((item) => [item.pageNumber, item.lineNumber]),
    [[1, 18], [1, 21], [2, 7]]
  );
  assert.equal(result.flags.some((item) => item.code === "CONTAINER_FORMAT"), false);
});

test("does not label normal names from the multi-document shipping test bundle as container formats", () => {
  const result = analyzeFreightPacket([
    document("bl", "kyrqen_shipping_document_test_bundle.pdf", "bill_of_lading", [
      "Meridian Components Sdn. Bhd.",
      "Northstar Retail Systems Pte. Ltd.",
      "Container No. MSCU1234567",
      "Port of Tanjung Pelepas, Malaysia",
      "Freight terms: Freight Prepaid"
    ]),
    document("invoice", "kyrqen_shipping_document_test_bundle.pdf", "commercial_invoice", [
      "Meridian Components Sdn. Bhd.",
      "Northstar Retail Systems Pte. Ltd.",
      "MALAYSIA PRECISION ELECTRONICS SDN. BHD.",
      "Country of origin: Malaysia",
      "Container",
      "LINE"
    ])
  ]);
  assert.equal(result.flags.some((item) => item.code === "CONTAINER_FORMAT"), false);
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


test("adds carrier invoice variances only for one exact quote and billed line in the same currency", () => {
  const result = analyzeFreightPacket([
    document("quote", "carrier-quote.pdf", "other", [
      "BOOKING REF: GLOBAL-OCEAN-0148",
      "QUOTE OCEAN FREIGHT: USD 1,200.00",
      "QUOTE THC: USD 300.00"
    ]),
    document("invoice", "carrier-invoice.pdf", "other", [
      "BOOKING REF: GLOBAL-OCEAN-0148",
      "BILLED OCEAN FREIGHT: USD 1,300.00",
      "BILLED THC: USD 385.00"
    ])
  ]);
  const flag = result.flags.find((item) => item.code === "CARRIER_CHARGE_VARIANCE" && item.severity === "red");
  assert.ok(flag);
  assert.match(flag.message, /Total potential overage: 185.00 USD/);
  assert.equal(flag.evidence.length, 4);
});

test("does not calculate a carrier overage when quote lines are ambiguous", () => {
  const result = analyzeFreightPacket([
    document("quote", "carrier-quote.pdf", "other", [
      "BOOKING REF: GLOBAL-OCEAN-0148",
      "QUOTE THC: USD 300.00",
      "QUOTE THC: USD 310.00"
    ]),
    document("invoice", "carrier-invoice.pdf", "other", [
      "BOOKING REF: GLOBAL-OCEAN-0148",
      "BILLED THC: USD 385.00"
    ])
  ]);
  const flag = result.flags.find((item) => item.code === "CARRIER_CHARGE_VARIANCE");
  assert.ok(flag);
  assert.equal(flag.severity, "amber");
  assert.match(flag.message, /did not guess/i);
  assert.ok(!result.flags.some((item) => item.severity === "red" && item.code === "CARRIER_CHARGE_VARIANCE"));
});


test("keeps a packet with matching source details and valid check digits clear", () => {
  const result = analyzeFreightPacket([
    document("bl", "bill-of-lading.pdf", "bill_of_lading", [
      "CONTAINER NO: CSQU3054383",
      "GROSS WEIGHT: 18,450 KG",
      "NET WEIGHT: 17,900 KG",
      "SEAL NO: SEAL-123456",
      "PORT OF LOADING: MYPKG",
      "PORT OF DISCHARGE: SGSIN"
    ]),
    document("invoice", "commercial-invoice.pdf", "commercial_invoice", [
      "INVOICE NO: INV-2027-001",
      "120 CTNS",
      "HS CODE: 8507.60"
    ]),
    document("packing", "packing-list.pdf", "packing_list", [
      "INVOICE NO: INV-2027-001",
      "CONTAINER NO: CSQU3054383",
      "GROSS WEIGHT: 18,450 KG",
      "NET WEIGHT: 17,900 KG",
      "SEAL: SEAL-123456",
      "120 CTNS"
    ]),
    document("awb", "master-air-waybill.pdf", "air_waybill", [
      "MASTER AIR WAYBILL",
      "AWB NUMBER: 123-12345675"
    ]),
    document("origin", "certificate-of-origin.pdf", "certificate_of_origin", [
      "INVOICE NO: INV-2027-001",
      "HS CODE: 8507.60"
    ])
  ]);
  assert.equal(result.status, "clear");
  assert.equal(result.flags.length, 0);
});


test("does not compare carrier charges from different booking references", () => {
  const result = analyzeFreightPacket([
    document("quote", "quote-a.pdf", "other", [
      "BOOKING REF: GLOBAL-OCEAN-0148",
      "QUOTE THC: USD 300.00"
    ]),
    document("invoice", "invoice-b.pdf", "other", [
      "BOOKING REF: GLOBAL-OCEAN-0149",
      "BILLED THC: USD 385.00"
    ])
  ]);
  const flag = result.flags.find((item) => item.code === "CARRIER_CHARGE_VARIANCE");
  assert.ok(flag);
  assert.equal(flag.severity, "amber");
  assert.match(flag.message, /same booking reference/i);
  assert.ok(!result.flags.some((item) => item.severity === "red" && item.code === "CARRIER_CHARGE_VARIANCE"));
});

test("holds carrier charge comparisons when the booking reference is missing", () => {
  const result = analyzeFreightPacket([
    document("quote", "quote.pdf", "other", ["QUOTE THC: USD 300.00"]),
    document("invoice", "invoice.pdf", "other", ["BILLED THC: USD 385.00"])
  ]);
  const flag = result.flags.find((item) => item.code === "CARRIER_CHARGE_VARIANCE");
  assert.ok(flag);
  assert.equal(flag.severity, "amber");
  assert.match(flag.title, /booking reference is missing/i);
});
