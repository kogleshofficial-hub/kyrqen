import assert from "node:assert/strict";
import test from "node:test";
import {
  CONTAINER_CAPACITY_CBM,
  normalizeHSCode,
  validateIataAirWaybillNumber,
  validateTradeRecord,
  validateUNLocode
} from "./tradeValidator.ts";

test("accepts a container number with a valid ISO 6346 check digit", () => {
  const result = validateTradeRecord({ containerNumbers: ["CSQU 305438 3"] });
  assert.equal(result.valid, true);
  assert.equal(result.normalized?.containerNumbers[0], "CSQU3054383");
  assert.equal(result.findings.length, 0);
});

test("blocks an ISO 6346 check-digit mismatch without suggesting an authoritative replacement", () => {
  const result = validateTradeRecord({ containerNumbers: ["MSKU4829104"] });
  assert.equal(result.valid, false);
  assert.equal(result.findings.some((finding) => finding.code === "CONTAINER_CHECK_DIGIT_INVALID"), true);
  assert.equal(JSON.stringify(result.findings).includes("suggestedCorrection"), false);
});

test("normalizes weight units before comparing gross and net weights", () => {
  const result = validateTradeRecord({
    grossWeight: { value: 1_000, unit: "kg" },
    netWeight: { value: 2_500, unit: "lb" }
  });
  assert.equal(result.valid, false);
  assert.equal(result.findings.some((finding) => finding.code === "NET_WEIGHT_EXCEEDS_GROSS_WEIGHT"), true);
  assert.equal(result.findings.some((finding) => finding.code === "WEIGHT_UNITS_NORMALIZED_FOR_COMPARISON"), true);
});

test("does not report a weight exception when the converted net weight is below gross", () => {
  const result = validateTradeRecord({
    grossWeight: { value: 2, unit: "mt" },
    netWeight: { value: 1_500, unit: "kg" }
  });
  assert.equal(result.status, "PASS");
  assert.equal(result.valid, true);
  assert.equal(result.findings.some((finding) => finding.code === "NET_WEIGHT_EXCEEDS_GROSS_WEIGHT"), false);
});

test("compares short tons and kilograms without confusing US short tons with metric tonnes", () => {
  const result = validateTradeRecord({
    grossWeight: { value: 1.1, unit: "ton" },
    netWeight: { value: 950, unit: "kg" }
  });
  assert.equal(result.valid, true);
  assert.equal(result.findings.some((finding) => finding.code === "NET_WEIGHT_EXCEEDS_GROSS_WEIGHT"), false);
});

test("checks CBM against the nominal 20GP container capacity", () => {
  assert.equal(CONTAINER_CAPACITY_CBM["20GP"], 33.2);
  const result = validateTradeRecord({
    volumeCbm: 34,
    containerPlan: [{ type: "20GP", quantity: 1 }]
  });
  assert.equal(result.valid, false);
  assert.equal(result.findings.some((finding) => finding.code === "CARGO_VOLUME_EXCEEDS_NOMINAL_CONTAINER_CAPACITY"), true);
});

test("checks 40GP and 40HC reference capacity with multiple containers", () => {
  const result = validateTradeRecord({
    volumeCbm: 140,
    containerPlan: [
      { type: "40GP", quantity: 1 },
      { type: "40HC", quantity: 1 }
    ]
  });
  assert.equal(result.valid, true);
  assert.equal(result.findings.some((finding) => finding.code === "CARGO_VOLUME_EXCEEDS_NOMINAL_CONTAINER_CAPACITY"), false);
});

test("flags high nominal CBM utilization without treating it as physical impossibility", () => {
  const result = validateTradeRecord({
    volumeCbm: 31,
    containerPlan: [{ type: "20GP", quantity: 1 }]
  });
  assert.equal(result.valid, true);
  assert.equal(result.findings.some((finding) => finding.code === "CARGO_VOLUME_HIGH_NOMINAL_UTILIZATION"), true);
});

