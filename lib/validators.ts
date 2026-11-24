import { validateISO6346ContainerNumber } from "./compliance/iso6346.ts";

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

export function shouldValidateISO6346(documentType: string, fields: Record<string, unknown>): boolean {
  if (documentType === "bill_of_lading") return true;
  if (fields.transport_mode !== "sea") return false;
  return ["packing_list", "delivery_order", "customs_declaration"].includes(documentType);
}

export function isThreeLetterCurrencyCode(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z]{3}$/.test(value.trim().toUpperCase());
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
