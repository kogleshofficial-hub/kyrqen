import type { TradeValidationInput } from "./tradeSchemas.ts";

export type TradeDocumentCandidate = {
  fileName: string;
  extractedData: Record<string, unknown>;
};

type IncotermParts = NonNullable<TradeValidationInput["incoterms"]>;

const INCOTERM_PATTERN = /\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/i;
const VALID_MODES = new Set(["sea", "inland_waterway", "air", "road", "rail", "multimodal"]);
const VALID_CONTAINER_TYPES = new Set(["20GP", "40GP", "40HC"]);
const VALID_UNLOCODE_PATTERN = /^[A-Z]{2}[A-Z2-9]{3}$/;

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length ? normalized : null;
}

function positiveNumber(value: unknown): number | undefined {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value.replace(/,/g, ""))
      : Number.NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function nonNegativeNumber(value: unknown): number | undefined {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value.replace(/,/g, ""))
      : Number.NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function weightUnit(value: unknown): "kg" | "lb" | "mt" | "ton" | undefined {
  const unit = text(value)?.toLowerCase().replace(/[.\s]/g, "");
  if (!unit) return undefined;
  if (["kg", "kgs", "kilogram", "kilograms"].includes(unit)) return "kg";
  if (["lb", "lbs", "pound", "pounds"].includes(unit)) return "lb";
  if (["mt", "tonne", "tonnes", "metricton", "metrictons"].includes(unit)) return "mt";
  if (["ton", "tons", "shortton", "shorttons"].includes(unit)) return "ton";
  return undefined;
}

function firstValue(
  documents: TradeDocumentCandidate[],
  keys: string[]
): unknown {
  for (const document of documents) {
    for (const key of keys) {
      const value = document.extractedData[key];
      if (value !== null && value !== undefined && value !== "") return value;
    }
  }
  return undefined;
}

function firstString(
  documents: TradeDocumentCandidate[],
  keys: string[]
): string | undefined {
  for (const document of documents) {
    for (const key of keys) {
      const value = text(document.extractedData[key]);
      if (value) return value;
    }
  }
  return undefined;
}

function parseIncoterms(
  documents: TradeDocumentCandidate[]
): IncotermParts | undefined {
  const raw = firstString(documents, ["incoterms", "trade_terms"]);
  if (!raw) return undefined;
  const match = INCOTERM_PATTERN.exec(raw);
  if (!match) return undefined;

  const code = match[1].toUpperCase() as IncotermParts["code"];
  const versionRaw = firstString(documents, ["incoterms_version", "trade_terms_version"]);
  const versionMatch = (versionRaw ?? raw).match(/\b(20\d{2})\b/);
  const explicitPlace = firstString(documents, [
    "incoterm_named_place",
    "named_place",
    "incoterms_named_place"
  ]);

  const suffix = raw.slice(match.index + match[0].length)
    .replace(/\bINCOTERMS?\s*20\d{2}\b/gi, "")
    .replace(/[()[\]{}]/g, " ")
    .replace(/^[\s,;:/\-]+|[\s,;:/\-]+$/g, "")
    .trim();
  const namedPlace = explicitPlace ?? (
    suffix.length >= 2 && !/^20\d{2}$/.test(suffix) ? suffix : undefined
  );

  const rawKind = firstString(documents, ["incoterm_named_place_kind", "named_place_kind"])?.toLowerCase();
  const namedPlaceKind = rawKind === "port" || rawKind === "place" ? rawKind : undefined;

  return {
    code,
    ...(versionMatch ? { version: versionMatch[1] } : {}),
    ...(namedPlace ? { namedPlace } : {}),
    ...(namedPlaceKind ? { namedPlaceKind } : {})
  };
}

function containerPlan(
  documents: TradeDocumentCandidate[],
  containerNumbers: string[]
): NonNullable<TradeValidationInput["containerPlan"]> {
  const lines: Array<{ type: "20GP" | "40GP" | "40HC"; quantity: number }> = [];
  for (const document of documents) {
    const rawPlan = document.extractedData.container_plan;
    if (Array.isArray(rawPlan)) {
      for (const entryValue of rawPlan) {
        const entry = record(entryValue);
        const type = text(entry?.type ?? entry?.container_type)?.toUpperCase();
        const quantity = positiveNumber(entry?.quantity);
        if (
          type && VALID_CONTAINER_TYPES.has(type)
          && quantity !== undefined && Number.isInteger(quantity)
        ) {
          lines.push({ type: type as "20GP" | "40GP" | "40HC", quantity });
        }
      }
    }
  }

  if (lines.length) return lines;
  const type = firstString(documents, ["container_type", "equipment_type"])?.toUpperCase();
  if (type && VALID_CONTAINER_TYPES.has(type) && containerNumbers.length) {
    return [{ type: type as "20GP" | "40GP" | "40HC", quantity: containerNumbers.length }];
  }
  return [];
}

