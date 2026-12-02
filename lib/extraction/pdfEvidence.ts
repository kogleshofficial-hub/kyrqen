export type PositionedPdfTextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
  hasEOL?: boolean;
  confidence?: number;
  lineId?: string;
  lineIndex?: number;
  wordIndex?: number;
  lineText?: string;
};

export type NormalizedBoundingBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type EvidenceSource = {
  source_line: string;
  matched_label: string;
  line_number: number;
  method: string;
};

export type ResolvedFieldEvidence = EvidenceSource & {
  page_number: number | null;
  bounding_box: NormalizedBoundingBox | null;
  raw_snippet: string | null;
  confidence_score: number | null;
  bounding_box_scope: "source_line" | null;
};

export type PdfEvidencePage = {
  page_number: number;
  width: number;
  height: number;
  items: PositionedPdfTextItem[];
};

type PositionedLine = {
  items: PositionedPdfTextItem[];
  baseline: number;
  maxHeight: number;
  text: string;
};

function normalizeEvidenceText(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[\u00a0\t]+/g, " ")
    .replace(/\s+([:;,])/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("en");
}

function itemHeight(item: PositionedPdfTextItem): number {
  return Math.max(
    Number.isFinite(item.height) ? Math.abs(item.height) : 0,
    Number.isFinite(item.fontSize) ? Math.abs(item.fontSize ?? 0) * 0.7 : 0,
    1
  );
}

function buildLineText(items: PositionedPdfTextItem[]): string {
  const ordered = [...items].sort((left, right) => left.x - right.x);
  let result = "";
  let previous: PositionedPdfTextItem | null = null;

  for (const item of ordered) {
    const fragment = item.str.replace(/\s+/g, " ").trim();
    if (!fragment) continue;

    if (result && previous) {
      const previousEnd = previous.x + Math.max(previous.width, 0);
      const horizontalGap = item.x - previousEnd;
      const naturalSpace = /[\s]$/.test(previous.str) || /^[\s]/.test(item.str);
      if (naturalSpace || horizontalGap > Math.max(1.25, itemHeight(item) * 0.12)) {
        result += " ";
      }
    }

    result += fragment;
    previous = item;
  }

  return result.replace(/\s+/g, " ").trim();
}

export function groupPdfTextItemsIntoLines(
  items: PositionedPdfTextItem[]
): Array<{ text: string; items: PositionedPdfTextItem[] }> {
  const validItems = items.filter((item) =>
    typeof item.str === "string"
    && item.str.trim().length > 0
    && [item.x, item.y, item.width, item.height].every(Number.isFinite)
  );

  // OCR words retain their engine-assigned line IDs. This is important when
  // text is rotated within a page: geometrically sorting by x/y would reorder
  // the recognised words even though the OCR reading order is already known.
  if (validItems.length > 0 && validItems.every((item) => typeof item.lineId === "string")) {
    const grouped = new Map<string, PositionedPdfTextItem[]>();
    for (const item of validItems) {
      const key = item.lineId as string;
      const line = grouped.get(key) ?? [];
      line.push(item);
      grouped.set(key, line);
    }
    return [...grouped.values()]
      .map((line) => {
        const ordered = [...line].sort((a, b) => (a.wordIndex ?? 0) - (b.wordIndex ?? 0));
        return {
          text: ordered[0]?.lineText ?? ordered.map((item) => item.str).join(" "),
          items: ordered
        };
      })
      .filter((line) => line.text.length > 0)
      .sort((a, b) => (a.items[0]?.lineIndex ?? 0) - (b.items[0]?.lineIndex ?? 0));
  }

  const sorted = validItems.sort((left, right) => {
    const baselineDelta = right.y - left.y;
    return Math.abs(baselineDelta) > 0.75 ? baselineDelta : left.x - right.x;
  });

  const lines: PositionedLine[] = [];

  for (const item of sorted) {
    const height = itemHeight(item);
    let bestLine: PositionedLine | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const line of lines) {
      const distance = Math.abs(line.baseline - item.y);
      const tolerance = Math.max(1.5, Math.max(line.maxHeight, height) * 0.35);
      if (distance <= tolerance && distance < bestDistance) {
        bestLine = line;
        bestDistance = distance;
      }
    }

    if (!bestLine) {
      const line: PositionedLine = {
        items: [item],
        baseline: item.y,
        maxHeight: height,
        text: ""
      };
      lines.push(line);
      continue;
    }

    bestLine.items.push(item);
    bestLine.baseline = bestLine.items.reduce((sum, current) => sum + current.y, 0) / bestLine.items.length;
    bestLine.maxHeight = Math.max(bestLine.maxHeight, height);
  }

  return lines
    .map((line) => ({
      text: buildLineText(line.items),
      items: line.items.sort((left, right) => left.x - right.x)
    }))
    .filter((line) => line.text.length > 0)
    .sort((left, right) => {
      const leftY = left.items.reduce((sum, item) => sum + item.y, 0) / left.items.length;
      const rightY = right.items.reduce((sum, item) => sum + item.y, 0) / right.items.length;
      return rightY - leftY;
    });
}