test("validates UN/LOCODE shape and ISO country prefix separately from list membership", () => {
  const validSyntax = validateUNLocode("mykul");
  assert.equal(validSyntax.structureValid, true);
  assert.equal(validSyntax.countryCodeValid, true);
  assert.equal(validSyntax.existsInReferenceDataset, null);

  const invalidCountry = validateUNLocode("ZZZZZ");
  assert.equal(invalidCountry.structureValid, true);
  assert.equal(invalidCountry.countryCodeValid, false);
});

test("requires review when UN/LOCODE list membership is not verified", () => {
  const result = validateTradeRecord({ originUnlocode: "MYKUL" });
  assert.equal(result.status, "REVIEW_REQUIRED");
  assert.equal(result.valid, false);
  assert.equal(result.findings.some((finding) => finding.code === "UNLOCODE_MEMBERSHIP_NOT_VERIFIED"), true);
});

test("uses supplied licensed UN/LOCODE data to confirm membership", () => {
  const present = validateTradeRecord({ originUnlocode: "MYKUL" }, { knownLocodes: new Set(["MYKUL"]) });
  const absent = validateTradeRecord({ originUnlocode: "MYKUL" }, { knownLocodes: new Set(["SGSIN"]) });
  assert.equal(present.status, "PASS");
  assert.equal(present.valid, true);
  assert.equal(absent.status, "REVIEW_REQUIRED");
  assert.equal(absent.valid, false);
  assert.equal(absent.findings.some((finding) => finding.code === "UNLOCODE_NOT_FOUND_IN_REFERENCE_DATASET"), true);
});

test("accepts permitted UN/LOCODE location digits 2–9 and rejects 0 and 1", () => {
  assert.equal(validateUNLocode("GBABC").structureValid, true);
  assert.equal(validateUNLocode("GBAB2").structureValid, true);
  assert.equal(validateUNLocode("GBAB9").structureValid, true);
  assert.equal(validateUNLocode("GBAB0").structureValid, false);
  assert.equal(validateUNLocode("GBAB1").structureValid, false);
  assert.equal(validateUNLocode("XZABC").countryCodeValid, true);
});

test("flags a non-five-letter UN/LOCODE", () => {
  const result = validateTradeRecord({ originUnlocode: "MY-KUL" });
  assert.equal(result.valid, false);
  assert.equal(result.findings.some((finding) => finding.code === "UNLOCODE_FORMAT_INVALID"), true);
});

test("rejects a maritime-only Incoterm for air transport", () => {
  const result = validateTradeRecord({
    transportMode: "air",
    incoterms: { code: "FOB", version: "2020", namedPlace: "Port Klang", namedPlaceKind: "port" }
  });
  assert.equal(result.valid, false);
  assert.equal(result.findings.some((finding) => finding.code === "INCOTERM_MODE_INCOMPATIBLE"), true);
});

test("accepts a maritime Incoterm when sea mode and named port are provided", () => {
  const result = validateTradeRecord({
    transportMode: "sea",
    incoterms: { code: "FOB", version: "2020", namedPlace: "Port Klang", namedPlaceKind: "port" }
  });
  assert.equal(result.valid, true);
  assert.equal(result.findings.length, 0);
});

test("requires a named delivery point for Incoterms declarations", () => {
  const result = validateTradeRecord({
    transportMode: "road",
    incoterms: { code: "FCA", version: "2020" }
  });
  assert.equal(result.valid, false);
  assert.equal(result.findings.some((finding) => finding.code === "INCOTERM_NAMED_PLACE_MISSING"), true);
});

test("flags a maritime rule when its named place is not declared as a port", () => {
  const result = validateTradeRecord({
    transportMode: "inland_waterway",
    incoterms: { code: "CIF", version: "2020", namedPlace: "Kuala Lumpur", namedPlaceKind: "place" }
  });
  assert.equal(result.valid, false);
  assert.equal(result.findings.some((finding) => finding.code === "INCOTERM_MARITIME_PORT_REQUIRED"), true);
});

