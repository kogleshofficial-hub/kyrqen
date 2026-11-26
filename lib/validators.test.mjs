import assert from "node:assert/strict";
import test from "node:test";
import {
  FREIGHT_MIME_TYPES,
  FreightDocumentFieldsSchema,
  isThreeLetterCurrencyCode,
  inspectFreightFile,
  normalizeCurrencyCode,
  normalizeWeightToKg,
  parseFreightNumber,
  sanitizeFreightFilename,
  shouldValidateISO6346,
  validateUniversalDocumentFields
} from "./validators.ts";

test("road consignment note completeness does not require shipping containers", () => {
  const missing = validateUniversalDocumentFields("consignment_note", {
    primary_reference_number: "CMR-2026-1234",
    shipper: "Exporter Sdn Bhd",
    consignee: "Receiver Pty Ltd",
    origin_port: "Nilai",
    destination_port: "Port Klang",
    package_count: 12,
    gross_weight: 420,
    container_numbers: []
  });

  assert.deepEqual(missing, []);
});

test("delivery order can pass with gross weight and no container number", () => {
  const missing = validateUniversalDocumentFields("delivery_order", {
    primary_reference_number: "DO-2026-007",
    shipper: "Warehouse A",
    consignee: "Receiver B",
    origin_port: "Shah Alam",
    destination_port: "Kuala Lumpur",
    package_count: null,
    gross_weight: 85,
    weight_unit: "kg",
    transport_mode: "road",
    container_numbers: []
  });

  assert.deepEqual(missing, []);
});

test("commercial invoice requires parties, amount and ISO currency", () => {
  const missing = validateUniversalDocumentFields("commercial_invoice", {
    primary_reference_number: "INV-2026-88",
    shipper: "Exporter Sdn Bhd",
    consignee: "Buyer Pty Ltd",
    declared_value: null,
    declared_currency: "US"
  });

  assert.deepEqual(missing, ["declared_value", "declared_currency"]);
});

test("unclassified and unsupported document types remain blocked for review", () => {
  const missing = validateUniversalDocumentFields("unknown", {
    primary_reference_number: "REF-123",
    shipper: "Sender",
    consignee: "Receiver"
  });

  assert.ok(missing.includes("document_type_requires_manual_classification"));
});

test("kg conversion supports kilograms, pounds and metric tonnes but refuses ambiguous tons", () => {
  assert.equal(normalizeWeightToKg(10, "kg"), 10);
  assert.equal(normalizeWeightToKg(100, "lb"), 45.359);
  assert.equal(normalizeWeightToKg(1.25, "mt"), 1250);
  assert.equal(normalizeWeightToKg(1, "ton"), null);
  assert.equal(normalizeWeightToKg(-1, "kg"), null);
});

test("three-letter currency validation rejects incomplete and non-letter codes", () => {
  assert.equal(isThreeLetterCurrencyCode("USD"), true);
  assert.equal(isThreeLetterCurrencyCode("usd"), true);
  assert.equal(isThreeLetterCurrencyCode("US"), false);
  assert.equal(isThreeLetterCurrencyCode("12D"), false);
  assert.equal(isThreeLetterCurrencyCode("AUD"), true);
  assert.equal(isThreeLetterCurrencyCode("ZZZ"), false);
  assert.equal(isThreeLetterCurrencyCode("BOV"), false);
});


test("compares gross and net weights only after unit normalization", () => {
  assert.deepEqual(validateUniversalDocumentFields("bill_of_lading", {
    primary_reference_number: "BL-1",
    shipper: "Exporter",
    consignee: "Importer",
    origin_port: "Port A",
    destination_port: "Port B",
    gross_weight: 100,
    weight_unit: "kg",
    net_weight: 150,
    net_weight_unit: "lb",
    gross_weight_kg: 100,
    net_weight_kg: 68.039
  }), []);

  const impossible = validateUniversalDocumentFields("bill_of_lading", {
    primary_reference_number: "BL-2",
    shipper: "Exporter",
    consignee: "Importer",
    origin_port: "Port A",
    destination_port: "Port B",
    gross_weight: 100,
    weight_unit: "kg",
    net_weight: 250,
    net_weight_unit: "lb",
    gross_weight_kg: 100,
    net_weight_kg: 113.398
  });
  assert.ok(impossible.includes("net_weight_exceeds_gross_weight"));
});


test("ISO 6346 is limited to sea-container document types", () => {
  assert.equal(shouldValidateISO6346("bill_of_lading", { transport_mode: "unknown" }), true);
  assert.equal(shouldValidateISO6346("packing_list", { transport_mode: "sea" }), true);
  assert.equal(shouldValidateISO6346("delivery_order", { transport_mode: "sea" }), true);
  assert.equal(shouldValidateISO6346("customs_declaration", { transport_mode: "sea" }), true);
  assert.equal(shouldValidateISO6346("packing_list", { transport_mode: "road" }), false);
  assert.equal(shouldValidateISO6346("consignment_note", { transport_mode: "sea" }), false);
  assert.equal(shouldValidateISO6346("commercial_invoice", { transport_mode: "sea" }), false);
});

test("invalid container values do not block road consignment notes or commercial invoices", () => {
  assert.deepEqual(validateUniversalDocumentFields("consignment_note", {
    primary_reference_number: "CN-2026-100",
    transport_mode: "road",
    shipper: "Sender",
    consignee: "Receiver",
    origin_port: "Nilai",
    destination_port: "Port Klang",
    package_count: 4,
    container_numbers: ["NOT-A-SEA-CONTAINER"]
  }), []);

  assert.deepEqual(validateUniversalDocumentFields("commercial_invoice", {
    primary_reference_number: "INV-100",
    transport_mode: "sea",
    shipper: "Sender",
    consignee: "Receiver",
    declared_value: 1200,
    declared_currency: "USD",
    container_numbers: ["NOT-A-SEA-CONTAINER"]
  }), []);
});

