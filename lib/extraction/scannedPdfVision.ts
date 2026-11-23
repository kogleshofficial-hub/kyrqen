import { extractImages, getDocumentProxy, inspectPages } from "unpdf";

const MAX_PAGES_TO_SEND = 3;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 16_777_216;

export async function extractScannedPdfImageDataUrls(
  pdfBytes: Uint8Array
): Promise<string[]> {
  const pdf = await getDocumentProxy(pdfBytes, { maxImageSize: MAX_IMAGE_PIXELS });
  if (pdf.numPages < 1 || pdf.numPages > 40) {
    throw new Error("Kyrqen accepts PDFs with 1–40 pages per upload.");
  }

  const inspection = await inspectPages(pdf);
  const candidates = inspection.pages
    .map((page, index) => ({
      pageNumber: index + 1,
      textCharacters: Math.max(0, page.textLength - page.invisibleTextLength),
      imageCoverage: page.imageCoverage,
      imageCount: page.imageCount
    }))
    .filter((page) => page.imageCount > 0 && (page.textCharacters < 60 || page.imageCoverage >= 0.55))
    .sort((left, right) => {
      const leftScore = left.imageCoverage * 100 - Math.min(left.textCharacters, 100);
      const rightScore = right.imageCoverage * 100 - Math.min(right.textCharacters, 100);
      return rightScore - leftScore;
    })
    .slice(0, MAX_PAGES_TO_SEND);

  const output: string[] = [];
  for (const candidate of candidates) {
    const images = await extractImages(pdf, candidate.pageNumber, { format: "png" });
    const largest = [...images]
      .filter((image) => image.width > 0 && image.height > 0 && image.data.byteLength <= MAX_IMAGE_BYTES)
      .sort((left, right) => right.width * right.height - left.width * left.height)
      .slice(0, 1);

    for (const image of largest) {
      output.push("data:image/png;base64," + Buffer.from(image.data).toString("base64"));
    }
    if (output.length >= MAX_PAGES_TO_SEND) break;
  }

  return output.slice(0, MAX_PAGES_TO_SEND);
}
