export type TariffCatalogueCandidate = {
  jurisdiction: string;
  tariff_code: string;
  description: string;
  duty_rate: number | null;
  duty_type: string;
  currency: string | null;
  effective_from: string;
  effective_until: string | null;
  source_name: string;
  source_url: string;
  source_version: string;
};

export type RankedTariffCandidate = TariffCatalogueCandidate & {
  relevance_score: number;
  relevance_label: "strong text match" | "possible text match" | "weak text match";
  score_disclaimer: string;
};

export type EvidenceReference = {
  fileName: string;
  pageNumber: number | null;
  lineNumber: number | null;
  sourceLine: string | null;
  boundingBox: { x: number; y: number; width: number; height: number } | null;
};

export type AmendmentDocument = {
  id: string;
  fileName: string;
  documentType: string;
  extractedData: Record<string, unknown>;
  fieldEvidence: Record<string, unknown>;
};

export type AmendmentDifference = {
  field: string;
  label: string;
  documents: Array<{
    fileName: string;
    value: string;
    evidence: EvidenceReference;
  }>;
};

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "by", "for", "from", "in", "is", "made",
  "of", "on", "or", "the", "to", "with", "item", "goods", "product"
]);

export function normalizeRiskValue(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function tokens(value: string): Set<string> {
  return new Set(
    value.toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .filter((token) => token.length > 1 && !STOP_WORDS.has(token))
  );
}

/**
 * This ranks descriptions against a user-provided tariff catalogue.
 * The score is lexical relevance, not a statistical probability or legal classification.
 */
export function rankTariffCandidates(
  description: string,
  candidates: TariffCatalogueCandidate[],
  jurisdiction: string,
  now = new Date()
): RankedTariffCandidate[] {
  const query = tokens(description);
  if (!description.trim() || query.size === 0) return [];

  const date = now.toISOString().slice(0, 10);
  return candidates
    .filter((candidate) =>
      candidate.jurisdiction.toUpperCase() === jurisdiction.toUpperCase()
      && candidate.effective_from <= date
      && (!candidate.effective_until || candidate.effective_until >= date)
    )
    .map((candidate) => {
      const candidateTokens = tokens(candidate.description);
      const intersection = [...query].filter((token) => candidateTokens.has(token)).length;
      const union = new Set([...query, ...candidateTokens]).size;
      const jaccard = union ? intersection / union : 0;
      const queryCoverage = query.size ? intersection / query.size : 0;
      const score = Math.max(0, Math.min(100, Math.round((jaccard * 0.65 + queryCoverage * 0.35) * 100)));
      return {
        ...candidate,
        relevance_score: score,
        relevance_label: score >= 70 ? "strong text match" as const
          : score >= 40 ? "possible text match" as const
            : "weak text match" as const,
        score_disclaimer: "Text relevance only. This is not a probability, HS classification ruling, duty calculation or customs approval."
      };
    })
    .filter((candidate) => candidate.relevance_score > 0)
    .sort((left, right) => right.relevance_score - left.relevance_score || left.tariff_code.localeCompare(right.tariff_code))
    .slice(0, 5);
}

/**
 * Parses RFC 4180-style CSV cells, including escaped quotes and multiline values.
 * Callers must apply their own byte and row limits before accepting the result.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"' && cell.length === 0) {
      quoted = true;
    } else if (char === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      row.push(cell.trim());
      cell = "";
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
    } else {
      cell += char;
    }
  }

  if (quoted) throw new Error("CSV contains an unterminated quoted field.");
  row.push(cell.trim());
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

function displayValue(value: unknown): string {
  if (Array.isArray(value)) return value.map((item) => String(item)).join(", ");
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function evidenceReference(document: AmendmentDocument, field: string): EvidenceReference {
  const raw = document.fieldEvidence[field];
  const evidence = raw && typeof raw === "object" && !Array.isArray(raw)
    ? raw as Record<string, unknown>
    : {};
  const box = evidence.bounding_box && typeof evidence.bounding_box === "object" && !Array.isArray(evidence.bounding_box)
    ? evidence.bounding_box as Record<string, unknown>
    : null;
  const validBox = box
    && ["x", "y", "width", "height"].every((key) => typeof box[key] === "number")
    ? {
      x: box.x as number,
      y: box.y as number,
      width: box.width as number,
      height: box.height as number
    }
    : null;

  return {
    fileName: document.fileName,
    pageNumber: typeof evidence.page_number === "number" ? evidence.page_number : null,
    lineNumber: typeof evidence.line_number === "number" ? evidence.line_number : null,
    sourceLine: typeof evidence.source_line === "string" ? evidence.source_line : null,
    boundingBox: validBox
  };
}

const COMPARED_FIELDS: Array<{ key: string; label: string }> = [
  { key: "shipper", label: "Shipper" },
  { key: "consignee", label: "Consignee" },
  { key: "notify_party", label: "Notify party" },
  { key: "origin_port", label: "Port of loading" },
  { key: "destination_port", label: "Port of discharge" },
  { key: "vessel_or_flight_number", label: "Vessel / flight" },
  { key: "container_numbers", label: "Container numbers" },
  { key: "seal_numbers", label: "Seal numbers" },
  { key: "gross_weight", label: "Gross weight" },
  { key: "weight_unit", label: "Gross weight unit" },
  { key: "net_weight", label: "Net weight" },
  { key: "net_weight_unit", label: "Net weight unit" },
  { key: "package_count", label: "Package count" },
  { key: "package_unit", label: "Package unit" },
  { key: "measurement_cbm", label: "Volume (CBM)" },
  { key: "incoterms", label: "Incoterms" },
  { key: "declared_value", label: "Declared value" },
  { key: "declared_currency", label: "Declared currency" },
  { key: "cargo_description", label: "Cargo description" },
  { key: "hs_codes", label: "HS codes" }
];

function comparisonKey(value: unknown): string {
  return displayValue(value).toUpperCase().replace(/[\s,;|]+/g, "").replace(/[^A-Z0-9.]/g, "");
}

export function findAmendmentDifferences(documents: AmendmentDocument[]): AmendmentDifference[] {
  const differences: AmendmentDifference[] = [];

  for (const field of COMPARED_FIELDS) {
    const entries = documents
      .map((document) => ({
        document,
        value: displayValue(document.extractedData[field.key])
      }))
      .filter((entry) => entry.value.length > 0);
    if (entries.length < 2) continue;

    const distinct = new Set(entries.map((entry) => comparisonKey(entry.value)));
    if (distinct.size < 2) continue;

    differences.push({
      field: field.key,
      label: field.label,
      documents: entries.map(({ document, value }) => ({
        fileName: document.fileName,
        value,
        evidence: evidenceReference(document, field.key)
      }))
    });
  }

  return differences;
}

function evidenceLabel(evidence: EvidenceReference): string {
  const location: string[] = [];
  if (evidence.pageNumber !== null) location.push("page " + evidence.pageNumber);
  if (evidence.lineNumber !== null) location.push("line " + evidence.lineNumber);
  if (evidence.boundingBox) {
    const box = evidence.boundingBox;
    location.push("visual coordinates x=" + box.x + ", y=" + box.y + ", width=" + box.width + ", height=" + box.height);
  }
  const sourceLine = evidence.sourceLine?.replace(/\\s+/g, " ").trim().slice(0, 180);
  if (sourceLine) location.push('source excerpt "' + sourceLine + '"');
  return location.length ? location.join(", ") : "no page/line locator was stored";
}

function safeSubject(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, 140);
}

export function buildDiscrepancyEmailDraft(input: {
  shipmentReference?: string | null;
  documents: AmendmentDocument[];
}): { subject: string; body: string; differences: AmendmentDifference[] } {
  const differences = findAmendmentDifferences(input.documents);
  const reference = safeSubject(input.shipmentReference || "shipment reference to be confirmed");
  const subject = "Document clarification required: " + reference;
  const bodyLines = [
    "Hello,",
    "",
    "Could you please review the source-document discrepancies below and confirm whether an amended document is required?",
    "",
    ...differences.flatMap((difference, index) => [
      (index + 1) + ". " + difference.label,
      ...difference.documents.map((entry) =>
        "- " + entry.fileName + ": " + entry.value + " (" + evidenceLabel(entry.evidence) + ")"
      ),
      ""
    ]),
    "Please confirm the correct value and provide a revised source document where appropriate. Kyrqen has not changed any approved shipment record.",
    "",
    "Thank you,",
    "Freight Operations",
    "",
    "Prepared with Kyrqen Pro",
    "Freight paperwork, made operational. Draft first. Verify next. Commit last. Operator approval controls every shipment write.",
    "",
    "This is an unsent draft. Confirm the source PDF and recipient before sending."
  ];

  if (differences.length === 0) {
    bodyLines.splice(
      2,
      1,
      "The current document set does not contain two different explicit values in the comparison fields. No amendment request has been drafted."
    );
  }

  return { subject, body: bodyLines.join("\n"), differences };
}

export type FreeTimeAlertStage = "48h" | "24h" | "charge_started";

export function freeTimeStagesDue(expiresAt: string, now = new Date()): FreeTimeAlertStage[] {
  const expiry = new Date(expiresAt).getTime();
  if (!Number.isFinite(expiry)) return [];
  const hoursRemaining = (expiry - now.getTime()) / 3_600_000;
  const due: FreeTimeAlertStage[] = [];
  if (hoursRemaining <= 48) due.push("48h");
  if (hoursRemaining <= 24) due.push("24h");
  if (hoursRemaining <= 0) due.push("charge_started");
  return due;
}