test("invalid container values are flagged for sea Bills of Lading and sea packing lists", () => {
  const billOfLading = validateUniversalDocumentFields("bill_of_lading", {
    primary_reference_number: "BL-100",
    shipper: "Sender",
    consignee: "Receiver",
    origin_port: "Singapore",
    destination_port: "Port Klang",
    transport_mode: "sea",
    container_numbers: ["NOT-A-SEA-CONTAINER"]
  });
  assert.ok(billOfLading.includes("container_numbers_invalid_check_digit"));

  const seaPackingList = validateUniversalDocumentFields("packing_list", {
    primary_reference_number: "PL-100",
    transport_mode: "sea",
    package_count: 4,
    gross_weight: 250,
    weight_unit: "kg",
    container_numbers: ["NOT-A-SEA-CONTAINER"]
  });
  assert.ok(seaPackingList.includes("container_numbers_invalid_check_digit"));

  const roadPackingList = validateUniversalDocumentFields("packing_list", {
    primary_reference_number: "PL-ROAD-1",
    transport_mode: "road",
    package_count: 4,
    gross_weight: 250,
    weight_unit: "kg",
    container_numbers: ["NOT-A-SEA-CONTAINER"]
  });
  assert.ok(!roadPackingList.includes("container_numbers_invalid_check_digit"));
});


test("freight number parser preserves decimal precision and grouping separators", () => {
  assert.equal(parseFreightNumber("18,830.00 KG"), 18830);
  assert.equal(parseFreightNumber("310.50"), 310.5);
  assert.equal(parseFreightNumber("USD 13,425.00"), 13425);
  assert.equal(parseFreightNumber("1.234,56 EUR"), 1234.56);
  assert.equal(parseFreightNumber("(1,250.75 USD)"), -1250.75);
  assert.equal(parseFreightNumber("-310.50 kg"), -310.5);
  assert.equal(parseFreightNumber("USD -310.50"), -310.5);
  assert.equal(parseFreightNumber("not a number"), null);
  assert.equal(parseFreightNumber(Number.NaN), null);
});

test("currency aliases normalize to three-letter currency codes", () => {
  assert.equal(normalizeCurrencyCode("$"), "USD");
  assert.equal(normalizeCurrencyCode("US$"), "USD");
  assert.equal(normalizeCurrencyCode("RM"), "MYR");
  assert.equal(normalizeCurrencyCode("S$"), "SGD");
  assert.equal(normalizeCurrencyCode("€"), "EUR");
  assert.equal(normalizeCurrencyCode("£"), "GBP");
  assert.equal(normalizeCurrencyCode("¥"), "CNY");
  assert.equal(normalizeCurrencyCode("MYR"), "MYR");
  assert.equal(normalizeCurrencyCode("AUD"), "AUD");
  assert.equal(normalizeCurrencyCode("JPY"), "JPY");
  assert.equal(normalizeCurrencyCode("ZZZ"), null);
  assert.equal(normalizeCurrencyCode("BOV"), null);
  assert.equal(normalizeCurrencyCode("US"), null);
  assert.equal(normalizeCurrencyCode(null), null);
});

test("filename sanitizer removes path traversal and unsupported characters", () => {
  assert.equal(sanitizeFreightFilename("../../secret file.pdf"), "secret_file.pdf");
  assert.equal(sanitizeFreightFilename("C:\\folder\\invoice#.pdf"), "invoice_.pdf");
  assert.equal(sanitizeFreightFilename(".../../../"), "freight-document");
  assert.equal(sanitizeFreightFilename(""), "freight-document");
});

test("magic-byte inspector accepts supported files and rejects type spoofing", () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 source");
  const png = new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0x00]);
  const jpeg = new Uint8Array([0xff,0xd8,0xff,0xe0,0x00]);
  const webp = new Uint8Array([0x52,0x49,0x46,0x46,0x24,0x00,0x00,0x00,0x57,0x45,0x42,0x50]);
  assert.equal(inspectFreightFile(pdf, "application/pdf").detectedMimeType, "application/pdf");
  assert.equal(inspectFreightFile(png, "image/png").detectedMimeType, "image/png");
  assert.equal(inspectFreightFile(jpeg, "image/jpeg").detectedMimeType, "image/jpeg");
  assert.equal(inspectFreightFile(webp, "image/webp").detectedMimeType, "image/webp");
  assert.equal(inspectFreightFile(pdf, "image/png").valid, false);
  assert.equal(inspectFreightFile(new Uint8Array([1,2,3]), "application/pdf").valid, false);
  assert.equal(inspectFreightFile(pdf, "application/pdf", 4).valid, false);
  assert.equal(FREIGHT_MIME_TYPES.length, 4);
});


test("freight document schema accepts current ISO 4217 codes and rejects unknown codes", () => {
  const base = {
    document_type: "commercial_invoice",
    primary_reference_number: "INV-100"
  };
  assert.equal(FreightDocumentFieldsSchema.safeParse({
    ...base,
    declared_currency: "MYR"
  }).success, true);
  assert.equal(FreightDocumentFieldsSchema.safeParse({
    ...base,
    declared_currency: "aud"
  }).success, true);
  assert.equal(FreightDocumentFieldsSchema.safeParse({
    ...base,
    declared_currency: "ZZZ"
  }).success, false);
});
