export const LOGISTICS_DOCUMENT_TYPES = [
  "consignment_note",
  "commercial_invoice",
  "delivery_order",
  "packing_list",
  "bill_of_lading",
  "air_waybill",
  "customs_declaration"
] as const;

export type LogisticsDocumentType = (typeof LOGISTICS_DOCUMENT_TYPES)[number];
export type TransportMode = "sea" | "road" | "air" | "multimodal" | "unknown";
export type EvidenceConfidence = "high" | "medium" | "unverified" | "not_present";

export type LogisticsField<T> = {
  value: T | null;
  confidence: EvidenceConfidence;
  source_snippet: string | null;
};

export type LogisticsFieldValues = {
  document_type: LogisticsDocumentType | "other" | "unknown";
  primary_reference_number: string | null;
  transport_mode: TransportMode;
  shipper_or_seller: string | null;
  consignee_or_buyer: string | null;
  origin: string | null;
  destination: string | null;
  vehicle_plate_number: string | null;
  driver_name: string | null;
  vessel_or_flight: string | null;
  container_numbers: string[];
  package_count: number | null;
  gross_weight_kg: number | null;
  total_amount: number | null;
  currency: string | null;
  trade_terms: string | null;
};

export type LogisticsFieldRecords = {
  [K in keyof LogisticsFieldValues]: LogisticsField<LogisticsFieldValues[K]>;
};

export type LogisticsValidationResult = {
  valid: boolean;
  missing_fields: string[];
  warnings: string[];
};

const PLACEHOLDER_VALUES = new Set([
  "n/a", "na", "none", "unknown", "not provided", "not available", "tba", "tbd", "—", "-"
]);

export function normalizeLogisticsValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized || PLACEHOLDER_VALUES.has(normalized.toLowerCase())) return null;
  return normalized.slice(0, 2000);
}

function normalizedSearchValue(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function createLogisticsFieldRecords(
  values: LogisticsFieldValues,
  sourceText: string,
  explicitSnippets: Partial<Record<keyof LogisticsFieldValues, string>> = {}
): LogisticsFieldRecords {
  const lines = sourceText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const output: Record<keyof LogisticsFieldValues, LogisticsField<unknown>> = {} as Record<
    keyof LogisticsFieldValues,
    LogisticsField<unknown>
  >;

  for (const key of Object.keys(values) as Array<keyof LogisticsFieldValues>) {
    const value = values[key];
    const candidates: unknown[] = Array.isArray(value) ? value : [value];
    const needles = candidates.map(normalizedSearchValue).filter((item) => item.length >= 3);
    const explicit = normalizeLogisticsValue(explicitSnippets[key]);
    const matched = explicit ?? lines.find((line) => {
      const normalizedLine = normalizedSearchValue(line);
      return needles.some((needle) => normalizedLine.includes(needle));
    }) ?? null;
    const present = value !== null && value !== undefined && value !== "" &&
      !(Array.isArray(value) && value.length === 0);
    output[key] = {
      value,
      confidence: !present ? "not_present" : explicit ? "high" : matched ? "medium" : "unverified",
      source_snippet: matched ? matched.slice(0, 500) : null
    };
  }

  return output as LogisticsFieldRecords;
}

export function logisticsDocumentTypeLabel(value: string): string {
  const labels: Record<string, string> = {
    consignment_note: "Consignment Note",
    commercial_invoice: "Commercial Invoice",
    delivery_order: "Delivery Order",
    packing_list: "Packing List",
    bill_of_lading: "Bill of Lading",
    air_waybill: "Air Waybill",
    customs_declaration: "Customs Declaration",
    other: "Other",
    unknown: "Unclassified"
  };
  return labels[value] ?? value.replaceAll("_", " ");
}
