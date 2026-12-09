"use client";

import type { DraftPacketDocument } from "@/components/DraftReviewWorkbench";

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
  { key: "container_numbers", label: "Container numbers" },
  { key: "gross_weight", label: "Gross weight" },
  { key: "net_weight", label: "Net weight" },
  { key: "package_count", label: "Package count" },
  { key: "measurement_cbm", label: "Volume (CBM)" },
  { key: "declared_value", label: "Declared value" },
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
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export default function ShipmentComparisonMatrix({ documents, valuesByDocument, onInspect }: Props) {
  const columns = documents.slice(0, 5);
  const rows = FIELDS.map((field) => ({
    ...field,
    values: columns.map((document) => {
      const data = valuesByDocument[document.id] ?? document.extractedData;
      return valueFor(field.key, data);
    })
  })).filter((field) => field.values.some(Boolean));

  const flaggedCount = rows.filter((row) => {
    const present = row.values.map(normalized).filter(Boolean);
    return new Set(present).size > 1;
  }).length;

  if (!columns.length) return null;

  return (
    <section className="workbench-comparison" aria-labelledby="workbench-comparison-title">
      <div className="workbench-section-heading">
        <h2 id="workbench-comparison-title">Cross-document comparison</h2>
        <span>{flaggedCount} FIELD DIFFERENCE{flaggedCount === 1 ? "" : "S"}</span>
      </div>
      <p className="workbench-comparison-note">
        Values are shown only when present in the uploaded packet. Differences require source review. They are not automatic corrections.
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
              const present = row.values.map(normalized).filter(Boolean);
              const mismatch = present.length > 1 && new Set(present).size > 1;
              return (
                <tr key={row.key} className={mismatch ? "has-difference" : ""}>
                  <th scope="row">{row.label}</th>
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
        <span><i className="comparison-dot comparison-dot-source" /> Select an underlined value to inspect its source</span>
      </div>
    </section>
  );
}
