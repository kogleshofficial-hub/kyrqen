import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { extractInboundPdfZip } from "./safe-zip.ts";

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(entries, options = {}) {
  const locals = [];
  const centrals = [];
  let localOffset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const content = Buffer.from(entry.bytes);
    const compressed = options.deflate ? deflateRawSync(content) : content;
    const method = options.deflate ? 8 : 0;
    const crc = crc32(content);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    locals.push(local, compressed);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(localOffset, 42);
    name.copy(central, 46);
    centrals.push(central);
    localOffset += local.length + compressed.length;
  }
  const localBytes = Buffer.concat(locals);
  const centralBytes = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBytes.length, 12);
  eocd.writeUInt32LE(localBytes.length, 16);
  return Buffer.concat([localBytes, centralBytes, eocd]);
}

test("extracts only PDF files and preserves archive provenance", () => {
  const pdf = Buffer.from("%PDF-1.7\nsource");
  const zip = buildZip([{ name: "packet/Bill of Lading.pdf", bytes: pdf }, { name: "notes.txt", bytes: "ignore" }]);
  const result = extractInboundPdfZip(zip);
  assert.equal(result.pdfs.length, 1);
  assert.equal(result.ignoredFiles, 1);
  assert.equal(result.pdfs[0].fileName, "Bill of Lading.pdf");
  assert.equal(result.pdfs[0].archivePath, "packet/Bill of Lading.pdf");
  assert.deepEqual(result.pdfs[0].bytes, pdf);
});

test("supports deflated entries and verifies their checksums", () => {
  const pdf = Buffer.from("%PDF-1.7\ncompressed");
  const result = extractInboundPdfZip(buildZip([{ name: "invoice.pdf", bytes: pdf }], { deflate: true }));
  assert.deepEqual(result.pdfs[0].bytes, pdf);
});

test("rejects path traversal and encrypted archives", () => {
  const pdf = Buffer.from("%PDF-1.7\nx");
  assert.throws(() => extractInboundPdfZip(buildZip([{ name: "../evil.pdf", bytes: pdf }])), /ZIP_UNSAFE_ENTRY_PATH/);
  const zip = buildZip([{ name: "a.pdf", bytes: pdf }]);
  const centralOffset = zip.readUInt32LE(zip.length - 6);
  zip.writeUInt16LE(1, 6);
  zip.writeUInt16LE(1, centralOffset + 8);
  assert.throws(() => extractInboundPdfZip(zip), /ZIP_ENCRYPTED_ENTRY_UNSUPPORTED/);
});

test("rejects archives without PDFs and corrupt checksums", () => {
  assert.throws(() => extractInboundPdfZip(buildZip([{ name: "readme.txt", bytes: "no pdf" }])), /ZIP_CONTAINS_NO_PDFS/);
  const zip = buildZip([{ name: "a.pdf", bytes: Buffer.from("%PDF-1.7\nx") }]);
  const centralOffset = zip.readUInt32LE(zip.length - 6);
  zip.writeUInt32LE(0, centralOffset + 16);
  assert.throws(() => extractInboundPdfZip(zip), /ZIP_CHECKSUM_MISMATCH/);
});
