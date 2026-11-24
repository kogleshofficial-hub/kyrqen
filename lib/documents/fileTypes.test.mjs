import test from "node:test";
import assert from "node:assert/strict";
import { hasSupportedDocumentExtension } from "./fileTypes.ts";

test("accepts supported freight document extensions", () => {
  for (const fileName of ["bill-of-lading.pdf", "invoice.PDF", "scan.jpg", "scan.jpeg", "packing.png", "delivery.webp"]) {
    assert.equal(hasSupportedDocumentExtension(fileName), true, fileName);
  }
});

test("rejects unsupported and misleading file names", () => {
  for (const fileName of ["invoice.docx", "invoice.pdf.exe", "invoicepdf", "invoice", "", "   "]) {
    assert.equal(hasSupportedDocumentExtension(fileName), false, fileName);
  }
});

test("does not require a literal backslash before an extension", () => {
  assert.equal(hasSupportedDocumentExtension("invoice.pdf"), true);
  assert.equal(hasSupportedDocumentExtension("invoice\\xpdf"), false);
});
