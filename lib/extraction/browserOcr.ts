"use client";

import { extractImages, extractTextItems, getDocumentProxy, renderPageAsImage } from "unpdf";
import { looksLikeFullPageScan } from "@/lib/extraction/scanDetection";
import {
  meanOcrConfidence,
  parseTesseractTsv,
  textFromOcrPage,
  type OcrEvidencePage
} from "@/lib/extraction/ocrEvidence";

const TESSERACT_VERSION = "7.0.0";
const TESSERACT_CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@" + TESSERACT_VERSION;
const TESSERACT_CORE_CDN = "https://cdn.jsdelivr.net/npm/tesseract.js-core@" + TESSERACT_VERSION;
const TRAINED_DATA_CDN = "https://tessdata.projectnaptha.com/4.0.0";
const MAX_PDF_PAGES = 40;
const MIN_NATIVE_TEXT_CHARACTERS = 80;
const MAX_PARTIAL_TEXT_LAYER_CHARACTERS = 400;
const MAX_RENDERED_DIMENSION = 2600;

type OcrRecognitionData = {
  tsv?: string;
  text?: string;
};

type OcrWorker = {
  recognize(
    image: string,
    options?: Record<string, unknown>,
    output?: { tsv?: boolean }
  ): Promise<{ data: OcrRecognitionData }>;
  terminate(): Promise<void>;
};

type TesseractApi = {
  createWorker(
    languages: string[],
    oem: number,
    options: {
      workerPath: string;
      corePath: string;
      langPath: string;
      logger?: (message: { status?: string; progress?: number }) => void;
    }
  ): Promise<OcrWorker>;
};

declare global {
  interface Window {
    Tesseract?: TesseractApi;
  }
}

export type BrowserOcrProgress = (message: string) => void;

let tesseractLoadPromise: Promise<TesseractApi> | null = null;

function loadTesseract(): Promise<TesseractApi> {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (tesseractLoadPromise) return tesseractLoadPromise;

  tesseractLoadPromise = new Promise<TesseractApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-kyrqen-tesseract="' + TESSERACT_VERSION + '"]'
    );
    const script = existing ?? document.createElement("script");
    const onLoad = () => {
      if (window.Tesseract) resolve(window.Tesseract);
      else reject(new Error("The OCR engine loaded without exposing its browser API."));
    };
    const onError = () => reject(new Error("The browser could not load the OCR engine. Check the connection and retry."));

    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });
    if (!existing) {
      script.async = true;
      script.src = TESSERACT_CDN + "/dist/tesseract.min.js";
      script.dataset.kyrqenTesseract = TESSERACT_VERSION;
      document.head.appendChild(script);
    }
  }).catch((error) => {
    tesseractLoadPromise = null;
    throw error;
  });

  return tesseractLoadPromise;
}

function rotateImage(imageSource: string, angle: 90 | 180 | 270): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      canvas.width = angle === 180 ? width : height;
      canvas.height = angle === 180 ? height : width;
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("The browser could not prepare a rotated OCR image."));
        return;
      }
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate(angle * Math.PI / 180);
      context.drawImage(image, -width / 2, -height / 2);
      resolve(canvas.toDataURL("image/png"));
    };
    image.onerror = () => reject(new Error("The browser could not decode a rendered PDF page for OCR."));
    image.src = imageSource;
  });
}

function ocrScore(page: OcrEvidencePage): number {
  const textLength = textFromOcrPage(page).replace(/\s/g, "").length;
  const confidence = meanOcrConfidence(page) ?? 0;
  return textLength * (confidence / 100);
}

function languageCodes(value: string): string[] {
  const supported = new Set(["eng", "msa", "chi_sim", "tam", "ara", "fra", "deu", "spa"]);
  const requested = value.split("+").map((part) => part.trim()).filter(Boolean);
  const selected = [...new Set(requested.filter((part) => supported.has(part)))];
  return selected.length ? selected : ["eng"];
}

/**
 * Runs OCR entirely in the user's browser. PDF pages are rendered locally and
 * the PDF image pixels are never sent to the OCR vendor/CDN. Only the resulting
 * text candidates and bounded page coordinates are returned to the caller.
 */
