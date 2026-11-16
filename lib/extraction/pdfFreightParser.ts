import { extractText, getDocumentProxy } from "unpdf";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";

const MAX_PDF_PAGES = 40;
const MAX_TEXT_CHARACTERS = 32_000;
const MAX_IMAGE_PIXELS = 16_777_216;

export type DeterministicFreightExtraction = {
  document_type: "bill_of_lading" | "commercial_invoice" | "packing_list" | "customs_declaration" | "other" | "unknown";
  shipment_reference: string | null;
  tracking_number: string | null;
  carrier: string | null;
  vessel_or_flight_number: string | null;
  shipper: string | null;
  consignee: string | null;
  origin_port: string | null;
  destination_port: string | null;
  container_numbers: string[];
  gross_weight: number | null;
  weight_unit: string | null;
  incoterms: string | null;
  cargo_description: string | null;
};

export type DeterministicPdfParseResult = {
  totalPages: number;
  textCharacters: number;
  extraction: DeterministicFreightExtraction;
  invalidContainerNumbers: Array<{
    containerNumber: string;
    calculatedCheckDigit: number;
    suggestedCorrection: string;
  }>;
  warnings: string[];
};

const INCOTERMS_2020 = new Set([
  "EXW", "FCA", "FAS", "FOB", "CFR", "CIF",
  "CPT", "CIP", "DAP", "DPU", "DDP"
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanValue(value: string | null | undefined): string | null {
  const cleaned = value?.replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s:;,#|.-]+|[\s;,#|]+$/g, "")
    .trim();
  return cleaned ? cleaned.slice(0, 240) : null;
}

function splitLines(text: string): string[] {
  return text
    .replace(/\r/g, "\n")
    .replace(/[\t\u00a0]+/g, " ")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function labelledValue(lines: string[], labels: readonly string[]): string | null {
  const labelPattern = labels.map(escapeRegex).join("|");
  const expression = new RegExp(
    "^\\s*(?:" + labelPattern + ")\\s*(?::|#|=|-)?\\s*(.*?)\\s*$",
    "i"
  );

  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(expression);
    if (!match) continue;

    const inlineValue = cleanValue(match[1]);
    if (inlineValue) return inlineValue;

    const nextLine = cleanValue(lines[index + 1]);
    if (nextLine && nextLine.length <= 240) return nextLine;
  }

  return null;
}

function documentType(text: string): DeterministicFreightExtraction["document_type"] {
  const upper = text.toUpperCase();

  if (/PACKING\s+LIST/.test(upper)) return "packing_list";
  if (/COMMERCIAL\s+INVOICE/.test(upper)) return "commercial_invoice";
  if (/BILL\s+OF\s+LADING|SEA\s+WAYBILL|\bB\s*\/\s*L\b/.test(upper)) return "bill_of_lading";
  if (/CUSTOMS\s+DECLARATION|IMPORT\s+DECLARATION|EXPORT\s+DECLARATION/.test(upper)) return "customs_declaration";

  return "unknown";
}

function parseWeight(lines: string[]): { value: number | null; unit: string | null } {
  const value = labelledValue(lines, [
    "Gross Weight", "Gross Wt", "Total Gross Weight", "Gross Mass"
  ]);

  if (!value) return { value: null, unit: null };

  const match = value.match(/([0-9][0-9,]*(?:\.\d+)?)\s*(KGS?|KG|LBS?|LB|MT|TONNES?|TONS?)\b/i);
  if (!match) return { value: null, unit: null };

  const number = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(number) || number <= 0) return { value: null, unit: null };

  const rawUnit = match[2].toUpperCase();
  const unit = ["KG", "KGS"].includes(rawUnit) ? "kg"
    : ["LB", "LBS"].includes(rawUnit) ? "lb"
      : ["MT", "TONNE", "TONNES"].includes(rawUnit) ? "mt"
        : "ton";

  return { value: number, unit };
}

function extractContainerNumbers(text: string): string[] {
  const candidates = new Set<string>();
  let insideContainerSection = false;

  for (const line of splitLines(text)) {
    if (/\b(container|equipment|cntr)\b/i.test(line)) {
      insideContainerSection = true;
    } else if (/^(seal|gross weight|net weight|measurement|volume|description|packages|marks|remarks|freight|vessel|voyage|shipper|consignee)\b/i.test(line)) {
      insideContainerSection = false;
    }

    const hasExplicitContainerContext = /\b(container|equipment|cntr)\b/i.test(line);
    if (!insideContainerSection && !hasExplicitContainerContext) continue;

    const matches = line.toUpperCase().match(/\b[A-Z]{4}[\s-]?\d{7}\b/g) ?? [];
    for (const match of matches) {
      candidates.add(match.replace(/[\s-]/g, ""));
    }
  }

  return [...candidates].slice(0, 100);
}

function extractIncoterm(lines: string[], text: string): string | null {
  const labelled = labelledValue(lines, ["Incoterms", "Incoterm", "Trade Terms", "Delivery Terms"]);
  const source = labelled ?? text;
  const match = source.match(/\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/i);
  if (!match) return null;

  const code = match[1].toUpperCase();
  return INCOTERMS_2020.has(code) ? code : null;
}

function extractHsCargoDescription(lines: string[]): string | null {
  return labelledValue(lines, [
    "Description of Goods", "Cargo Description", "Goods Description", "Commodity Description"
  ]);
}

function extractFromText(text: string): DeterministicPdfParseResult["extraction"] {
  const lines = splitLines(text);
  const trackingNumber = labelledValue(lines, [
    "Master Bill of Lading No", "Master B/L No", "MBL No", "House Bill of Lading No",
    "House B/L No", "HBL No", "Bill of Lading No", "B/L No", "BL No",
    "Waybill No", "Waybill Number", "Tracking No", "Tracking Number"
  ]);

  const shipmentReference = labelledValue(lines, [
    "Shipment Reference", "Shipment Ref", "Booking Reference", "Booking No",
    "Job Reference", "Job No", "File Reference", "File No"
  ]);

  const vessel = labelledValue(lines, [
    "Vessel/Voyage", "Vessel and Voyage", "Vessel Name", "Vessel",
    "Flight Number", "Flight No"
  ]);

  const carrier = labelledValue(lines, [
    "Ocean Carrier", "Shipping Line", "Carrier", "Vessel Operator"
  ]);

  const origin = labelledValue(lines, [
    "Port of Loading", "Port of Load", "Loading Port", "Place of Receipt", "Origin Port"
  ]);

  const destination = labelledValue(lines, [
    "Port of Discharge", "Port of Discharge (POD)", "Discharge Port",
    "Final Destination", "Place of Delivery", "Destination Port"
  ]);

  const shipper = labelledValue(lines, ["Shipper", "Exporter", "Consignor"]);
  const consignee = labelledValue(lines, ["Consignee", "Importer", "Buyer"]);
  const weight = parseWeight(lines);
  const containers = extractContainerNumbers(text);
  const incoterms = extractIncoterm(lines, text);

  return {
    document_type: documentType(text),
    shipment_reference: shipmentReference,
    tracking_number: trackingNumber?.split(/[;,|]/)[0]?.trim() ?? null,
    carrier: carrier?.split(/[;,|]/)[0]?.trim() ?? null,
    vessel_or_flight_number: vessel?.split(/[;,|]/)[0]?.trim() ?? null,
    shipper,
    consignee,
    origin_port: origin?.split(/[;,|]/)[0]?.trim() ?? null,
    destination_port: destination?.split(/[;,|]/)[0]?.trim() ?? null,
    container_numbers: containers,
    gross_weight: weight.value,
    weight_unit: weight.unit,
    incoterms,
    cargo_description: extractHsCargoDescription(lines)
  };
}

/**
 * Extracts embedded text from a PDF using PDF.js through unpdf.
 * No PDF bytes are sent to an AI provider by this fallback.
 * Scanned image-only PDFs require OCR and are deliberately not guessed.
 */
export async function parseFreightPdfDeterministically(
  pdfBytes: Uint8Array
): Promise<DeterministicPdfParseResult> {
  const pdf = await getDocumentProxy(pdfBytes, {
    maxImageSize: MAX_IMAGE_PIXELS,
    isEvalSupported: false
  });

  try {
    if (pdf.numPages < 1 || pdf.numPages > MAX_PDF_PAGES) {
      throw new Error("PDF_PAGE_LIMIT: Kyrqen accepts PDFs with 1–40 pages in this release.");
    }

    const extracted = await extractText(pdf, { mergePages: true });
    const text = (typeof extracted.text === "string" ? extracted.text : extracted.text.join("\n"))
      .replace(/\u0000/g, "")
      .trim();

    if (text.length > MAX_TEXT_CHARACTERS) {
      throw new Error("PDF_TEXT_LIMIT: This document contains more than 32,000 characters of extractable text.");
    }

    const extraction = extractFromText(text);
    const invalidContainerNumbers = extraction.container_numbers
      .map((containerNumber) => ({
        containerNumber,
        validation: validateISO6346ContainerNumber(containerNumber)
      }))
      .filter((item) => !item.validation.valid)
      .map((item) => ({
        containerNumber: item.containerNumber,
        calculatedCheckDigit: item.validation.calculatedCheckDigit ?? -1,
        suggestedCorrection: item.validation.suggestedCorrection ?? ""
      }));

    const warnings: string[] = [];
    if (text.length < 80) {
      warnings.push("No readable text layer was found. This may be a scanned PDF and requires OCR or manual review.");
    }
    if (invalidContainerNumbers.length > 0) {
      warnings.push("One or more extracted container numbers failed the ISO 6346 check-digit test. Verify them against the source.");
    }

    return {
      totalPages: pdf.numPages,
      textCharacters: text.length,
      extraction,
      invalidContainerNumbers,
      warnings
    };
  } finally {
    await pdf.destroy();
  }
}
