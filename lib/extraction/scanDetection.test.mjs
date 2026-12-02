import assert from "node:assert/strict";
import test from "node:test";
import { looksLikeFullPageScan } from "./scanDetection.ts";

test("recognizes a text-poor page with a full-page raster", () => {
  assert.equal(looksLikeFullPageScan({ pageNumber: 2, textLength: 0, pageWidth: 612, pageHeight: 792, images: [{ width: 2550, height: 3300 }] }), true);
});
test("recognizes a rotated full-page scan", () => {
  assert.equal(looksLikeFullPageScan({ pageNumber: 1, textLength: 12, pageWidth: 612, pageHeight: 792, images: [{ width: 3300, height: 2550 }] }), true);
});
test("does not mark text-bearing pages or small decorative images as scans", () => {
  assert.equal(looksLikeFullPageScan({ pageNumber: 1, textLength: 420, pageWidth: 612, pageHeight: 792, images: [{ width: 2550, height: 3300 }] }), false);
  assert.equal(looksLikeFullPageScan({ pageNumber: 1, textLength: 0, pageWidth: 612, pageHeight: 792, images: [{ width: 120, height: 80 }] }), false);
});
test("rejects invalid page dimensions and raster sizes", () => {
  assert.equal(looksLikeFullPageScan({ pageNumber: 0, textLength: 0, pageWidth: 612, pageHeight: 792, images: [{ width: 2550, height: 3300 }] }), false);
  assert.equal(looksLikeFullPageScan({ pageNumber: 1, textLength: 0, pageWidth: 0, pageHeight: 792, images: [{ width: 2550, height: 3300 }] }), false);
});
