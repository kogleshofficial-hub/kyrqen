import assert from "node:assert/strict";
import test from "node:test";
import {
  groupPdfTextItemsIntoLines,
  resolvePdfFieldEvidence
} from "./pdfEvidence.ts";

test("groups PDF text fragments into positioned lines", () => {
  const lines = groupPdfTextItemsIntoLines([
    { str: "Port Klang", x: 20, y: 88, width: 58, height: 10 },
    { str: "MYPKG", x: 90, y: 87.5, width: 32, height: 10 },
    { str: "Singapore", x: 20, y: 68, width: 52, height: 10 }
  ]);

  assert.equal(lines.length, 2);
  assert.equal(lines[0].text, "Port Klang MYPKG");
  assert.equal(lines[1].text, "Singapore");
});

test("resolves exact source lines to a one-based page and normalized top-left box", () => {
  const evidence = resolvePdfFieldEvidence({
    origin_port: {
      source_line: "Port of Loading: Port Klang",
      matched_label: "Port of Loading",
      line_number: 4,
      method: "explicit_label"
    }
  }, [{
    page_number: 2,
    width: 600,
    height: 800,
    items: [
      { str: "Port of Loading:", x: 60, y: 88, width: 100, height: 12 },
      { str: "Port Klang", x: 166, y: 88, width: 58, height: 12 }
    ]
  }]);

  assert.equal(evidence.origin_port.page_number, 2);
  assert.deepEqual(evidence.origin_port.bounding_box, {
    x: 0.1,
    y: 0.11,
    width: 0.273333,
    height: 0.015
  });
  assert.equal(evidence.origin_port.raw_snippet, "Port of Loading: Port Klang");
  assert.equal(evidence.origin_port.confidence_score, null);
});

test("does not invent page coordinates for filename hints or unmatched evidence", () => {
  const evidence = resolvePdfFieldEvidence({
    document_subtype: {
      source_line: "shipping-invoice.pdf",
      matched_label: "file name",
      line_number: 0,
      method: "file_name"
    },
    carrier: {
      source_line: "Carrier: Unknown Line",
      matched_label: "Carrier",
      line_number: 8,
      method: "explicit_label"
    }
  }, [{
    page_number: 1,
    width: 600,
    height: 800,
    items: [{ str: "Different source text", x: 10, y: 88, width: 100, height: 12 }]
  }]);

  assert.equal(evidence.document_subtype.page_number, null);
  assert.equal(evidence.document_subtype.bounding_box, null);
  assert.equal(evidence.carrier.page_number, null);
  assert.equal(evidence.carrier.bounding_box, null);
});


test("leaves coordinates unresolved when the same source line appears on multiple pages", () => {
  const source = {
    source_line: "Document Reference: INV-42",
    matched_label: "Document Reference",
    line_number: 3,
    method: "explicit_label"
  };
  const evidence = resolvePdfFieldEvidence({ invoice_number: source }, [
    {
      page_number: 1,
      width: 600,
      height: 800,
      items: [
        { str: "Document Reference:", x: 60, y: 88, width: 130, height: 12 },
        { str: "INV-42", x: 196, y: 88, width: 40, height: 12 }
      ]
    },
    {
      page_number: 2,
      width: 600,
      height: 800,
      items: [
        { str: "Document Reference:", x: 60, y: 88, width: 130, height: 12 },
        { str: "INV-42", x: 196, y: 88, width: 40, height: 12 }
      ]
    }
  ]);

  assert.equal(evidence.invoice_number.page_number, null);
  assert.equal(evidence.invoice_number.bounding_box, null);
  assert.equal(evidence.invoice_number.raw_snippet, null);
});

test("normalizes whitespace before punctuation when matching extracted source lines", () => {
  const evidence = resolvePdfFieldEvidence({
    origin_port: {
      source_line: "Port of Loading: Port Klang",
      matched_label: "Port of Loading",
      line_number: 4,
      method: "explicit_label"
    }
  }, [{
    page_number: 1,
    width: 600,
    height: 800,
    items: [
      { str: "Port of Loading :", x: 60, y: 88, width: 100, height: 12 },
      { str: "Port Klang", x: 166, y: 88, width: 58, height: 12 }
    ]
  }]);

  assert.equal(evidence.origin_port.page_number, 1);
  assert.equal(evidence.origin_port.bounding_box_scope, "source_line");
});
