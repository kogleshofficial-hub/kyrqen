import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_PDF_PREVIEW_BYTES,
  MAX_PDF_PREVIEW_IMAGE_PIXELS,
  MAX_PDF_PREVIEW_PAGES,
  isEligiblePdfPreviewRecord,
  isNormalizedPdfBoundingBox,
  isSafePdfPreviewRenderSize,
  isSupportedPdfPreviewPageCount,
  isValidPdfPreviewByteLength,
  matchesPdfPreviewRecordSize
} from "./pdfPreviewGuard.ts";

test("accepts only bounded PDF preview records", () => {
  assert.equal(isEligiblePdfPreviewRecord("application/pdf", 1024), true);
  assert.equal(isEligiblePdfPreviewRecord("application/pdf; charset=binary", 1024), true);
  assert.equal(isEligiblePdfPreviewRecord("image/png", 1024), false);
  assert.equal(isEligiblePdfPreviewRecord("application/pdf", 0), false);
  assert.equal(isEligiblePdfPreviewRecord("application/pdf", MAX_PDF_PREVIEW_BYTES + 1), false);
  assert.equal(isEligiblePdfPreviewRecord("application/pdf", 1.5), false);
});

test("checks actual preview byte length and matches the stored file size", () => {
  assert.equal(isValidPdfPreviewByteLength(1), true);
  assert.equal(isValidPdfPreviewByteLength(MAX_PDF_PREVIEW_BYTES), true);
  assert.equal(isValidPdfPreviewByteLength(MAX_PDF_PREVIEW_BYTES + 1), false);
  assert.equal(matchesPdfPreviewRecordSize(100, 100), true);
  assert.equal(matchesPdfPreviewRecordSize(100, 101), false);
  assert.equal(matchesPdfPreviewRecordSize(100, "100"), false);
});

test("limits PDF page counts to the supported range", () => {
  assert.equal(isSupportedPdfPreviewPageCount(1), true);
  assert.equal(isSupportedPdfPreviewPageCount(MAX_PDF_PREVIEW_PAGES), true);
  assert.equal(isSupportedPdfPreviewPageCount(0), false);
  assert.equal(isSupportedPdfPreviewPageCount(MAX_PDF_PREVIEW_PAGES + 1), false);
  assert.equal(isSupportedPdfPreviewPageCount(1.25), false);
});

test("accepts normalized page coordinates and rejects invalid or out-of-bounds boxes", () => {
  assert.equal(isNormalizedPdfBoundingBox({ x: 0.1, y: 0.2, width: 0.3, height: 0.4 }), true);
  assert.equal(isNormalizedPdfBoundingBox({ x: 0.9, y: 0.2, width: 0.3, height: 0.4 }), false);
  assert.equal(isNormalizedPdfBoundingBox({ x: -0.1, y: 0.2, width: 0.3, height: 0.4 }), false);
  assert.equal(isNormalizedPdfBoundingBox({ x: 0.1, y: 0.2, width: 0, height: 0.4 }), false);
  assert.equal(isNormalizedPdfBoundingBox(null), false);
});

test("bounds raster output to a finite pixel budget", () => {
  assert.equal(isSafePdfPreviewRenderSize(1000, 1000, 1.5), true);
  assert.equal(isSafePdfPreviewRenderSize(5000, 5000, 2), false);
  assert.equal(isSafePdfPreviewRenderSize(1000, 1000, 3), false);
  assert.equal(isSafePdfPreviewRenderSize(Number.NaN, 100, 1), false);
  assert.ok(MAX_PDF_PREVIEW_IMAGE_PIXELS > 1);
});
