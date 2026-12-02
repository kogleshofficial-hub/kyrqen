export type ScannedPageImage = { width: number; height: number };
export type ScannedPageCandidate = {
  pageNumber: number; textLength: number; pageWidth: number; pageHeight: number;
  images: readonly ScannedPageImage[];
};

/** Conservative full-page-raster scan detector. This is not OCR. */
export function looksLikeFullPageScan(candidate: ScannedPageCandidate): boolean {
  const { pageNumber, textLength, pageWidth, pageHeight, images } = candidate;
  if (!Number.isInteger(pageNumber) || pageNumber < 1) return false;
  if (!Number.isFinite(textLength) || textLength >= 400) return false;
  if (![pageWidth, pageHeight].every((value) => Number.isFinite(value) && value > 0)) return false;
  const expectedRatio = pageWidth / pageHeight;
  return images.some((image) => {
    if (!Number.isFinite(image.width) || !Number.isFinite(image.height)) return false;
    if (image.width < 200 || image.height < 200 || image.width * image.height < 60_000) return false;
    const ratio = image.width / image.height;
    return Math.min(Math.abs(Math.log(ratio / expectedRatio)), Math.abs(Math.log(ratio * expectedRatio))) <= 0.08;
  });
}