export async function runBrowserPdfOcr(
  file: File,
  languageSelection: string,
  onProgress: BrowserOcrProgress = () => undefined
): Promise<{ pages: OcrEvidencePage[]; attemptedPageNumbers: number[]; languages: string[] }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await getDocumentProxy(bytes, { maxImageSize: 16_777_216 });

  if (pdf.numPages < 1 || pdf.numPages > MAX_PDF_PAGES) {
    throw new Error("OCR is limited to PDFs with 1–40 pages.");
  }

  onProgress("Checking selectable text on each PDF page…");
  const textItems = await extractTextItems(pdf);
  const pageText = textItems.items.map((items, index) => ({
    pageNumber: index + 1,
    textLength: items.reduce((total, item) => total + item.str.trim().length, 0)
  }));
  const candidatePageNumbers = new Set(
    pageText.filter((page) => page.textLength < MIN_NATIVE_TEXT_CHARACTERS)
      .map((page) => page.pageNumber)
  );

  // Detect full-page rasters carrying a weak/partial OCR text layer. Pages
  // with a normal text layer avoid image decoding.
  for (const page of pageText) {
    if (
      candidatePageNumbers.has(page.pageNumber)
      || page.textLength >= MAX_PARTIAL_TEXT_LAYER_CHARACTERS
    ) continue;

    try {
      const pageProxy = await pdf.getPage(page.pageNumber);
      const viewport = pageProxy.getViewport({ scale: 1 });
      const images = await extractImages(pdf, page.pageNumber);
      if (looksLikeFullPageScan({
        pageNumber: page.pageNumber,
        textLength: page.textLength,
        pageWidth: viewport.width,
        pageHeight: viewport.height,
        images
      })) candidatePageNumbers.add(page.pageNumber);
    } catch {
      if (page.textLength < 160) candidatePageNumbers.add(page.pageNumber);
    }
  }

  const candidates = [...candidatePageNumbers]
    .sort((a, b) => a - b)
    .map((pageNumber) => pageText[pageNumber - 1]);

  if (!candidates.length) {
    return { pages: [], attemptedPageNumbers: [], languages: languageCodes(languageSelection) };
  }

  const languages = languageCodes(languageSelection);
  const tesseract = await loadTesseract();
  const worker = await tesseract.createWorker(languages, 1, {
    workerPath: TESSERACT_CDN + "/dist/worker.min.js",
    corePath: TESSERACT_CORE_CDN,
    langPath: TRAINED_DATA_CDN,
    logger: (message) => {
      const percent = typeof message.progress === "number"
        ? " " + Math.round(message.progress * 100) + "%"
        : "";
      if (message.status) onProgress("OCR " + message.status.replaceAll("_", " ") + percent);
    }
  });

  const pages: OcrEvidencePage[] = [];
  const attemptedPageNumbers = candidates.map((page) => page.pageNumber);

  try {
    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index];
      onProgress("Recognising scanned page " + candidate.pageNumber + " (" + (index + 1) + "/" + candidates.length + ")…");

      const page = await pdf.getPage(candidate.pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const scale = Math.min(3, Math.max(2, MAX_RENDERED_DIMENSION / Math.max(viewport.width, viewport.height)));
      const width = Math.max(1, Math.round(viewport.width * scale));
      const height = Math.max(1, Math.round(viewport.height * scale));
      const image = await renderPageAsImage(pdf, candidate.pageNumber, { scale, toDataURL: true });

      const first = await worker.recognize(image, {}, { tsv: true });
      let best = parseTesseractTsv(first.data.tsv ?? "", candidate.pageNumber, width, height, 0);
      let bestScore = ocrScore(best);

      // Try alternate orientations only when the first pass is weak. The
      // chosen word boxes are transformed back to the original page geometry.
      if (best.items.length < 8 || (meanOcrConfidence(best) ?? 0) < 55) {
        for (const rotation of [90, 180, 270] as const) {
          const rotated = await rotateImage(image, rotation);
          const result = await worker.recognize(rotated, {}, { tsv: true });
          const candidatePage = parseTesseractTsv(
            result.data.tsv ?? "",
            candidate.pageNumber,
            width,
            height,
            rotation
          );
          const score = ocrScore(candidatePage);
          if (score > bestScore) {
            best = candidatePage;
            bestScore = score;
          }
        }
      }

      pages.push(best);
    }
  } finally {
    await worker.terminate();
  }

  onProgress("Browser OCR finished. Source pages still require human verification.");
  return { pages, attemptedPageNumbers, languages };
}
