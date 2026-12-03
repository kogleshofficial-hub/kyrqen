import { inflateRawSync } from "node:zlib";

const MAX_ENTRIES = 40;
const MAX_PDF_ENTRIES = 20;
const MAX_UNCOMPRESSED_BYTES = 40 * 1024 * 1024;
const MAX_SINGLE_PDF_BYTES = 4 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 8 * 1024 * 1024;
const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

export type InboundZipPdf = {
  fileName: string;
  archivePath: string;
  bytes: Buffer;
  entryIndex: number;
};

export type InboundZipResult = {
  pdfs: InboundZipPdf[];
  ignoredFiles: number;
};

function fail(code: string): never {
  throw new Error(code);
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function findEndOfCentralDirectory(bytes: Buffer): number {
  const minimum = Math.max(0, bytes.length - 65_557);
  for (let offset = bytes.length - 22; offset >= minimum; offset -= 1) {
    if (bytes.readUInt32LE(offset) !== EOCD_SIGNATURE) continue;
    const commentLength = bytes.readUInt16LE(offset + 20);
    if (offset + 22 + commentLength === bytes.length) return offset;
  }
  return fail("ZIP_EOCD_NOT_FOUND");
}

function safeArchivePath(value: string): string {
  if (!value || value.length > 240 || value.includes("\u0000")) return fail("ZIP_INVALID_ENTRY_NAME");
  if (/^[\\/]/.test(value) || /^[A-Za-z]:/.test(value) || value.includes("\\")) {
    return fail("ZIP_UNSAFE_ENTRY_PATH");
  }
  const segments = value.split("/");
  if (segments.some((segment) => segment === ".." || segment === "." || segment.length === 0)) {
    if (value.endsWith("/") && segments.at(-1) === "") {
      const usable = segments.slice(0, -1);
      if (usable.some((segment) => segment === ".." || segment === "." || segment.length === 0)) {
        return fail("ZIP_UNSAFE_ENTRY_PATH");
      }
    } else {
      return fail("ZIP_UNSAFE_ENTRY_PATH");
    }
  }
  if (/[\u0001-\u001f\u007f]/.test(value)) return fail("ZIP_INVALID_ENTRY_NAME");
  return value;
}

function basename(value: string): string {
  return value.split("/").pop() ?? "";
}

/**
 * Expands a deliberately small ZIP subset. It reads the central directory,
 * refuses encrypted/Zip64/multi-disk archives, verifies CRCs and bounds every
 * expanded PDF before returning bytes. It never writes archive paths to disk.
 */
export function extractInboundPdfZip(bytes: Buffer): InboundZipResult {
  if (bytes.length < 22 || bytes.length > MAX_ARCHIVE_BYTES) return fail("ZIP_SIZE_LIMIT");
  if (bytes.readUInt32LE(0) !== 0x04034b50) return fail("ZIP_SIGNATURE_INVALID");

  const eocd = findEndOfCentralDirectory(bytes);
  const diskNumber = bytes.readUInt16LE(eocd + 4);
  const centralDisk = bytes.readUInt16LE(eocd + 6);
  const entriesOnDisk = bytes.readUInt16LE(eocd + 8);
  const entryCount = bytes.readUInt16LE(eocd + 10);
  const centralSize = bytes.readUInt32LE(eocd + 12);
  const centralOffset = bytes.readUInt32LE(eocd + 16);

  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount) {
    return fail("ZIP_MULTI_DISK_UNSUPPORTED");
  }
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    return fail("ZIP64_UNSUPPORTED");
  }
  if (entryCount < 1 || entryCount > MAX_ENTRIES) return fail("ZIP_ENTRY_COUNT_LIMIT");
  if (centralOffset + centralSize > eocd) return fail("ZIP_CENTRAL_DIRECTORY_INVALID");

  const pdfs: InboundZipPdf[] = [];
  let ignoredFiles = 0;
  let totalUncompressed = 0;
  let offset = centralOffset;
  const seenNames = new Set<string>();

  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > eocd || bytes.readUInt32LE(offset) !== CENTRAL_SIGNATURE) {
      return fail("ZIP_CENTRAL_ENTRY_INVALID");
    }

    const madeBy = bytes.readUInt16LE(offset + 4);
    const flags = bytes.readUInt16LE(offset + 8);
    const method = bytes.readUInt16LE(offset + 10);
    const expectedCrc = bytes.readUInt32LE(offset + 16);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const uncompressedSize = bytes.readUInt32LE(offset + 24);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const diskStart = bytes.readUInt16LE(offset + 34);
    const externalAttributes = bytes.readUInt32LE(offset + 38);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const entryEnd = offset + 46 + nameLength + extraLength + commentLength;

    if (entryEnd > eocd || nameLength < 1 || nameLength > 240) return fail("ZIP_CENTRAL_ENTRY_INVALID");
    if (diskStart !== 0 || localOffset === 0xffffffff || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      return fail("ZIP64_OR_MULTI_DISK_ENTRY_UNSUPPORTED");
    }
    if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0) return fail("ZIP_ENCRYPTED_ENTRY_UNSUPPORTED");
    if (method !== 0 && method !== 8) return fail("ZIP_COMPRESSION_UNSUPPORTED");

    const fileNameBytes = bytes.subarray(offset + 46, offset + 46 + nameLength);
    const archivePath = safeArchivePath(fileNameBytes.toString("utf8"));
    if (seenNames.has(archivePath)) return fail("ZIP_DUPLICATE_ENTRY_NAME");
    seenNames.add(archivePath);

    const hostPlatform = (madeBy >>> 8) & 0xff;
    const unixMode = (externalAttributes >>> 16) & 0xffff;
    const fileType = unixMode & 0o170000;
    if (hostPlatform === 3 && fileType === 0o120000) return fail("ZIP_SYMLINK_UNSUPPORTED");

    const isDirectory = archivePath.endsWith("/") || (hostPlatform === 3 && fileType === 0o040000);
    if (isDirectory) {
      offset = entryEnd;
      continue;
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) return fail("ZIP_EXPANDED_SIZE_LIMIT");

    const localHeaderEnd = localOffset + 30;
    if (localHeaderEnd > centralOffset || bytes.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
      return fail("ZIP_LOCAL_HEADER_INVALID");
    }
    const localFlags = bytes.readUInt16LE(localOffset + 6);
    const localMethod = bytes.readUInt16LE(localOffset + 8);
    const localNameLength = bytes.readUInt16LE(localOffset + 26);
    const localExtraLength = bytes.readUInt16LE(localOffset + 28);
    const localNameStart = localOffset + 30;
    const dataStart = localNameStart + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;

    if (localFlags !== flags || localMethod !== method || dataEnd > centralOffset) {
      return fail("ZIP_LOCAL_CENTRAL_MISMATCH");
    }
    if (localNameLength !== nameLength
      || !bytes.subarray(localNameStart, localNameStart + localNameLength).equals(fileNameBytes)) {
      return fail("ZIP_LOCAL_NAME_MISMATCH");
    }

    if (!/\.pdf$/i.test(archivePath)) {
      ignoredFiles += 1;
      offset = entryEnd;
      continue;
    }

    if (pdfs.length >= MAX_PDF_ENTRIES) return fail("ZIP_PDF_COUNT_LIMIT");
    if (uncompressedSize < 5 || uncompressedSize > MAX_SINGLE_PDF_BYTES) return fail("ZIP_PDF_SIZE_LIMIT");
    if (compressedSize === 0 || uncompressedSize / compressedSize > 150) return fail("ZIP_COMPRESSION_RATIO_LIMIT");

    const compressed = bytes.subarray(dataStart, dataEnd);
    let output: Buffer;
    try {
      output = method === 0
        ? Buffer.from(compressed)
        : inflateRawSync(compressed, { maxOutputLength: MAX_SINGLE_PDF_BYTES });
    } catch {
      return fail("ZIP_DECOMPRESSION_FAILED");
    }

    if (output.length !== uncompressedSize || crc32(output) !== expectedCrc) {
      return fail("ZIP_CHECKSUM_MISMATCH");
    }
    if (!output.subarray(0, 1024).includes(Buffer.from("%PDF-"))) {
      return fail("ZIP_ENTRY_NOT_A_PDF");
    }

    const fileName = basename(archivePath).replace(/[^A-Za-z0-9._ -]/g, "_").slice(0, 140);
    if (!fileName || !/\.pdf$/i.test(fileName)) return fail("ZIP_INVALID_PDF_FILENAME");

    pdfs.push({ fileName, archivePath, bytes: output, entryIndex: index });
    offset = entryEnd;
  }

  if (offset !== centralOffset + centralSize) return fail("ZIP_CENTRAL_DIRECTORY_LENGTH_MISMATCH");
  if (pdfs.length === 0) return fail("ZIP_CONTAINS_NO_PDFS");
  return { pdfs, ignoredFiles };
}