test("normalizes HS code punctuation and exposes the international six-digit base", () => {
  const normalized = normalizeHSCode("0101.21");
  assert.equal(normalized.normalized, "010121");
  assert.equal(normalized.hs6, "010121");
  assert.equal(normalized.structurallyValid, true);
});

test("rejects malformed HS codes and codes outside the international HS chapter range", () => {
  const result = validateTradeRecord({ hsCodes: ["12345", "980110"] });
  assert.equal(result.valid, false);
  assert.equal(result.findings.filter((finding) => finding.code === "HS_CODE_FORMAT_INVALID").length, 2);
});

test("flags inconsistent six-digit HS bases for the same item reference across documents", () => {
  const result = validateTradeRecord({
    hsCodeComparisons: [
      { itemReference: "ITEM-001", sourceDocument: "invoice.pdf", code: "01012100" },
      { itemReference: "ITEM-001", sourceDocument: "packing-list.pdf", code: "01012900" }
    ]
  });
  assert.equal(result.valid, false);
  assert.equal(result.findings.some((finding) => finding.code === "HS_CODE_CROSS_DOCUMENT_BASE_MISMATCH"), true);
});

test("does not report a cross-document HS base mismatch for matching item references", () => {
  const result = validateTradeRecord({
    hsCodeComparisons: [
      { itemReference: "ITEM-001", sourceDocument: "invoice.pdf", code: "01012100" },
      { itemReference: "ITEM-001", sourceDocument: "packing-list.pdf", code: "01012199" }
    ]
  });
  assert.equal(result.valid, true);
  assert.equal(result.findings.some((finding) => finding.code === "HS_CODE_CROSS_DOCUMENT_BASE_MISMATCH"), false);
});

test("rejects unknown object properties instead of silently ignoring them", () => {
  const result = validateTradeRecord({ unreviewedCustomsStatus: "cleared" });
  assert.equal(result.status, "INVALID_INPUT");
  assert.equal(result.valid, false);
  assert.equal(result.findings[0].source, "schema");
});

test("reports insurance obligations as an information-only manual review boundary", () => {
  const result = validateTradeRecord({
    transportMode: "sea",
    incoterms: { code: "CIF", version: "2020", namedPlace: "Port Klang", namedPlaceKind: "port" }
  });
  assert.equal(result.valid, true);
  assert.equal(result.findings.some((finding) => finding.code === "INCOTERM_INSURANCE_REVIEW_REQUIRED"), true);
});


test("validates the IATA Master AWB Modulus-7 example and preserves a leading-zero carrier prefix", () => {
  const result = validateIataAirWaybillNumber("020-12345675");
  assert.equal(result.formatValid, true);
  assert.equal(result.valid, true);
  assert.equal(result.normalized, "02012345675");
  assert.equal(result.airlinePrefix, "020");
  assert.equal(result.serialNumber, "1234567");
  assert.equal(result.expectedCheckDigit, 5);
  assert.equal(result.suggestedCorrection, null);
});

test("reports the expected Master AWB check digit without changing the source value", () => {
  const result = validateIataAirWaybillNumber("020-12345674");
  assert.equal(result.formatValid, true);
  assert.equal(result.valid, false);
  assert.equal(result.suppliedCheckDigit, 4);
  assert.equal(result.expectedCheckDigit, 5);
  assert.equal(result.suggestedCorrection, "02012345675");
});

test("rejects an incorrectly sized or non-numeric Master AWB", () => {
  for (const value of ["020-1234567", "020-1234567A", "20-12345675", ""]) {
    const result = validateIataAirWaybillNumber(value);
    assert.equal(result.formatValid, false, value);
    assert.equal(result.valid, false, value);
    assert.equal(result.expectedCheckDigit, null, value);
    assert.equal(result.suggestedCorrection, null, value);
  }
});
