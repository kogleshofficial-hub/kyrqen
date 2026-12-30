export const MAX_PDF_PREVIEW_BYTES = 4 * 1024 * 1024;
export const MAX_PDF_PREVIEW_PAGES = 40;
export const MAX_PDF_PREVIEW_IMAGE_PIXELS = 16_777_216;

export type NormalizedPdfBoundingBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Only a real, bounded PDF record is eligible for in-browser preview. */
export function isEligiblePdfPreviewRecord(
  contentType: unknown,
  fileSize: unknown
): boolean {
  return typeof contentType === "string"
    && contentType.split(";")[0].trim().toLowerCase() === "application/pdf"
    && typeof fileSize === "number"
    && Number.isSafeInteger(fileSize)
    && fileSize > 0
    && fileSize <= MAX_PDF_PREVIEW_BYTES;
}

export function isValidPdfPreviewByteLength(byteLength: number): boolean {
  return Number.isSafeInteger(byteLength)
    && byteLength > 0
    && byteLength <= MAX_PDF_PREVIEW_BYTES;
}

export function matchesPdfPreviewRecordSize(
  byteLength: number,
  expectedSize: unknown
): boolean {
  return isValidPdfPreviewByteLength(byteLength)
    && typeof expectedSize === "number"
    && Number.isSafeInteger(expectedSize)
    && expectedSize > 0
    && expectedSize === byteLength;
}

export function isSupportedPdfPreviewPageCount(pageCount: number): boolean {
  return Number.isSafeInteger(pageCount)
    && pageCount >= 1
    && pageCount <= MAX_PDF_PREVIEW_PAGES;
}

/** Reject malformed coordinates rather than drawing an invented highlight. */
export function isNormalizedPdfBoundingBox(
  value: unknown
): value is NormalizedPdfBoundingBox {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const box = value as Record<string, unknown>;
  const { x, y, width, height } = box;
  return [x, y, width, height].every((item) => typeof item === "number" && Number.isFinite(item))
    && (x as number) >= 0
    && (y as number) >= 0
    && (width as number) > 0
    && (height as number) > 0
    && (x as number) + (width as number) <= 1.00001
    && (y as number) + (height as number) <= 1.00001;
}

/** Bound raster output before asking PDF.js to allocate a page image. */
export function isSafePdfPreviewRenderSize(
  width: number,
  height: number,
  scale: number
): boolean {
  if (![width, height, scale].every(Number.isFinite)) return false;
  if (width <= 0 || height <= 0 || scale < 0.5 || scale > 2.5) return false;
  return width * height * scale * scale <= MAX_PDF_PREVIEW_IMAGE_PIXELS;
}
