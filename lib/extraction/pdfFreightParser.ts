import { extractText, extractTextItems, getDocumentProxy } from "unpdf";
import { parseFreightDocumentText } from "@/lib/extraction/freightText";
import { parseTradeDocumentFields, type TradeDocumentEvidence } from "@/lib/extraction/tradeDocumentParser";
import { resolvePdfFieldEvidence, type ResolvedFieldEvidence } from "@/lib/extraction/pdfEvidence";

const MAX_PDF_PAGES = 40;
const MAX_TEXT_CHARACTERS = 32_000;
const MAX_IMAGE_PIXELS = 16_777_216;

type BaseParse = ReturnType<typeof parseFreightDocumentText>;
export type DeterministicPdfParseResult = Omit<BaseParse, "extraction" | "fieldEvidence"> & {
  extraction: BaseParse["extraction"] & {
    document_specific_fields: ReturnType<typeof parseTradeDocumentFields>["document_specific_fields"];
    line_items: Array<{
      description: string;
      quantity: number | null;
      unit: string | null;
      unit_price: number | null;
      amount: number | null;
      tax_rate: number | null;
      hs_code: string | null;
    }>;
  };
  fieldEvidence: Record<string, ResolvedFieldEvidence>;
  /** Extracted text is passed to the selected AI provider only when configured. */
  text: string;
  totalPages: number;
  textCharacters: number;
};

type PdfTextEvidence = BaseParse["fieldEvidence"][string] | TradeDocumentEvidence;

/**
 * PDF.js text items use PDF page coordinates. Convert each rectangle through
 * the page viewport so the stored coordinates are normalized from the rendered
 * page's top-left corner, including page crop-box offsets.
 */
async function buildPositionedEvidencePages(
  pdf: Awaited<ReturnType<typeof getDocumentProxy>>
) {
  const positioned = await extractTextItems(pdf);
  const pages = [];

  for (let index = 0; index < positioned.items.length; index += 1) {
    const pageNumber = index + 1;
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const transform = viewport.transform;
    const transformPoint = (x: number, y: number) => ({
      x: transform[0] * x + transform[2] * y + transform[4],
      y: transform[1] * x + transform[3] * y + transform[5]
    });

    const items = positioned.items[index].map((item) => {
      const corners = [
        transformPoint(item.x, item.y),
        transformPoint(item.x + item.width, item.y),
        transformPoint(item.x, item.y + item.height),
        transformPoint(item.x + item.width, item.y + item.height)
      ];
      const x1 = Math.min(...corners.map((point) => point.x));
      const y1 = Math.min(...corners.map((point) => point.y));
      const x2 = Math.max(...corners.map((point) => point.x));
      const y2 = Math.max(...corners.map((point) => point.y));

      return {
        str: item.str,
        x: x1,
        y: y1,
        width: x2 - x1,
        height: y2 - y1,
        fontSize: item.fontSize,
        hasEOL: item.hasEOL
      };
    });

    pages.push({
      page_number: pageNumber,
      width: viewport.width,
      height: viewport.height,
      items
    });
  }

  return pages;
}

/**
 * Parses the embedded PDF text layer locally. It does not send PDF bytes to an
 * AI provider. The caller may choose to send this extracted text to an AI
 * provider. Positioned text is independently matched to the parser's source
 * lines; if a line cannot be matched, page and box coordinates remain null.
 * Scanned image-only PDFs still require OCR or manual review.
 */
export async function parseFreightPdfDeterministically(
  pdfBytes: Uint8Array,
  fileName = ""
): Promise<DeterministicPdfParseResult> {
  const pdf = await getDocumentProxy(pdfBytes, {
    maxImageSize: MAX_IMAGE_PIXELS
  });

  if (pdf.numPages < 1 || pdf.numPages > MAX_PDF_PAGES) {
    throw new Error("PDF_PAGE_LIMIT: Kyrqen accepts PDFs with 1–40 pages in this release.");
  }

  const [extracted, positionedPages] = await Promise.all([
    extractText(pdf, { mergePages: true }),
    buildPositionedEvidencePages(pdf)
  ]);
  const text = extracted.text.replace(/\u0000/g, "").trim();

  if (text.length > MAX_TEXT_CHARACTERS) {
    throw new Error("PDF_TEXT_LIMIT: This document contains more than 32,000 characters of extractable text.");
  }

  const freightResult = parseFreightDocumentText(text, fileName);
  const tradeResult = parseTradeDocumentFields(text, fileName);
  const sourceEvidence: Record<string, PdfTextEvidence> = {
    ...freightResult.fieldEvidence,
    ...tradeResult.fieldEvidence
  };
  const fieldEvidence = resolvePdfFieldEvidence(sourceEvidence, positionedPages);

  return {
    ...freightResult,
    extraction: {
      ...freightResult.extraction,
      document_specific_fields: tradeResult.document_specific_fields,
      line_items: []
    },
    fieldEvidence,
    text,
    totalPages: pdf.numPages,
    textCharacters: text.length
  };
}
