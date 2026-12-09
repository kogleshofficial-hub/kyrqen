export type RevisionLineItem = {
  description?: unknown;
  quantity?: unknown;
  unit?: unknown;
  unit_price?: unknown;
  amount?: unknown;
  tax_rate?: unknown;
  hs_code?: unknown;
  [key: string]: unknown;
};

export type RevisionDocument = {
  id: string;
  fileName: string;
  documentType: string;
  createdAt: string;
  sha256: string;
  extractedData: Record<string, unknown>;
};

export type RevisionChange = {
  key: string;
  label: string;
  beforeValue: string;
  afterValue: string;
  kind: "field" | "line_item";
  lineNumber?: number;
  lineDescription?: string;
};

const FIELDS: Array<{ key: string; label: string }> = [
  { key: "invoice_number", label: "Invoice number" },
  { key: "invoice_date", label: "Invoice date" },
  { key: "shipper", label: "Shipper" },
  { key: "consignee", label: "Consignee" },
  { key: "notify_party", label: "Notify party" },
  { key: "origin_port", label: "Port of loading" },
  { key: "destination_port", label: "Port of discharge" },
  { key: "incoterms", label: "Incoterms" },
  { key: "container_numbers", label: "Container numbers" },
  { key: "seal_numbers", label: "Seal numbers" },
  { key: "gross_weight", label: "Gross weight" },
  { key: "weight_unit", label: "Gross-weight unit" },
  { key: "net_weight", label: "Net weight" },
  { key: "net_weight_unit", label: "Net-weight unit" },
  { key: "package_count", label: "Package count" },
  { key: "package_unit", label: "Package unit" },
  { key: "measurement_cbm", label: "Volume (CBM)" },
  { key: "declared_value", label: "Declared value" },
  { key: "declared_currency", label: "Currency" },
  { key: "cargo_description", label: "Cargo description" },
  { key: "hs_codes", label: "HS codes" },
  { key: "latest_shipment_date", label: "Latest shipment date" }
];

function display(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.map((item) => display(item)).join(", ");
  if (typeof value === "object") return JSON.stringify(value) ?? "—";
  return String(value).trim();
}

function comparable(value: unknown): string {
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (Array.isArray(value)) return value.map((item) => comparable(item)).join("|");
  if (value === null || value === undefined) return "";
  return String(value).normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function lineItems(data: Record<string, unknown>): RevisionLineItem[] {
  return Array.isArray(data.line_items)
    ? data.line_items.filter((value): value is RevisionLineItem =>
      Boolean(value) && typeof value === "object" && !Array.isArray(value)
    )
    : [];
}

function lineItemChanges(before: Record<string, unknown>, after: Record<string, unknown>): RevisionChange[] {
  const oldItems = lineItems(before);
  const newItems = lineItems(after);
  const keys: Array<{ key: keyof RevisionLineItem; label: string }> = [
    { key: "description", label: "Description" },
    { key: "quantity", label: "Quantity" },
    { key: "unit", label: "Unit" },
    { key: "unit_price", label: "Unit price" },
    { key: "amount", label: "Line total" },
    { key: "tax_rate", label: "Tax rate" },
    { key: "hs_code", label: "HS code" }
  ];
  const changes: RevisionChange[] = [];
  const count = Math.max(oldItems.length, newItems.length);

  for (let index = 0; index < count; index += 1) {
    const oldItem = oldItems[index];
    const newItem = newItems[index];
    const description = display(newItem?.description ?? oldItem?.description);
    if (!oldItem) {
      changes.push({
        key: "line_item.added",
        label: "Line item added",
        beforeValue: "—",
        afterValue: keys.map((field) => field.label + ": " + display(newItem[field.key])).join(" · "),
        kind: "line_item",
        lineNumber: index + 1,
        lineDescription: description
      });
      continue;
    }
    if (!newItem) {
      changes.push({
        key: "line_item.removed",
        label: "Line item removed",
        beforeValue: keys.map((field) => field.label + ": " + display(oldItem[field.key])).join(" · "),
        afterValue: "—",
        kind: "line_item",
        lineNumber: index + 1,
        lineDescription: description
      });
      continue;
    }

    for (const field of keys) {
      if (comparable(oldItem[field.key]) === comparable(newItem[field.key])) continue;
      changes.push({
        key: "line_items." + (index + 1) + "." + String(field.key),
        label: field.label,
        beforeValue: display(oldItem[field.key]),
        afterValue: display(newItem[field.key]),
        kind: "line_item",
        lineNumber: index + 1,
        lineDescription: description
      });
    }
  }

  return changes;
}

/**
 * Compares deterministic extraction snapshots. This is a document-data diff,
 * not a visual PDF redline and not proof that two files are formal revisions.
 * The caller must select documents that belong to the same shipment and type.
 */
export function diffDocumentRevision(before: RevisionDocument, after: RevisionDocument): RevisionChange[] {
  if (before.id === after.id || before.sha256 === after.sha256) return [];

  const changes: RevisionChange[] = [];
  for (const field of FIELDS) {
    const oldValue = before.extractedData[field.key];
    const newValue = after.extractedData[field.key];
    if (comparable(oldValue) === comparable(newValue)) continue;
    changes.push({
      key: field.key,
      label: field.label,
      beforeValue: display(oldValue),
      afterValue: display(newValue),
      kind: "field"
    });
  }

  changes.push(...lineItemChanges(before.extractedData, after.extractedData));
  return changes;
}

export function adjacentRevisionPairs(documents: RevisionDocument[]): Array<{
  before: RevisionDocument;
  after: RevisionDocument;
}> {
  const grouped = new Map<string, RevisionDocument[]>();
  for (const document of documents) {
    const key = document.documentType;
    const current = grouped.get(key) ?? [];
    current.push(document);
    grouped.set(key, current);
  }

  return [...grouped.values()]
    .filter((group) => group.length > 1)
    .flatMap((group) => {
      const ordered = [...group].sort((left, right) =>
        new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
      );
      return ordered.slice(1).map((document, index) => ({
        before: ordered[index],
        after: document
      }));
    });
}
