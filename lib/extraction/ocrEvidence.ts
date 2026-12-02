export type OcrEvidenceLine = {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
  lineId: string;
  lineIndex: number;
  wordIndex: number;
  lineText: string;
};

export type OcrEvidencePage = {
  page_number: number;
  width: number;
  height: number;
  items: OcrEvidenceLine[];
};

type Rotation = 0 | 90 | 180 | 270;

function finitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function mapRotatedRectangleBack(
  rectangle: { x: number; y: number; width: number; height: number },
  rotation: Rotation,
  originalWidth: number,
  originalHeight: number
) {
  const { x, y, width, height } = rectangle;
  if (rotation === 90) {
    return {
      x: y,
      y: originalHeight - (x + width),
      width: height,
      height: width
    };
  }
  if (rotation === 180) {
    return {
      x: originalWidth - (x + width),
      y: originalHeight - (y + height),
      width,
      height
    };
  }
  if (rotation === 270) {
    return {
      x: originalWidth - (y + height),
      y: x,
      width: height,
      height: width
    };
  }
  return { x, y, width, height };
}

/**
 * Parse the TSV output emitted by Tesseract.js. Word boxes are transformed back
 * to the original rendered PDF page coordinates when OCR used a rotated image.
 */
export function parseTesseractTsv(
  tsv: string,
  pageNumber: number,
  originalWidth: number,
  originalHeight: number,
  rotation: Rotation = 0
): OcrEvidencePage {
  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    throw new Error("OCR page number must be a positive integer.");
  }
  if (!finitePositive(originalWidth) || !finitePositive(originalHeight)) {
    throw new Error("OCR page dimensions must be positive finite numbers.");
  }

  type ParsedWord = {
    text: string;
    lineId: string;
    lineIndex: number;
    wordIndex: number;
    x: number;
    y: number;
    width: number;
    height: number;
    confidence: number;
  };

  const words: ParsedWord[] = [];
  const lineOrder = new Map<string, number>();
  const lineWords = new Map<string, ParsedWord[]>();

  for (const row of tsv.split(/\r?\n/).slice(1)) {
    if (!row.trim()) continue;
    const fields = row.split("\t");
    if (fields.length < 12 || fields[0] !== "5") continue;

    const [, page, block, paragraph, line, word, rawLeft, rawTop, rawWidth, rawHeight, rawConfidence] = fields;
    const text = fields.slice(11).join("\t").trim();
    const left = Number(rawLeft);
    const top = Number(rawTop);
    const width = Number(rawWidth);
    const height = Number(rawHeight);
    const confidence = Number(rawConfidence);

    if (!text || ![left, top, width, height, confidence].every(Number.isFinite)) continue;
    if (width <= 0 || height <= 0 || confidence < 0) continue;

    const lineId = [page, block, paragraph, line].join(":");
    if (!lineOrder.has(lineId)) lineOrder.set(lineId, lineOrder.size);
    const parsed: ParsedWord = {
      text,
      lineId,
      lineIndex: lineOrder.get(lineId) ?? 0,
      wordIndex: Number(word) || 0,
      x: left,
      y: top,
      width,
      height,
      confidence: Math.max(0, Math.min(100, confidence))
    };
    words.push(parsed);
    const group = lineWords.get(lineId) ?? [];
    group.push(parsed);
    lineWords.set(lineId, group);
  }

  const normalized: OcrEvidenceLine[] = [];
  for (const [lineId, line] of lineWords) {
    line.sort((a, b) => a.wordIndex - b.wordIndex);
    const lineText = line.map((word) => word.text).join(" ");
    const rectangles = line.map((word) => mapRotatedRectangleBack(
      { x: word.x, y: word.y, width: word.width, height: word.height },
      rotation,
      originalWidth,
      originalHeight
    ));
    const left = Math.max(0, Math.min(originalWidth, Math.min(...rectangles.map((box) => box.x))));
    const top = Math.max(0, Math.min(originalHeight, Math.min(...rectangles.map((box) => box.y))));
    const right = Math.max(0, Math.min(originalWidth, Math.max(...rectangles.map((box) => box.x + box.width))));
    const bottom = Math.max(0, Math.min(originalHeight, Math.max(...rectangles.map((box) => box.y + box.height))));
    if (!lineText || right <= left || bottom <= top) continue;

    // One source-line rectangle per OCR line is sufficient for review evidence
    // and keeps mobile uploads within the serverless request-size budget.
    normalized.push({
      str: lineText,
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
      confidence: line.reduce((total, word) => total + word.confidence, 0) / line.length,
      lineId,
      lineIndex: line[0].lineIndex,
      wordIndex: 0,
      lineText
    });
  }

  normalized.sort((a, b) => a.lineIndex - b.lineIndex);
  return {
    page_number: pageNumber,
    width: originalWidth,
    height: originalHeight,
    items: normalized
  };
}

export function textFromOcrPage(page: OcrEvidencePage): string {
  const lines = new Map<number, string>();
  for (const item of page.items) {
    if (!lines.has(item.lineIndex)) lines.set(item.lineIndex, item.lineText);
  }
  return [...lines.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, text]) => text.trim())
    .filter(Boolean)
    .join("\n");
}

export function meanOcrConfidence(page: OcrEvidencePage): number | null {
  if (!page.items.length) return null;
  return page.items.reduce((total, item) => total + item.confidence, 0) / page.items.length;
}
