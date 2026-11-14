import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export type FreightEvidence = {
  page: number;
  quote: string;
  method: "label_match" | "pattern_match";
  checksumValid?: boolean;
};

export type LocalFreightExtraction = {
  engine: "kyrqen-local-freight-v0.1";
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
  weight_unit: "kg" | "lb" | "mt" | "ton" | null;
  incoterms: string | null;
  cargo_description: string | null;
  evidence: Record<string, FreightEvidence[]>;
  warnings: string[];
  page_count: number;
  text_characters: number;
};

type PageText = { page: number; text: string; lines: string[] };
const MAX_PAGES = 30;
const MAX_TEXT_CHARS = 180_000;
const MAX_QUOTE_CHARS = 220;

function clean(value: string | null | undefined, max = 500): string | null {
  if (!value) return null;
  const result = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return result ? result.slice(0, max) : null;
}

function normalizeLines(items: Array<{ str?: string; transform?: number[] }>): string[] {
  const positioned = items
    .filter((item) => typeof item.str === "string" && item.str.trim())
    .map((item) => ({
      text: item.str!.replace(/\s+/g, " ").trim(),
      y: Math.round((item.transform?.[5] ?? 0) / 2) * 2,
      x: item.transform?.[4] ?? 0,
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const rows: Array<{ y: number; parts: Array<{ x: number; text: string }> }> = [];
  for (const item of positioned) {
    let row = rows.find((candidate) => Math.abs(candidate.y - item.y) <= 2);
    if (!row) {
      row = { y: item.y, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x: item.x, text: item.text });
  }

  return rows
    .sort((a, b) => b.y - a.y)
    .map((row) => row.parts.sort((a, b) => a.x - b.x).map((part) => part.text).join(" ").trim())
    .filter(Boolean);
}

async function readPdfPages(buffer: Buffer): Promise<PageText[]> {
  const task = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
    verbosity: 0,
  });
  const pdf = await task.promise;
  try {
    if (pdf.numPages < 1) throw new Error("The PDF contains no pages.");
    if (pdf.numPages > MAX_PAGES) {
      throw new Error("This no-key extraction mode supports up to " + MAX_PAGES + " pages per PDF.");
    }

    const pages: PageText[] = [];
    let totalCharacters = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      try {
        const content = await page.getTextContent();
        const lines = normalizeLines(content.items as Array<{ str?: string; transform?: number[] }>);
        const text = lines.join("\n");
        totalCharacters += text.length;
        if (totalCharacters > MAX_TEXT_CHARS) {
          throw new Error("The PDF contains too much embedded text for one extraction request.");
        }
        pages.push({ page: pageNumber, text, lines });
      } finally {
        page.cleanup();
      }
    }
    return pages;
  } finally {
    await pdf.destroy();
  }
}

function evidenceFor(page: PageText, value: string, method: FreightEvidence["method"], checksumValid?: boolean): FreightEvidence {
  const normalized = page.text.replace(/\s+/g, " ");
  const at = normalized.toLowerCase().indexOf(value.toLowerCase());
  const start = at >= 0 ? Math.max(0, at - 70) : 0;
  return {
    page: page.page,
    quote: normalized.slice(start, Math.min(normalized.length, start + MAX_QUOTE_CHARS)),
    method,
    ...(checksumValid === undefined ? {} : { checksumValid }),
  };
}

