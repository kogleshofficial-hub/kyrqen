import { extractText, getDocumentProxy } from "unpdf";
import { parseFreightDocumentText } from "@/lib/extraction/freightText";

const MAX_PDF_PAGES = 40;
const MAX_TEXT_CHARACTERS = 32_000;
const MAX_IMAGE_PIXELS = 16_777_216;

export type DeterministicPdfParseResult = ReturnType<typeof parseFreightDocumentText> & {
  totalPages: number;
  textCharacters: number;
};

/**
 * Parses the embedded PDF text layer locally. It does not send PDF bytes to an
 * AI provider. Scanned image-only PDFs are retained for manual review unless
 * the optional Cloudflare conversion path successfully reads them.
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
    totalPages: pdf.numPages,
    textCharacters: text.length
  };
}
