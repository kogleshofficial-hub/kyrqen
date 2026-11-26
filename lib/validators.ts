import { z } from "zod";
import { validateISO6346ContainerNumber } from "./compliance/iso6346.ts";

export const MAX_FREIGHT_FILE_BYTES = 15 * 1024 * 1024;

export const FREIGHT_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp"
] as const;

export type FreightMimeType = typeof FREIGHT_MIME_TYPES[number];

export const FreightDocumentTypeSchema = z.enum([
  "bill_of_lading",
  "consignment_note",
  "commercial_invoice",
  "delivery_order",
  "packing_list",
  "air_waybill",
  "customs_declaration"
]);

// ISO 4217 List One snapshot published by the SIX Maintenance Agency on 2026-09-17.
export const ISO_4217_CURRENCY_CODES: ReadonlySet<string> = new Set([
  "AED",
  "AFN",
  "ALL",
  "AMD",
  "AOA",
  "ARS",
  "AUD",
  "AWG",
  "AZN",
  "BAM",
  "BBD",
  "BDT",
  "BHD",
  "BIF",
  "BMD",
  "BND",
  "BOB",
  "BRL",
  "BSD",
  "BTN",
  "BWP",
  "BYN",
  "BZD",
  "CAD",
  "CDF",
  "CHF",
  "CLP",
  "CNY",
  "COP",
  "CRC",
  "CUP",
  "CVE",
  "CZK",
  "DJF",
  "DKK",
  "DOP",
  "DZD",
  "EGP",
  "ERN",
  "ETB",
  "EUR",
  "FJD",
  "FKP",
  "GBP",
  "GEL",
  "GHS",
  "GIP",
  "GMD",
  "GNF",
  "GTQ",
  "GYD",
  "HKD",
  "HNL",
  "HTG",
  "HUF",
  "IDR",
  "ILS",
  "INR",
  "IQD",
  "IRR",
  "ISK",
  "JMD",
  "JOD",
  "JPY",
  "KES",
  "KGS",
  "KHR",
  "KMF",
  "KPW",
  "KRW",
  "KWD",
  "KYD",
  "KZT",
  "LAK",
  "LBP",
  "LKR",
  "LRD",
  "LSL",
  "LYD",
  "MAD",
  "MDL",
  "MGA",
  "MKD",
  "MMK",
  "MNT",
  "MOP",
  "MRU",
  "MUR",
  "MVR",
  "MWK",
  "MXN",
  "MYR",
  "MZN",
  "NAD",
  "NGN",
  "NIO",
  "NOK",
  "NPR",
  "NZD",
  "OMR",
  "PAB",
  "PEN",
  "PGK",
  "PHP",
  "PKR",
  "PLN",
  "PYG",
  "QAR",
  "RON",
  "RSD",
  "RUB",
  "RWF",
  "SAR",
  "SBD",
  "SCR",
  "SDG",
  "SEK",
  "SGD",
  "SHP",
  "SLE",
  "SOS",
  "SRD",
  "SSP",
  "STN",
  "SVC",
  "SYP",
  "SZL",
  "THB",
  "TJS",
  "TMT",
  "TND",
  "TOP",
  "TRY",
  "TTD",
  "TWD",
  "TZS",
  "UAH",
  "UGX",
  "USD",
  "UYU",
  "UZS",
  "VED",
  "VES",
  "VND",
  "VUV",
  "WST",
  "XAF",
  "XCD",
  "XCG",
  "XOF",
  "XPF",
  "XSU",
  "YER",
  "ZAR",
  "ZMW",
  "ZWG"
]);

