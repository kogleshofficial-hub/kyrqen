import { validateISO6346ContainerNumber } from "./compliance/iso6346.ts";
import type {
  LogisticsDocumentType,
  LogisticsFieldValues,
  LogisticsValidationResult
} from "../types/logistics.ts";

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function validateLogisticsDocument(
  data: LogisticsFieldValues
): LogisticsValidationResult {
  const missing = new Set<string>();
  const warnings: string[] = [];
  const documentType = data.document_type as LogisticsDocumentType | "other" | "unknown";

  if (!hasText(data.primary_reference_number)) {
    missing.add("primary_reference_number");
  }

  if (!hasText(data.shipper_or_seller) && !hasText(data.consignee_or_buyer)) {
    missing.add("shipper_or_seller_or_consignee_or_buyer");
  }

  if (!Array.isArray(data.container_numbers)) {
    warnings.push("Container number extraction was not an array; no container identifiers were validated.");
  } else if (documentType === "bill_of_lading") {
    for (const rawNumber of data.container_numbers) {
      const containerNumber = typeof rawNumber === "string" ? rawNumber : "";
      const result = validateISO6346ContainerNumber(containerNumber);
      if (!result.valid) {
        warnings.push(
          "Container " + (containerNumber || "(blank)") +
          " failed ISO 6346 validation. Verify the printed identifier; Kyrqen did not alter it."
        );
      }
    }
  }

  const requireText = (key: keyof LogisticsFieldValues, label: string): void => {
    if (!hasText(data[key])) missing.add(label);
  };

  const requirePositiveWeightOrPackages = (): void => {
    const packageCountValid = typeof data.package_count === "number"
      && Number.isSafeInteger(data.package_count)
      && data.package_count >= 0;
    const weightValid = isPositive(data.gross_weight_kg);
    if (!packageCountValid && !weightValid) {
      missing.add("package_count_or_gross_weight_kg");
    }
  };

  switch (documentType) {
    case "bill_of_lading":
      requireText("shipper_or_seller", "shipper_or_seller");
      requireText("consignee_or_buyer", "consignee_or_buyer");
      requireText("origin", "origin");
      requireText("destination", "destination");
      break;

    case "consignment_note":
    case "delivery_order":
      requireText("origin", "origin");
      requireText("destination", "destination");
      requirePositiveWeightOrPackages();
      if (hasText(data.vehicle_plate_number) && data.vehicle_plate_number.length > 40) {
        warnings.push("Vehicle registration value is unusually long. Verify it against the source.");
      }
      break;

    case "commercial_invoice":
      requireText("shipper_or_seller", "shipper_or_seller");
      requireText("consignee_or_buyer", "consignee_or_buyer");
      if (!isFiniteNonNegative(data.total_amount)) missing.add("total_amount");
      if (!hasText(data.currency) || !/^[A-Z]{3}$/.test(data.currency)) {
        missing.add("currency");
      }
      break;

    case "packing_list":
      if (!Number.isSafeInteger(data.package_count) || (data.package_count ?? -1) < 0) {
        missing.add("package_count");
      }
      if (!isPositive(data.gross_weight_kg)) {
        missing.add("gross_weight_kg");
      }
      break;

    case "air_waybill":
      requireText("shipper_or_seller", "shipper_or_seller");
      requireText("consignee_or_buyer", "consignee_or_buyer");
      requireText("origin", "origin");
      requireText("destination", "destination");
      break;

    case "customs_declaration":
      requireText("shipper_or_seller", "shipper_or_seller");
      requireText("consignee_or_buyer", "consignee_or_buyer");
      break;

    case "other":
    case "unknown":
      if (!hasText(data.primary_reference_number)) {
        missing.add("primary_reference_number");
      }
      break;
  }

  if (data.total_amount !== null && !isFiniteNonNegative(data.total_amount)) {
    warnings.push("Declared total is not a finite non-negative amount.");
  }
  if (data.currency && !/^[A-Z]{3}$/.test(data.currency)) {
    warnings.push("Currency is not a valid three-letter uppercase currency code.");
  }
  if (isPositive(data.gross_weight_kg) && data.package_count !== null &&
    (!Number.isSafeInteger(data.package_count) || data.package_count < 0)) {
    warnings.push("Package count is not a non-negative whole number.");
  }

  const missingFields = [...missing];
  return {
    valid: missingFields.length === 0,
    missing_fields: missingFields,
    warnings: [...new Set(warnings)]
  };
}