function findLabel(
  pages: PageText[],
  label: RegExp,
  field: string,
  evidence: Record<string, FreightEvidence[]>,
  maxLength = 140,
): string | null {
  for (const page of pages) {
    for (let index = 0; index < page.lines.length; index += 1) {
      const line = page.lines[index];
      const match = label.exec(line);
      if (!match) continue;
      let candidate = line.slice(match.index + match[0].length).replace(/^\s*[:#\-–.]\s*/, "").trim();
      if (!candidate) {
        const next = page.lines[index + 1]?.trim() ?? "";
        if (next && !/^(?:port of|place of|final destination|gross weight|net weight|container|vessel|voyage|shipper|consignee|booking|bill of lading|b\/l no)/i.test(next)) {
          candidate = next;
        }
      }
      candidate = clean(candidate, maxLength);
      if (!candidate || candidate.length > maxLength) continue;
      evidence[field] = [evidenceFor(page, candidate, "label_match")];
      return candidate;
    }
  }
  return null;
}

const ISO6346_VALUES: Record<string, number> = {
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19, J: 20,
  K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29, S: 30, T: 31,
  U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38,
};

function isValidContainerNumber(value: string): boolean {
  if (!/^[A-Z]{3}[UJZ]\d{7}$/.test(value)) return false;
  let sum = 0;
  for (let index = 0; index < 10; index += 1) {
    const character = value[index];
    const numericValue = /\d/.test(character) ? Number(character) : ISO6346_VALUES[character];
    if (numericValue === undefined) return false;
    sum += numericValue * (2 ** index);
  }
  return (sum % 11) % 10 === Number(value[10]);
}

function documentType(text: string): LocalFreightExtraction["document_type"] {
  const value = text.toUpperCase();
  if (/BILL\s+OF\s+LADING|\bB\/L\b|SEA\s+WAYBILL/.test(value)) return "bill_of_lading";
  if (/COMMERCIAL\s+INVOICE|TAX\s+INVOICE/.test(value)) return "commercial_invoice";
  if (/PACKING\s+LIST|PACKING\s+SPECIFICATION/.test(value)) return "packing_list";
  if (/CUSTOMS\s+DECLARATION|CUSTOMS\s+ENTRY|SAD\s+FORM/.test(value)) return "customs_declaration";
  return "unknown";
}

export async function extractFreightPdfLocally(buffer: Buffer): Promise<LocalFreightExtraction> {
  const pages = await readPdfPages(buffer);
  const combined = pages.map((page) => page.text).join("\n\n");
  if (combined.replace(/\s/g, "").length < 30) {
    throw new Error("No usable embedded PDF text was found. This may be a scanned PDF; OCR is not enabled in no-key mode.");
  }

  const evidence: Record<string, FreightEvidence[]> = {};
  const warnings: string[] = [];
  const shipmentReference = findLabel(
    pages,
    /\b(?:BILL\s+OF\s+LADING\s+(?:NO\.?|NUMBER)|B\/L\s*(?:NO\.?|NUMBER)?|BOOKING\s*(?:NO\.?|NUMBER)?|SHIPMENT\s+REFERENCE)\b/i,
    "shipment_reference", evidence, 80,
  );
  const trackingNumber = findLabel(
    pages,
    /\b(?:CARRIER\s+)?TRACKING\s*(?:NO\.?|NUMBER|#)?\b/i,
    "tracking_number", evidence, 80,
  );
  const carrier = findLabel(pages, /\b(?:CARRIER|SHIPPING\s+LINE|OCEAN\s+CARRIER)\b/i, "carrier", evidence, 100);
  const vessel = findLabel(pages, /\b(?:VESSEL(?:\s*\/\s*VOYAGE)?|FLIGHT\s*(?:NO\.?|NUMBER)?)\b/i, "vessel_or_flight_number", evidence, 100);
  const shipper = findLabel(pages, /^\s*(?:SHIPPER|EXPORTER)\b/i, "shipper", evidence, 160);
  const consignee = findLabel(pages, /^\s*(?:CONSIGNEE|IMPORTER)\b/i, "consignee", evidence, 160);
  const originPort = findLabel(pages, /\b(?:PORT\s+OF\s+LOADING|LOADING\s+PORT|PLACE\s+OF\s+RECEIPT)\b/i, "origin_port", evidence, 140);
  const destinationPort = findLabel(pages, /\b(?:PORT\s+OF\s+DISCHARGE|DISCHARGE\s+PORT|FINAL\s+DESTINATION)\b/i, "destination_port", evidence, 140);
  const cargoDescription = findLabel(
    pages,
    /\b(?:DESCRIPTION\s+OF\s+GOODS|GOODS\s+DESCRIPTION|CARGO\s+DESCRIPTION|DESCRIPTION\s+OF\s+CARGO)\b/i,
    "cargo_description", evidence, 240,
  );

  const candidates = new Map<string, { page: PageText; valid: boolean }>();
  for (const page of pages) {
    for (const match of page.text.toUpperCase().matchAll(/\b[A-Z]{3}[UJZ]\s*\d{7}\b/g)) {
      const value = match[0].replace(/\s/g, "");
      if (!candidates.has(value)) candidates.set(value, { page, valid: isValidContainerNumber(value) });
    }
  }

  const containerNumbers: string[] = [];
  const invalidContainerCandidates: string[] = [];
  for (const [value, candidate] of candidates) {
    if (candidate.valid) containerNumbers.push(value);
    else invalidContainerCandidates.push(value);
  }
  if (containerNumbers.length) {
    evidence.container_numbers = containerNumbers.slice(0, 30).map((value) =>
      evidenceFor(candidates.get(value)!.page, value, "pattern_match", true),
    );
  }
  if (invalidContainerCandidates.length) {
    evidence.container_number_candidates = invalidContainerCandidates.slice(0, 30).map((value) =>
      evidenceFor(candidates.get(value)!.page, value, "pattern_match", false),
    );
    warnings.push("Some container-number candidates failed the ISO 6346 check digit and were not accepted.");
  }

  let grossWeight: number | null = null;
  let weightUnit: LocalFreightExtraction["weight_unit"] = null;
  for (const page of pages) {
    const match = page.text.match(/\b(?:GROSS\s+WEIGHT|TOTAL\s+GROSS\s+WEIGHT|TOTAL\s+WEIGHT)\b\s*[:\-]?\s*([\d,]+(?:\.\d+)?)\s*(KGS?|KG|KILOGRAMS?|LBS?|LB|MT|TONS?)\b/i);
    if (!match) continue;
    const amount = Number(match[1].replace(/,/g, ""));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    grossWeight = amount;
    const unit = match[2].toLowerCase();
    weightUnit = unit.startsWith("kg") || unit.startsWith("kilo") ? "kg"
      : unit.startsWith("lb") ? "lb"
      : unit === "mt" ? "mt" : "ton";
    evidence.gross_weight = [evidenceFor(page, match[0], "pattern_match")];
    break;
  }

  let incoterms: string | null = null;
  for (const page of pages) {
    const match = page.text.match(/\b(EXW|FCA|CPT|CIP|DAP|DPU|DDP|FAS|FOB|CFR|CIF)(?:\s+(?:19|20)\d{2})?\b/i);
    if (!match) continue;
    incoterms = match[1].toUpperCase();
    evidence.incoterms = [evidenceFor(page, match[0], "pattern_match")];
    break;
  }

  if (!shipmentReference) warnings.push("No clearly labelled shipment reference was found.");
  if (!trackingNumber) warnings.push("No clearly labelled carrier tracking number was found; container numbers were not substituted.");
  if (!originPort || !destinationPort) warnings.push("One or both ports were not found from a clearly labelled source field.");
  if (!containerNumbers.length) warnings.push("No container number passed the ISO 6346 checksum.");
  warnings.push("This is deterministic PDF text extraction, not a trained AI model. Verify every field against the source PDF.");

  return {
    engine: "kyrqen-local-freight-v0.1",
    document_type: documentType(combined),
    shipment_reference: shipmentReference,
    tracking_number: trackingNumber,
    carrier,
    vessel_or_flight_number: vessel,
    shipper,
    consignee,
    origin_port: originPort,
    destination_port: destinationPort,
    container_numbers: containerNumbers.slice(0, 30),
    gross_weight: grossWeight,
    weight_unit: weightUnit,
    incoterms,
    cargo_description: cargoDescription,
    evidence,
    warnings,
    page_count: pages.length,
    text_characters: combined.length,
  };
}