export const FreightDocumentFieldsSchema = z.object({
  document_type: FreightDocumentTypeSchema,
  primary_reference_number: z.string().trim().min(1).max(200),
  transport_mode: z.enum(["sea", "road", "air", "rail", "unknown"]).default("unknown"),
  shipper: z.string().trim().max(500).nullable().default(null),
  consignee: z.string().trim().max(500).nullable().default(null),
  origin_port: z.string().trim().max(200).nullable().default(null),
  destination_port: z.string().trim().max(200).nullable().default(null),
  origin_unlocode: z.string().trim().regex(/^[A-Z]{2}[A-Z0-9]{3}$/).nullable().default(null),
  destination_unlocode: z.string().trim().regex(/^[A-Z]{2}[A-Z0-9]{3}$/).nullable().default(null),
  container_numbers: z.array(z.string().trim().min(1).max(20)).max(100).default([]),
  gross_weight: z.number().finite().nonnegative().nullable().default(null),
  weight_unit: z.string().trim().max(20).nullable().default(null),
  net_weight: z.number().finite().nonnegative().nullable().default(null),
  net_weight_unit: z.string().trim().max(20).nullable().default(null),
  package_count: z.number().finite().int().nonnegative().nullable().default(null),
  measurement_cbm: z.number().finite().nonnegative().nullable().default(null),
  declared_value: z.number().finite().nonnegative().nullable().default(null),
  declared_currency: z.string().trim().transform((value) => value.toUpperCase())
    .refine((value) => ISO_4217_CURRENCY_CODES.has(value), "Use an active ISO 4217 currency code.")
    .nullable().default(null),
  hs_codes: z.array(z.string().trim().regex(/^\d{6}(?:\d{2}(?:\d{2})?)?$/)).max(100).default([])
}).strict();

export type FreightDocumentFields = z.infer<typeof FreightDocumentFieldsSchema>;

function nonEmptyText(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean)
    : [];
}

export type FreightFileInspection = {
  valid: boolean;
  detectedMimeType: FreightMimeType | null;
  error: string | null;
};

function bytesEqual(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  return expected.every((value, index) => bytes[offset + index] === value);
}

export function inspectFreightFile(
  bytes: Uint8Array,
  declaredMimeType?: string | null,
  maxBytes = MAX_FREIGHT_FILE_BYTES
): FreightFileInspection {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1) {
    return { valid: false, detectedMimeType: null, error: "The uploaded file is empty or unreadable." };
  }
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || bytes.byteLength > maxBytes) {
    return { valid: false, detectedMimeType: null, error: "The document exceeds the 15 MB upload limit." };
  }

  let detectedMimeType: FreightMimeType | null = null;
  if (bytes.byteLength >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-") {
    detectedMimeType = "application/pdf";
  } else if (bytes.byteLength >= 8 && bytesEqual(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    detectedMimeType = "image/png";
  } else if (bytes.byteLength >= 3 && bytesEqual(bytes, 0, [0xff, 0xd8, 0xff])) {
    detectedMimeType = "image/jpeg";
  } else if (
    bytes.byteLength >= 12
    && new TextDecoder().decode(bytes.subarray(0, 4)) === "RIFF"
    && new TextDecoder().decode(bytes.subarray(8, 12)) === "WEBP"
  ) {
    detectedMimeType = "image/webp";
  }

  if (!detectedMimeType) {
    return { valid: false, detectedMimeType: null, error: "The file header is not a supported PDF, PNG, JPEG or WebP document." };
  }
  if (declaredMimeType && declaredMimeType.toLowerCase() !== detectedMimeType) {
    return { valid: false, detectedMimeType, error: "The declared file type does not match its binary header." };
  }

  return { valid: true, detectedMimeType, error: null };
}

export function sanitizeFreightFilename(value: unknown): string {
  const supplied = typeof value === "string" ? value : "";
  const basename = supplied.split(/[\\/]/).pop() ?? "";
  const sanitized = basename
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/\.\.+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 120);
  return sanitized.length > 0 && sanitized !== "." && sanitized !== ".."
    ? sanitized
    : "freight-document";
}

/**
 * Parses a printed freight quantity without truncating its fractional part.
 * Examples: "18,830.00 KG" -> 18830, "310.50" -> 310.5,
 * and "USD 13,425.00" -> 13425.
 */
