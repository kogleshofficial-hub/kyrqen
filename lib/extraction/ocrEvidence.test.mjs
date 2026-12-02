import assert from "node:assert/strict";
import test from "node:test";
import { meanOcrConfidence, parseTesseractTsv, textFromOcrPage } from "./ocrEvidence.ts";

const header = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext";

test("parses OCR words into stable source lines and page coordinates", () => {
  const tsv = [
    header,
    "5\t1\t1\t1\t1\t1\t10\t20\t30\t10\t92\tBILL",
    "5\t1\t1\t1\t1\t2\t45\t20\t18\t10\t88\tOF"
  ].join("\n");
  const page = parseTesseractTsv(tsv, 1, 100, 200);
  assert.equal(page.items.length, 1);
  assert.equal(textFromOcrPage(page), "BILL OF");
  assert.equal(page.items[0].lineText, "BILL OF");
  assert.equal(meanOcrConfidence(page), 90);
  assert.deepEqual(
    { x: page.items[0].x, y: page.items[0].y, width: page.items[0].width, height: page.items[0].height },
    { x: 10, y: 20, width: 53, height: 10 }
  );
});

test("transforms rotated OCR word boxes back into the original page geometry", () => {
  const tsv = [
    header,
    "5\t1\t1\t1\t1\t1\t10\t20\t30\t10\t90\tPORT"
  ].join("\n");
  const page = parseTesseractTsv(tsv, 2, 200, 100, 90);
  assert.deepEqual(
    { x: page.items[0].x, y: page.items[0].y, width: page.items[0].width, height: page.items[0].height },
    { x: 20, y: 60, width: 10, height: 30 }
  );
  assert.equal(page.width, 200);
  assert.equal(page.height, 100);
});

test("ignores non-word rows and malformed OCR values", () => {
  const tsv = [
    header,
    "4\t1\t1\t1\t1\t0\t0\t0\t100\t20\t-1\t",
    "5\t1\t1\t1\t1\t1\t0\t0\t0\t10\t80\tZERO",
    "5\t1\t1\t1\t1\t2\tNaN\t0\t10\t10\t80\tBAD",
    "5\t1\t1\t1\t1\t3\t10\t10\t10\t10\t80\tVALID"
  ].join("\n");
  const page = parseTesseractTsv(tsv, 1, 100, 100);
  assert.equal(page.items.length, 1);
  assert.equal(textFromOcrPage(page), "VALID");
});

test("rejects invalid page geometry", () => {
  assert.throws(() => parseTesseractTsv(header, 0, 100, 100), /page number/i);
  assert.throws(() => parseTesseractTsv(header, 1, Number.NaN, 100), /dimensions/i);
});