function lineBoundingBox(
  items: PositionedPdfTextItem[],
  pageWidth: number,
  pageHeight: number
): NormalizedBoundingBox | null {
  if (!items.length || pageWidth <= 0 || pageHeight <= 0) return null;

  const left = Math.min(...items.map((item) => item.x));
  const top = Math.min(...items.map((item) => item.y));
  const right = Math.max(...items.map((item) => item.x + Math.max(item.width, 0)));
  const bottom = Math.max(...items.map((item) => item.y + Math.max(item.height, 0)));

  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  const x = clamp(left / pageWidth);
  const y = clamp(top / pageHeight);
  const x2 = clamp(right / pageWidth);
  const y2 = clamp(bottom / pageHeight);

  if (x2 <= x || y2 <= y) return null;

  return {
    x: Number(x.toFixed(6)),
    y: Number(y.toFixed(6)),
    width: Number((x2 - x).toFixed(6)),
    height: Number((y2 - y).toFixed(6))
  };
}

/**
 * Resolves parser evidence against positioned PDF text items.
 * A page and box are emitted only when the parser's source line can be found
 * in the positioned text for that page. OCR confidence is preserved as a
 * normalized 0–1 score; embedded PDF text remains unscored.
 */
export function resolvePdfFieldEvidence(
  evidence: Record<string, EvidenceSource>,
  pages: PdfEvidencePage[]
): Record<string, ResolvedFieldEvidence> {
  const resolved: Record<string, ResolvedFieldEvidence> = {};

  for (const [fieldKey, source] of Object.entries(evidence)) {
    const base: ResolvedFieldEvidence = {
      ...source,
      page_number: null,
      bounding_box: null,
      raw_snippet: null,
      confidence_score: null,
      bounding_box_scope: null
    };

    if (source.method === "file_name" || !source.source_line.trim()) {
      resolved[fieldKey] = base;
      continue;
    }

    const expected = normalizeEvidenceText(source.source_line);
    const exactMatches: Array<{ page: PdfEvidencePage; line: { text: string; items: PositionedPdfTextItem[] } }> = [];
    const partialMatches: Array<{ page: PdfEvidencePage; line: { text: string; items: PositionedPdfTextItem[] } }> = [];

    for (const page of pages) {
      const lines = groupPdfTextItemsIntoLines(page.items);
      for (const line of lines) {
        const actual = normalizeEvidenceText(line.text);
        if (actual === expected) {
          exactMatches.push({ page, line });
        } else if (actual.includes(expected)) {
          partialMatches.push({ page, line });
        }
      }
    }

    // Exact matches take precedence. If a matching line appears more than once,
    // leave its location unresolved rather than pointing to an arbitrary page.
    const candidates = exactMatches.length > 0 ? exactMatches : partialMatches;
    const match = candidates.length === 1 ? candidates[0] : null;

    if (match) {
      base.page_number = match.page.page_number;
      base.bounding_box = lineBoundingBox(
        match.line.items,
        match.page.width,
        match.page.height
      );
      base.raw_snippet = match.line.text;
      const confidenceItems = match.line.items
        .map((item) => item.confidence)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
      if (confidenceItems.length) {
        base.confidence_score = confidenceItems.reduce((sum, value) => sum + value, 0)
          / confidenceItems.length / 100;
      }
      base.bounding_box_scope = base.bounding_box ? "source_line" : null;
    }

    resolved[fieldKey] = base;
  }

  return resolved;
}
