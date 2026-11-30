import assert from "node:assert/strict";
import test from "node:test";
import { parseAzureLayoutPages } from "./azureDocumentIntelligence.ts";

test("normalizes Azure layout line polygons into page-coordinate rectangles", () => {
  const pages = parseAzureLayoutPages([
    {
      pageNumber: 2,
      width: 8.5,
      height: 11,
      lines: [
        {
          content: "BILL OF LADING",
          polygon: [1, 2, 5, 2, 5, 2.3, 1, 2.3]
        }
      ]
    }
  ]);

  assert.equal(pages.length, 1);
  assert.equal(pages[0].page_number, 2);
  assert.deepEqual(pages[0].items[0], {
    str: "BILL OF LADING",
    x: 1,
    y: 2,
    width: 4,
    height: 0.2999999999999998
  });
});

test("retains OCR text without inventing a bounding box when Azure has no polygon", () => {
  const pages = parseAzureLayoutPages([
    {
      pageNumber: 1,
      width: 8.5,
      height: 11,
      lines: [{ content: "CONSIGNEE", polygon: [] }]
    }
  ]);

  assert.equal(pages[0].items[0].str, "CONSIGNEE");
  assert.equal(pages[0].items[0].width, 0);
  assert.equal(pages[0].items[0].height, 0);
});

test("rejects invalid page dimensions instead of fabricating source coordinates", () => {
  assert.throws(() => parseAzureLayoutPages([
    { pageNumber: 1, width: 0, height: 11, lines: [] }
  ]), /invalid page dimensions/i);
});

test("sorts Azure layout pages by their printed page number", () => {
  const pages = parseAzureLayoutPages([
    { pageNumber: 3, width: 8.5, height: 11, lines: [] },
    { pageNumber: 1, width: 8.5, height: 11, lines: [] }
  ]);

  assert.deepEqual(pages.map((page) => page.page_number), [1, 3]);
});