export function parseFreightNumber(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;

  let value = raw.trim();
  if (!value) return null;

  const negativeByParentheses = /^\(.*\)$/.test(value);
  const negativeSign = value.includes("-");
  value = value
    .replace(/[\u00a0\u202f]/g, "")
    .replace(/[A-Za-z]/g, "")
    .replace(/[$€£¥₹₩₽₺₫₱]/g, "")
    .replace(/[^0-9,.'+-]/g, "")
    .replace(/'/g, "");

  if (!value || !/[0-9]/.test(value)) return null;

  const sign = negativeByParentheses || negativeSign ? -1 : 1;
  value = value.replace(/[+-]/g, "");
  const lastComma = value.lastIndexOf(",");
  const lastDot = value.lastIndexOf(".");
  let normalized: string;

  if (lastComma >= 0 && lastDot >= 0) {
    const decimalSeparator = lastComma > lastDot ? "," : ".";
    const groupingSeparator = decimalSeparator === "," ? "." : ",";
    normalized = value.split(groupingSeparator).join("");
    if (decimalSeparator === ",") normalized = normalized.replace(",", ".");
    else normalized = normalized;
  } else if (lastComma >= 0) {
    const parts = value.split(",");
    const tail = parts[parts.length - 1] ?? "";
    if (parts.length > 1 && tail.length === 3 && parts.slice(1).every((part) => part.length === 3)) {
      normalized = parts.join("");
    } else if (parts.length > 2) {
      const integerPart = parts.slice(0, -1).join("");
      normalized = integerPart + "." + tail;
    } else {
      normalized = value.replace(",", ".");
    }
  } else if (lastDot >= 0) {
    const parts = value.split(".");
    if (parts.length > 2 && parts.slice(1).every((part) => part.length === 3)) {
      normalized = parts.join("");
    } else if (parts.length > 2) {
      normalized = parts.slice(0, -1).join("") + "." + (parts.at(-1) ?? "");
    } else {
      normalized = value;
    }
  } else {
    normalized = value;
  }

  const parsed = Number(normalized) * sign;
  return Number.isFinite(parsed) ? parsed : null;
}

const CURRENCY_SYMBOLS: Readonly<Record<string, string>> = Object.freeze({
  "$": "USD",
  "US$": "USD",
  "USD$": "USD",
  "RM": "MYR",
  "MYR": "MYR",
  "S$": "SGD",
  "SGD": "SGD",
  "€": "EUR",
  "EUR": "EUR",
  "£": "GBP",
  "GBP": "GBP",
  "¥": "CNY",
  "CN¥": "CNY",
  "CNY": "CNY"
});

export function normalizeCurrencyCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (!normalized) return null;
  const mapped = CURRENCY_SYMBOLS[normalized];
  if (mapped) return ISO_4217_CURRENCY_CODES.has(mapped) ? mapped : null;
  return ISO_4217_CURRENCY_CODES.has(normalized) ? normalized : null;
}

export function shouldValidateISO6346(documentType: string, fields: Record<string, unknown>): boolean {
  return documentType === "bill_of_lading" || stringArray(fields.container_numbers).length > 0;
}

export function isThreeLetterCurrencyCode(value: unknown): value is string {
  return typeof value === "string" && ISO_4217_CURRENCY_CODES.has(value.trim().toUpperCase());
}

/**
 * Convert supported printed freight units to kilograms. A generic "ton" is
 * deliberately not converted because it may mean a metric tonne or a short ton.
 */
export function normalizeWeightToKg(amount: number | null, unit: string | null): number | null {
  if (amount === null || !Number.isFinite(amount) || amount < 0 || !unit) return null;
  const normalizedUnit = unit.toLowerCase().replace(/[.\s]/g, "");
  if (["kg", "kgs", "kilogram", "kilograms"].includes(normalizedUnit)) return Number(amount.toFixed(3));
  if (["lb", "lbs", "pound", "pounds"].includes(normalizedUnit)) return Number((amount * 0.45359237).toFixed(3));
  if (["mt", "tonne", "tonnes", "metricton", "metrictons"].includes(normalizedUnit)) return Number((amount * 1000).toFixed(3));
  return null;
}

/**
 * Shared document-type completeness checks. These are operational draft checks,
 * not legal, customs or carrier acceptance decisions.
 */
export function validateUniversalDocumentFields(
  documentType: string,
  fields: Record<string, unknown>
): string[] {
  const missing = new Set<string>();
  const reference =
    nonEmptyText(fields.primary_reference_number) ??
    nonEmptyText(fields.bill_of_lading_number) ??
    nonEmptyText(fields.house_bill_of_lading_number) ??
    nonEmptyText(fields.air_waybill_number) ??
    nonEmptyText(fields.invoice_number) ??
    nonEmptyText(fields.booking_reference) ??
    nonEmptyText(fields.shipment_reference) ??
    nonEmptyText(fields.tracking_number);

  if (!reference) missing.add("primary_reference_number");

  const shipper = nonEmptyText(fields.shipper);
  const consignee = nonEmptyText(fields.consignee);
  if (!shipper && !consignee) missing.add("shipper_or_consignee");

  if (documentType === "bill_of_lading" || documentType === "air_waybill") {
    if (!shipper) missing.add("shipper");
    if (!consignee) missing.add("consignee");
    if (!nonEmptyText(fields.origin_port)) missing.add("origin_port");
    if (!nonEmptyText(fields.destination_port)) missing.add("destination_port");
  } else if (documentType === "consignment_note" || documentType === "delivery_order") {
    if (!shipper) missing.add("shipper");
    if (!consignee) missing.add("consignee");
    if (!nonEmptyText(fields.origin_port)) missing.add("origin_port");
    if (!nonEmptyText(fields.destination_port)) missing.add("destination_port");
    const packageCount = finiteNumber(fields.package_count);
    const grossWeight = finiteNumber(fields.gross_weight);
    const hasPackageCount = packageCount !== null && Number.isInteger(packageCount) && packageCount >= 0;
    const hasValidGrossWeight = grossWeight !== null && grossWeight > 0
      && ["kg", "lb", "mt", "ton"].includes(String(fields.weight_unit ?? "").toLowerCase());
    if (!hasPackageCount && !hasValidGrossWeight) {
      missing.add("package_count_or_gross_weight");
    }
  } else if (documentType === "commercial_invoice") {
    if (!shipper) missing.add("shipper");
    if (!consignee) missing.add("consignee");
    const amount = finiteNumber(fields.declared_value);
    if (amount === null || amount < 0) missing.add("declared_value");
    if (!isThreeLetterCurrencyCode(fields.declared_currency)) missing.add("declared_currency");
  } else if (documentType === "packing_list") {
    const packages = finiteNumber(fields.package_count);
    if (packages === null || !Number.isInteger(packages) || packages < 0) missing.add("package_count");
    const grossWeight = finiteNumber(fields.gross_weight);
    if (grossWeight === null || grossWeight <= 0) missing.add("gross_weight");
    if (!["kg", "lb", "mt", "ton"].includes(String(fields.weight_unit ?? ""))) missing.add("weight_unit");
  } else if (documentType === "customs_declaration") {
    if (!shipper) missing.add("shipper");
    if (!consignee) missing.add("consignee");
    if (stringArray(fields.hs_codes).length === 0) missing.add("hs_codes");
  } else {
    missing.add("document_type_requires_manual_classification");
  }

  const grossWeight = finiteNumber(fields.gross_weight);
  const netWeight = finiteNumber(fields.net_weight);
  const grossKg = finiteNumber(fields.gross_weight_kg)
    ?? normalizeWeightToKg(grossWeight, nonEmptyText(fields.weight_unit));
  const netKg = finiteNumber(fields.net_weight_kg)
    ?? normalizeWeightToKg(netWeight, nonEmptyText(fields.net_weight_unit) ?? nonEmptyText(fields.weight_unit));
  if (grossKg !== null && netKg !== null && netKg > grossKg) {
    missing.add("net_weight_exceeds_gross_weight");
  } else {
    const grossUnit = nonEmptyText(fields.weight_unit)?.toLowerCase();
    const netUnit = nonEmptyText(fields.net_weight_unit)?.toLowerCase() ?? grossUnit;
    if (grossWeight !== null && netWeight !== null && grossUnit && grossUnit === netUnit && netWeight > grossWeight) {
      missing.add("net_weight_exceeds_gross_weight");
    }
  }

  if (shouldValidateISO6346(documentType, fields)) {
    const invalidContainers = stringArray(fields.container_numbers)
      .filter((containerNumber) => !validateISO6346ContainerNumber(containerNumber).valid);
    if (invalidContainers.length > 0) missing.add("container_numbers_invalid_check_digit");
  }

  return [...missing];
}
