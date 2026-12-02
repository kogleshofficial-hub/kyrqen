import { extractImages, extractText, extractTextItems, getDocumentProxy } from "unpdf";
import { looksLikeFullPageScan } from "@/lib/extraction/scanDetection";
import { parseFreightDocumentText } from "@/lib/extraction/freightText";
import { parseTradeDocumentFields, type TradeDocumentEvidence } from "@/lib/extraction/tradeDocumentParser";
import {
  resolvePdfFieldEvidence,
  type PdfEvidencePage,
  type ResolvedFieldEvidence
} from "@/lib/extraction/pdfEvidence";
import {
  meanOcrConfidence,
  textFromOcrPage,
  type OcrEvidencePage
} from "@/lib/extraction/ocrEvidence";

const MAX_PDF_PAGES = 40;
const MAX_TEXT_CHARACTERS = 32_000;
const MAX_IMAGE_PIXELS = 16_777_216;

type BaseParse = ReturnType<typeof parseFreightDocumentText>;
export type DeterministicPdfParseResult = Omit<BaseParse, "extraction" | "fieldEvidence"> & {
  extraction: BaseParse["extraction"] & {
    document_specific_fields: ReturnType<typeof parseTradeDocumentFields>["document_specific_fields"];
    scanned_page_numbers: number[];
    ocr_status: "not_assessed" | "required_not_configured" | "completed" | "partial";
    ocr_engine: "tesseract.js@7.0.0" | null;
    ocr_languages: string[];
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
  /** Native PDF text plus local OCR text. Only sent to configured providers. */
  text: string;
  totalPages: number;
  textCharacters: number;
};

type PdfTextEvidence = {
  source_line: string;
  matched_label: string;
  line_number: number;
  method: "explicit_label" | "document_heading" | "file_name" | "ocr_text";
};

function hasExtractedValue(value: unknown): boolean {
  return value !== null && value !== undefined && value !== ""
    && !(Array.isArray(value) && value.length === 0);
}

function mergeExtraction<T extends Record<string, unknown>>(
  nativeValue: T,
  ocrValue: T
): T {
  const merged = { ...ocrValue, ...nativeValue };
  for (const [key, value] of Object.entries(nativeValue)) {
    if (!hasExtractedValue(value) && hasExtractedValue(ocrValue[key])) {
      (merged as Record<string, unknown>)[key] = ocrValue[key];
    }
  }
  return merged;
}

/**
 * PDF.js text items use PDF page coordinates. Convert each rectangle through
 * the page viewport so the stored coordinates are normalized from the rendered
 * page's top-left corner, including page crop-box offsets.
 */
async function buildPositionedEvidencePages(
  pdf: Awaited<ReturnType<typeof getDocumentProxy>>
): Promise<PdfEvidencePage[]> {
  const positioned = await extractTextItems(pdf);
  const pages: PdfEvidencePage[] = [];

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

function usableOcrPage(page: OcrEvidencePage): boolean {
  const text = textFromOcrPage(page);
  const confidence = meanOcrConfidence(page) ?? 0;
  return text.replace(/\s/g, "").length >= 8 && confidence >= 40;
}

/**
 * Parses selectable PDF text locally, then merges optional browser-local OCR
 * candidates. OCR boxes are mapped back to original PDF page geometry. Every
 * OCR value remains an unapproved candidate and scan pages require an explicit
 * operator inspection attestation before the database will commit a shipment.
 */
export async function parseFreightPdfDeterministically(
  pdfBytes: Uint8Array,
  fileName = "",
  browserOcrPages: OcrEvidencePage[] = [],
  browserOcrLanguages: string[] = []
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
  const nativeText = extracted.text.replace(/\u0000/g, "").trim();

  const pageByNumber = new Map(positionedPages.map((page) => [page.page_number, page]));
  for (const ocrPage of browserOcrPages) {
    const sourcePage = pageByNumber.get(ocrPage.page_number);
    if (!sourcePage) {
      throw new Error("OCR_PAGE_MISMATCH: Local OCR references a page outside the uploaded PDF.");
    }
    const nativePageTextLength = sourcePage.items.reduce((total, item) => total + item.str.trim().length, 0);
    if (nativePageTextLength >= 400) {
      throw new Error("OCR_PAGE_MISMATCH: OCR evidence was supplied for a page that already contains a readable text layer.");
    }
    const scaleX = ocrPage.width / sourcePage.width;
    const scaleY = ocrPage.height / sourcePage.height;
    if (
      !Number.isFinite(scaleX)
      || !Number.isFinite(scaleY)
      || scaleX < 1.2
      || scaleX > 4
      || scaleY < 1.2
      || scaleY > 4
      || Math.abs(scaleX - scaleY) / Math.max(scaleX, scaleY) > 0.02
    ) {
      throw new Error("OCR_PAGE_MISMATCH: OCR coordinates do not match the dimensions of the original PDF page.");
    }
  }

  if (nativeText.length > MAX_TEXT_CHARACTERS) {
    throw new Error("PDF_TEXT_LIMIT: This document contains more than 32,000 characters of extractable text.");
  }

  const ocrPositionedPages: PdfEvidencePage[] = browserOcrPages.map((page) => ({
    page_number: page.page_number,
    width: page.width,
    height: page.height,
    items: page.items
  }));
  const ocrPageTexts = browserOcrPages
    .map((page) => ({ pageNumber: page.page_number, text: textFromOcrPage(page) }))
    .filter((page) => page.text.length > 0);
  const ocrText = ocrPageTexts
    .map((page) => "[OCR PAGE " + page.pageNumber + "]\n" + page.text)
    .join("\n\n");

  if (nativeText.length + ocrText.length > MAX_TEXT_CHARACTERS) {
    throw new Error("PDF_TEXT_LIMIT: Native text and local OCR together exceed the 32,000-character extraction limit.");
  }

  const nativeFreight = parseFreightDocumentText(nativeText, fileName);
  const nativeTrade = parseTradeDocumentFields(nativeText, fileName);
  const ocrFreight = ocrText ? parseFreightDocumentText(ocrText, fileName) : null;
  const ocrTrade = ocrText ? parseTradeDocumentFields(ocrText, fileName) : null;

  const freightExtraction = ocrFreight
    ? mergeExtraction(
      nativeFreight.extraction as unknown as Record<string, unknown>,
      ocrFreight.extraction as unknown as Record<string, unknown>
    ) as unknown as BaseParse["extraction"]
    : nativeFreight.extraction;

  // A document heading recognised by OCR outranks a filename-only guess.
  if (
    ocrFreight?.extraction.classification_source === "document_heading"
    && nativeFreight.extraction.classification_source !== "document_heading"
  ) {
    freightExtraction.document_type = ocrFreight.extraction.document_type;
    freightExtraction.classification_source = "document_heading";
  }

  const mergedSpecificFields = ocrTrade
    ? mergeExtraction(
      nativeTrade.document_specific_fields as unknown as Record<string, unknown>,
      ocrTrade.document_specific_fields as unknown as Record<string, unknown>
    ) as unknown as typeof nativeTrade.document_specific_fields
    : nativeTrade.document_specific_fields;

  const sourceEvidence: Record<string, PdfTextEvidence> = {
    ...(ocrFreight?.fieldEvidence
      ? Object.fromEntries(Object.entries(ocrFreight.fieldEvidence).map(([key, value]) => [key, { ...value, method: "ocr_text" }]))
      : {}),
    ...(ocrTrade?.fieldEvidence
      ? Object.fromEntries(Object.entries(ocrTrade.fieldEvidence).map(([key, value]) => [key, { ...value, method: "ocr_text" }]))
      : {}),
    ...nativeFreight.fieldEvidence,
    ...nativeTrade.fieldEvidence
  };

  const scanDetectedPageNumbers: number[] = [];
  // Inspect only text-poor pages to keep image decoding bounded. This is a
  // scan signal, not OCR; OCR candidates are supplied separately by the browser.
  for (const page of positionedPages) {
    const visibleTextLength = page.items.reduce((total, item) => total + item.str.trim().length, 0);
    if (visibleTextLength < 80) {
      // Treat sparse-text pages as inspection candidates even if image
      // classification is unavailable.
      scanDetectedPageNumbers.push(page.page_number);
      continue;
    }
    if (visibleTextLength >= 400) continue;
    try {
      const images = await extractImages(pdf, page.page_number);
      if (looksLikeFullPageScan({
        pageNumber: page.page_number,
        textLength: visibleTextLength,
        pageWidth: page.width,
        pageHeight: page.height,
        images
      })) {
        scanDetectedPageNumbers.push(page.page_number);
      }
    } catch {
      // If decoding fails on a nearly textless page, keep it behind the
      // inspection gate rather than treating the missing image data as safe.
      if (visibleTextLength < 160) scanDetectedPageNumbers.push(page.page_number);
    }
  }

  const scannedPageNumbers = [...new Set([
    ...scanDetectedPageNumbers,
    ...browserOcrPages.map((page) => page.page_number)
  ])].sort((a, b) => a - b);
  const ocrPageByNumber = new Map(browserOcrPages.map((page) => [page.page_number, page]));
  const allDetectedScansHaveUsableOcr = scanDetectedPageNumbers.length > 0
    && scanDetectedPageNumbers.every((pageNumber) => {
      const page = ocrPageByNumber.get(pageNumber);
      return Boolean(page && usableOcrPage(page));
    });
  const hasOcrCandidates = browserOcrPages.length > 0;
  const ocrStatus: DeterministicPdfParseResult["extraction"]["ocr_status"] =
    scannedPageNumbers.length === 0
      ? "not_assessed"
      : allDetectedScansHaveUsableOcr
        ? "completed"
        : hasOcrCandidates
          ? "partial"
          : "required_not_configured";

  const fieldEvidence = resolvePdfFieldEvidence(
    sourceEvidence,
    [...positionedPages, ...ocrPositionedPages]
  );
  const warnings = [...new Set([
    ...nativeFreight.warnings,
    ...(ocrFreight?.warnings ?? [])
  ])];

  if (scannedPageNumbers.length > 0) {
    if (ocrStatus === "completed") {
      warnings.push(
        "Browser OCR recognised text on all detected scan pages. OCR output is an unverified draft; inspect each listed page and verify every extracted value before approval."
      );
    } else if (ocrStatus === "partial") {
      warnings.push(
        "Browser OCR returned incomplete or low-confidence text for one or more scan pages. Inspect the original pages and correct the draft before approval."
      );
    } else {
      warnings.push(
        "Likely scanned or image-only content detected on page(s) " + scannedPageNumbers.join(", ") + ". OCR was not completed; inspect these original pages before approval."
      );
    }
  }

  const mergedText = [nativeText, ocrText].filter(Boolean).join("\n\n").trim();

  return {
    ...nativeFreight,
    extraction: {
      ...freightExtraction,
      document_specific_fields: mergedSpecificFields,
      scanned_page_numbers: scannedPageNumbers,
      ocr_status: ocrStatus,
      ocr_engine: hasOcrCandidates ? "tesseract.js@7.0.0" : null,
      ocr_languages: hasOcrCandidates ? [...new Set(browserOcrLanguages)].slice(0, 8) : [],
      line_items: []
    },
    warnings,
    fieldEvidence,
    text: mergedText,
    totalPages: pdf.numPages,
    textCharacters: mergedText.length
  };
}
