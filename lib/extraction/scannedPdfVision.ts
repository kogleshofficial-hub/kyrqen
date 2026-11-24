import { deflateSync } from "node:zlib";
import { extractImages, extractText, getDocumentProxy } from "unpdf";

const MAX_PAGES_TO_SEND = 3;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 16_777_216;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

type ExtractedPdfImage = Awaited<ReturnType<typeof extractImages>>[number];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: "IHDR" | "IDAT" | "IEND", data: Buffer): Buffer {
  const name = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, checksum]);
}

function encodeRgbaPixelsAsPng(image: ExtractedPdfImage): Buffer | null {
  const { width, height, channels } = image;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
    width < 1 || height < 1 || width * height > MAX_IMAGE_PIXELS) {
    return null;
  }
  if (channels !== 1 && channels !== 3 && channels !== 4) return null;

  const rowBytes = width * channels;
  if (image.data.byteLength !== rowBytes * height) return null;

  const scanlines = Buffer.alloc(height * (rowBytes + 1));
  for (let row = 0; row < height; row += 1) {
    const targetOffset = row * (rowBytes + 1);
    const sourceOffset = row * rowBytes;
    scanlines[targetOffset] = 0;
    scanlines.set(image.data.subarray(sourceOffset, sourceOffset + rowBytes), targetOffset + 1);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = channels === 1 ? 0 : channels === 3 ? 2 : 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const png = Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(scanlines)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);

  return png.byteLength <= MAX_IMAGE_BYTES ? png : null;
}

export async function extractScannedPdfImageDataUrls(
  pdfBytes: Uint8Array
): Promise<string[]> {
  const pdf = await getDocumentProxy(pdfBytes, { maxImageSize: MAX_IMAGE_PIXELS });
  if (pdf.numPages < 1 || pdf.numPages > 40) {
    throw new Error("Kyrqen accepts PDFs with 1–40 pages per upload.");
  }

  const pageTextResult = await extractText(pdf, { mergePages: false });
  const pageTexts = Array.isArray(pageTextResult.text)
    ? pageTextResult.text
    : [pageTextResult.text];

  const candidates = pageTexts
    .map((text, index) => ({
      pageNumber: index + 1,
      textCharacters: text.replace(/\s+/g, "").length
    }))
    .filter((page) => page.textCharacters < 60)
    .slice(0, MAX_PAGES_TO_SEND);

  const output: string[] = [];
  for (const candidate of candidates) {
    const images = await extractImages(pdf, candidate.pageNumber);
    const largest = [...images]
      .filter((image) => image.width > 0 && image.height > 0 &&
        image.width * image.height <= MAX_IMAGE_PIXELS)
      .sort((left, right) => right.width * right.height - left.width * left.height);

    for (const image of largest) {
      const png = encodeRgbaPixelsAsPng(image);
      if (!png) continue;
      output.push("data:image/png;base64," + png.toString("base64"));
      break;
    }
    if (output.length >= MAX_PAGES_TO_SEND) break;
  }

  return output.slice(0, MAX_PAGES_TO_SEND);
}
