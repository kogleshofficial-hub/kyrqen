"use client";

import type { DraftPacketDocument } from "@/components/DraftReviewWorkbench";
import { compareEntityNames } from "@/lib/compliance/entityMatching";

type Props = {
  documents: DraftPacketDocument[];
  valuesByDocument: Record<string, Record<string, unknown>>;
  onInspect: (fieldKey: string, documentId: string) => void;
};

type MatrixField = { key: string; label: string };

const FIELDS: MatrixField[] = [
  { key: "shipper", label: "Shipper" },
  { key: "consignee", label: "Consignee" },
  { key: "notify_party", label: "Notify party" },
  { key: "origin_port", label: "Port of loading" },
  { key: "destination_port", label: "Port of discharge" },
  { key: "incoterms", label: "Incoterms" },
  { key: "vessel_or_flight_number", label: "Vessel / flight" },
  { key: "transport_mode", label: "Transport mode" },
  { key: "country_of_origin", label: "Country of origin" },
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
  { key: "declared_currency", label: "Declared currency" },
  { key: "cargo_description", label: "Cargo description" },
  { key: "hs_codes", label: "HS codes" },
  { key: "bill_of_lading_number", label: "B/L reference" },
  { key: "booking_reference", label: "Booking reference" }
];

const SHORT: Record<string, string> = {
  bill_of_lading: "B/L",
  commercial_invoice: "CI",
  packing_list: "PL",
  consignment_note: "CN",
  certificate_of_origin: "CO",
  air_waybill: "AWB",
  customs_declaration: "CUSTOMS",
  delivery_order: "D/O"
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function valueFor(key: string, data: Record<string, unknown>): string {
  const specific = record(data.document_specific_fields);
  let value: unknown = data[key];

  if (key === "shipper") value = data.shipper ?? specific.supplier_name ?? specific.manufacturer_name;
  if (key === "consignee") value = data.consignee ?? specific.buyer_name;
  if (key === "incoterms") value = data.incoterms ?? data.trade_terms;
  if (key === "country_of_origin") value = data.country_of_origin ?? data.origin_country ?? specific.country_of_origin;
  if (key === "gross_weight") {
    const unit = data.weight_unit;
    return data.gross_weight === null || data.gross_weight === undefined || data.gross_weight === ""
      ? ""
      : String(data.gross_weight) + (unit ? " " + String(unit) : "");
  }
  if (key === "net_weight") {
    const unit = data.net_weight_unit ?? data.weight_unit;
    return data.net_weight === null || data.net_weight === undefined || data.net_weight === ""
      ? ""
      : String(data.net_weight) + (unit ? " " + String(unit) : "");
  }
  if (key === "declared_value" && value !== null && value !== undefined && value !== "") {
    return String(value) + (data.declared_currency ? " " + String(data.declared_currency) : "");
  }
  if (value === null || value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (typeof value === "object") return JSON.stringify(value) ?? "";
  return String(value);
}

function normalized(value: string): string {
  return value.normalize("NFKC").toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ENTITY_FIELDS = new Set(["shipper", "consignee", "notify_party"]);
type MatchStatus = "match" | "near" | "different";

function compareRow(fieldKey: string, values: string[]): { status: MatchStatus; similarity: number | null } {
  const present = values.map((value) => value.trim()).filter(Boolean);
  const distinct = new Set(present.map(normalized));
  if (present.length < 2 || distinct.size <= 1) return { status: "match", similarity: null };

  if (!ENTITY_FIELDS.has(fieldKey)) return { status: "different", similarity: null };

  const comparisons = [];
  for (let left = 0; left < present.length; left += 1) {
    for (let right = left + 1; right < present.length; right += 1) {
      comparisons.push(compareEntityNames(present[left], present[right]));
    }
  }

  const minimumSimilarity = Math.min(...comparisons.map((comparison) => comparison.similarity));
  if (comparisons.every((comparison) => comparison.exact)) {
    return { status: "match", similarity: 100 };
  }
  if (minimumSimilarity >= 72) {
    return { status: "near", similarity: minimumSimilarity };
  }
  return { status: "different", similarity: minimumSimilarity };
}

export default function ShipmentComparisonMatrix({ documents, valuesByDocument, onInspect }: Props) {
  const columns = documents.slice(0, 5);
  const rows = FIELDS.map((field) => {
    const values = columns.map((document) => {
      const data = valuesByDocument[document.id] ?? document.extractedData;
      return valueFor(field.key, data);
    });
    return { ...field, values, ...compareRow(field.key, values) };
  }).filter((field) => field.values.some(Boolean));

  const nearMatchCount = rows.filter((row) => row.status === "near").length;
  const flaggedCount = rows.filter((row) => row.status !== "match").length;
  if (!columns.length) return null;

  return (
    <section className="workbench-comparison" aria-labelledby="workbench-comparison-title">
      <div className="workbench-section-heading">
        <h2 id="workbench-comparison-title">Cross-document comparison</h2>
        <span>{flaggedCount} REVIEW FLAG{flaggedCount === 1 ? "" : "S"} · {nearMatchCount} LIKELY NAME VARIANT{nearMatchCount === 1 ? "" : "S"}</span>
      </div>
      <p className="workbench-comparison-note">
        Fields compare up to five source documents. Near-name signals are lexical hints only, not proof of legal identity. Every difference requires source review; Kyrqen never auto-corrects these values.
      </p>
      <div className="workbench-comparison-scroll">
        <table className="workbench-comparison-table">
          <thead>
            <tr>
              <th scope="col">FIELD</th>
              {columns.map((document) => (
                <th scope="col" key={document.id} title={document.fileName}>
                  <span>{SHORT[document.documentType] ?? "DOC"}</span>
                  <small>{document.fileName}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              return (
                <tr key={row.key} className={row.status === "different" ? "has-difference" : row.status === "near" ? "has-near-match" : ""}>
                  <th scope="row">
                    {row.label}
                    {row.status === "near" ? <small className="workbench-match-label">LIKELY NAME VARIANT · {row.similarity}%</small> : null}
                    {row.status === "different" ? <small className="workbench-match-label">VALUES DIFFER</small> : null}
                  </th>
                  {columns.map((document, index) => {
                    const value = row.values[index];
                    const evidence = document.fieldEvidence[row.key];
                    return (
                      <td key={document.id}>
                        {value ? (
                          evidence ? (
                            <button
                              type="button"
                              className="workbench-comparison-value"
                              title="Open source evidence"
                              onClick={() => onInspect(row.key, evidence.source_document_id ?? document.id)}
                            >
                              {value}
                            </button>
                          ) : <span>{value}</span>
                        ) : <span className="workbench-comparison-missing">Not recorded</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {!rows.length ? (
              <tr><td colSpan={columns.length + 1} className="workbench-comparison-empty">No comparable fields were extracted from this packet.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="workbench-comparison-legend">
        <span><i className="comparison-dot comparison-dot-alert" /> Different values found</span>
        <span><i className="comparison-dot comparison-dot-near" /> Likely name variant, verify legal identity</span>
        <span><i className="comparison-dot comparison-dot-source" /> Select an underlined value to inspect its source</span>
      </div>
    </section>
  );
}
