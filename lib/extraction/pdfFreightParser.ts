import { extractText, getDocumentProxy } from "unpdf";
import { parseFreightDocumentText } from "@/lib/extraction/freightText";

const MAX_PDF_PAGES = 40;
const MAX_TEXT_CHARACTERS = 32_000;
const MAX_IMAGE_PIXELS = 16_777_216;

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