/**
 * Projects only explicitly extracted freight values into the trade validator.
 * It does not infer missing transport modes, container sizes, named places,
 * location codes, weight units or item references.
 */
export function buildTradeValidationInput(
  documents: TradeDocumentCandidate[]
): TradeValidationInput {
  const validDocuments = documents.filter((document) => document && record(document.extractedData));
  const allContainers = validDocuments.flatMap((document) => {
    const raw = document.extractedData.container_numbers;
    return Array.isArray(raw)
      ? raw.map(text).filter((value): value is string => Boolean(value))
      : [];
  });
  const containerNumbers = [...new Set(allContainers.map((value) => value.replace(/[\s-]/g, "").toUpperCase()))];

  const hsCodes = [...new Set(validDocuments.flatMap((document) => {
    const raw = document.extractedData.hs_codes;
    return Array.isArray(raw)
      ? raw.map(text).filter((value): value is string => Boolean(value))
      : [];
  }))].slice(0, 500);

  const hsCodeComparisons = validDocuments.flatMap((document) => {
    const items = document.extractedData.line_items;
    if (!Array.isArray(items)) return [];
    return items.flatMap((itemValue) => {
      const item = record(itemValue);
      const itemReference = text(item?.item_reference ?? item?.item_no ?? item?.line_reference);
      const code = text(item?.hs_code);
      if (!itemReference || !code) return [];
      return [{
        itemReference,
        sourceDocument: document.fileName.slice(0, 160) || "Source document",
        code
      }];
    });
  }).slice(0, 2_000);

  const transportModeRaw = firstString(validDocuments, ["transport_mode", "mode_of_transport"])?.toLowerCase();
  const transportMode = transportModeRaw && VALID_MODES.has(transportModeRaw)
    ? transportModeRaw as TradeValidationInput["transportMode"]
    : undefined;

  const grossWeightValue = positiveNumber(firstValue(validDocuments, ["gross_weight"]));
  const grossUnit = weightUnit(firstValue(validDocuments, ["weight_unit", "gross_weight_unit"]));
  const netWeightValue = positiveNumber(firstValue(validDocuments, ["net_weight"]));
  const netUnit = weightUnit(firstValue(validDocuments, ["net_weight_unit", "weight_unit"]));
  const volumeCbm = nonNegativeNumber(firstValue(validDocuments, ["measurement_cbm", "volume_cbm"]));

  const originRaw = firstString(validDocuments, ["origin_unlocode"]);
  const destinationRaw = firstString(validDocuments, ["destination_unlocode"]);
  const originUnlocode = originRaw?.replace(/\s+/g, "").toUpperCase();
  const destinationUnlocode = destinationRaw?.replace(/\s+/g, "").toUpperCase();

  return {
    ...(transportMode ? { transportMode } : {}),
    containerNumbers: containerNumbers.slice(0, 100),
    containerPlan: containerPlan(validDocuments, containerNumbers),
    ...(grossWeightValue !== undefined && grossUnit
      ? { grossWeight: { value: grossWeightValue, unit: grossUnit } }
      : {}),
    ...(netWeightValue !== undefined && netUnit
      ? { netWeight: { value: netWeightValue, unit: netUnit } }
      : {}),
    ...(volumeCbm !== undefined ? { volumeCbm } : {}),
    ...(originUnlocode && VALID_UNLOCODE_PATTERN.test(originUnlocode) ? { originUnlocode } : {}),
    ...(destinationUnlocode && VALID_UNLOCODE_PATTERN.test(destinationUnlocode) ? { destinationUnlocode } : {}),
    ...(parseIncoterms(validDocuments) ? { incoterms: parseIncoterms(validDocuments) } : {}),
    hsCodes,
    hsCodeComparisons
  };
}
