import { definePDFJSModule, extractText, getDocumentProxy, renderPageAsImage } from "unpdf";
import { parseFreightDocumentText } from "@/lib/extraction/freightText";

const MAX_PDF_PAGES = 40;
const MAX_TEXT_CHARACTERS = 32_000;
const MAX_IMAGE_PIXELS = 16_777_216;
let pdfEngineReady: Promise<void> | null = null;

async function configurePdfEngine() {
  pdfEngineReady ??= definePDFJSModule(() => import("pdfjs-dist/legacy/build/pdf.mjs"));
  await pdfEngineReady;
}

export type DeterministicPdfParseResult = ReturnType<typeof parseFreightDocumentText> & {
  /** Extracted text is passed to the selected AI provider only when configured. */
  text: string;
  totalPages: number;
  textCharacters: number;
};

/**
 * Parses the embedded PDF text layer locally. It does not send PDF bytes to an
 * AI provider. The caller may choose to send this extracted text to an AI
 * provider. Scanned image-only PDFs require OCR or manual review; this function
 * does not perform OCR.
 */
export async function parseFreightPdfDeterministically(
  pdfBytes: Uint8Array,
  fileName = ""
): Promise<DeterministicPdfParseResult> {
  await configurePdfEngine();
  const pdf = await getDocumentProxy(pdfBytes, {
    maxImageSize: MAX_IMAGE_PIXELS
  });

  if (pdf.numPages < 1 || pdf.numPages > MAX_PDF_PAGES) {
    throw new Error("PDF_PAGE_LIMIT: Kyrqen accepts PDFs with 1–40 pages in this release.");
  }

  const extracted = await extractText(pdf, { mergePages: true });
  const text = extracted.text.replace(/\u0000/g, "").trim();

  if (text.length > MAX_TEXT_CHARACTERS) {
    throw new Error("PDF_TEXT_LIMIT: This document contains more than 32,000 characters of extractable text.");
  }

  return {
    ...parseFreightDocumentText(text, fileName),
    text,
    totalPages: pdf.numPages,
    textCharacters: text.length
  };
}


export type VisionPageImage = {
  pageNumber: number;
  mimeType: "image/png";
  bytes: Uint8Array;
};

/**
 * Renders at most three PDF pages for a single vision OCR request. The cap
 * respects the provider's documented image-per-request limit and bounds CPU
 * and memory usage on serverless deployments.
 */
export async function renderPdfPagesForVision(
  pdfBytes: Uint8Array,
  pageCount: number
): Promise<VisionPageImage[]> {
  await configurePdfEngine();
  const pdf = await getDocumentProxy(pdfBytes, {
    maxImageSize: MAX_IMAGE_PIXELS,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false
  });
  if (pdf.numPages < 1 || pdf.numPages > MAX_PDF_PAGES) {
    throw new Error("PDF_PAGE_LIMIT: Kyrqen accepts PDFs with 1–40 pages in this release.");
  }

  const count = Math.min(Math.max(1, pageCount), 3, pdf.numPages);
  const pages: VisionPageImage[] = [];
  for (let pageNumber = 1; pageNumber <= count; pageNumber += 1) {
    const rendered = await renderPageAsImage(pdf, pageNumber, {
      canvasImport: () => import("@napi-rs/canvas"),
      width: 1600
    });
    if (typeof rendered === "string") {
      throw new Error("PDF_RENDER_FAILED: Kyrqen could not render a PDF page for OCR.");
    }
    if (rendered.byteLength > 8 * 1024 * 1024) {
      throw new Error("PDF_RENDER_LIMIT: A rendered page exceeds the 8 MB OCR limit.");
    }
    pages.push({
      pageNumber,
      mimeType: "image/png",
      bytes: new Uint8Array(rendered)
    });
  }
  return pages;
}
