"use client";

import { useEffect, useMemo, useState } from "react";

type DocumentType =
  | "bill_of_lading"
  | "commercial_invoice"
  | "packing_list"
  | "customs_declaration"
  | "consignment_note"
  | "delivery_order"
  | "air_waybill"
  | "other"
  | "unknown";

type Evidence = {
  source_snippet?: string | null;
  source_line?: string | null;
  matched_label?: string | null;
  line_number?: number | null;
  source?: string | null;
  confidence?: number | null;
};

type ReviewDocument = {
  id: string;
  organization_id: string;
  document_type: DocumentType;
  processing_status: string;
  extraction_review_status: string;
  extracted_data: Record<string, unknown>;
  field_evidence: Record<string, Evidence>;
  missing_fields: string[];
  file_name: string;
  content_type: string;
};

type Props = {
  documentId: string;
  onClose: () => void;
  onSaved: () => void;
};

const DOCUMENT_TYPES: Array<{ value: DocumentType; label: string }> = [
  { value: "bill_of_lading", label: "Bill of Lading" },
  { value: "commercial_invoice", label: "Commercial Invoice" },
  { value: "packing_list", label: "Packing List" },
  { value: "customs_declaration", label: "Customs Declaration" },
  { value: "consignment_note", label: "Consignment Note" },
  { value: "delivery_order", label: "Delivery Order" },
  { value: "air_waybill", label: "Air Waybill" },
  { value: "other", label: "Other document" },
  { value: "unknown", label: "Unclassified" }
];

const NUMBER_FIELDS: Array<[string, string]> = [
  ["gross_weight", "Gross weight (printed unit)"],
  ["net_weight", "Net weight (printed unit)"],
  ["package_count", "Package count"],
  ["measurement_cbm", "Volume (CBM)"],
  ["declared_value", "Invoice / declared amount"]
];

const ARRAY_FIELDS: Array<[string, string]> = [
  ["container_numbers", "Container numbers"],
  ["hs_codes", "Printed HS codes"]
];

const FIELD_SECTIONS: Array<{ title: string; fields: Array<[string, string]> }> = [
  {
    title: "References and transport",
    fields: [
      ["primary_reference_number", "Primary reference number"],
      ["transport_mode", "Transport mode"],
      ["shipment_reference", "Shipment reference"],
      ["bill_of_lading_number", "Master Bill of Lading number"],
      ["house_bill_of_lading_number", "House Bill of Lading number"],
      ["air_waybill_number", "Air Waybill number"],
      ["invoice_number", "Invoice number"],
      ["booking_reference", "Booking reference"],
      ["tracking_number", "Carrier tracking / waybill number"]
    ]
  },
  {
    title: "Parties and routing",
    fields: [
      ["shipper", "Shipper / consignor"],
      ["consignee", "Consignee / buyer"],
      ["notify_party", "Notify party"],
      ["carrier", "Carrier / haulier"],
      ["scac", "SCAC"],
      ["origin_port", "Origin / place of receipt"],
      ["destination_port", "Destination / place of delivery"],
      ["origin_unlocode", "Origin UN/LOCODE"],
      ["destination_unlocode", "Destination UN/LOCODE"]
    ]
  },
  {
    title: "Road and air details",
    fields: [
      ["vehicle_registration", "Vehicle registration / plate"],
      ["driver_name", "Driver name"],
      ["vessel_or_flight_number", "Vessel / voyage / flight"]
    ]
  },
  {
    title: "Cargo and weights",
    fields: [
      ["container_numbers", "Container numbers"],
      ["package_count", "Package count"],
      ["package_unit", "Package unit"],
      ["gross_weight", "Gross weight"],
      ["weight_unit", "Gross-weight unit"],
      ["net_weight", "Net weight"],
      ["net_weight_unit", "Net-weight unit"],
      ["measurement_cbm", "Volume (CBM)"],
      ["cargo_description", "Goods description"],
      ["hs_codes", "Printed HS codes"],
      ["country_of_origin", "Country of origin"]
    ]
  },
  {
    title: "Commercial terms",
    fields: [
      ["declared_value", "Invoice / declared amount"],
      ["declared_currency", "Invoice currency"],
      ["incoterms", "Incoterms code"],
      ["trade_terms", "Printed trade terms"],
      ["freight_payment_terms", "Freight payment terms"]
    ]
  }
];

const NUMERIC_KEYS = new Set(NUMBER_FIELDS.map(([key]) => key));
const ARRAY_KEYS = new Set(ARRAY_FIELDS.map(([key]) => key));

function display(value: unknown) {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

function evidenceFor(evidence: Evidence | undefined) {
  if (!evidence) return null;
  const snippet = evidence.source_snippet ?? evidence.source_line;
  if (!snippet) return evidence.source === "manual_user_review" ? "Manually reviewed" : "No verbatim source snippet was captured";
  const confidence = typeof evidence.confidence === "number"
    ? " · " + Math.round(evidence.confidence * 100) + "% label-match heuristic, not calibrated"
    : "";
  return (evidence.matched_label ? evidence.matched_label + ": " : "") +
    snippet + (evidence.line_number ? " (line " + evidence.line_number + ")" : "") + confidence;
}

export function DocumentReviewStudio({ documentId, onClose, onSaved }: Props) {
  const [document, setDocument] = useState<ReviewDocument | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [documentType, setDocumentType] = useState<DocumentType>("bill_of_lading");
  const [editedFields, setEditedFields] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [missingFields, setMissingFields] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    fetch("/api/documents/" + documentId + "/review", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load this document.");
        if (!active) return;
        const record = payload.document as ReviewDocument;
        setDocument(record);
        setDraft(record.extracted_data ?? {});
        setDocumentType(DOCUMENT_TYPES.some((type) => type.value === record.document_type)
          ? record.document_type
          : "unknown");
        setMissingFields(record.missing_fields ?? []);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load this document.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [documentId]);

  const previewSource = useMemo(
    () => "/api/documents/" + documentId + "/download",
    [documentId]
  );

  function updateField(key: string, value: unknown) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setEditedFields((previous) => previous.includes(key) ? previous : [...previous, key]);
    setMessage(null);
  }

  async function saveDraft() {
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const response = await fetch("/api/documents/" + documentId + "/review", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-kyrqen-request": "1"
        },
        body: JSON.stringify({
          document_type: documentType,
          extracted_data: draft,
          edited_fields: editedFields
        })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "The review could not be saved.");
      setMissingFields(payload.missing_fields ?? []);
      setMessage(
        payload.missing_fields?.length
          ? "Draft saved. Resolve the listed fields before approval."
          : "Draft saved and ready for an authorized operator to approve."
      );
      setEditedFields([]);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The review could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const goodsItems = Array.isArray(draft.goods_items)
    ? draft.goods_items.filter((item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object" && !Array.isArray(item)
      )
    : [];

  function renderField(key: string, label: string) {
    const value = draft[key];
    const evidence = evidenceFor(document?.field_evidence?.[key]);
    if (key === "transport_mode") {
      return (
        <label className="review-editor-field" key={key}>
          <span>{label}</span>
          <select value={display(value) || "unknown"} onChange={(event) => updateField(key, event.target.value)}>
            <option value="unknown">Unknown</option>
            <option value="sea">Sea</option>
            <option value="road">Road</option>
            <option value="air">Air</option>
            <option value="rail">Rail</option>
          </select>
          {evidence ? <small>Source: {evidence}</small> : null}
        </label>
      );
    }

    if (NUMERIC_KEYS.has(key)) {
      return (
        <label className="review-editor-field" key={key}>
          <span>{label}</span>
          <input
            type="number"
            step={key === "package_count" ? "1" : "any"}
            min="0"
            value={value === null || value === undefined ? "" : String(value)}
            onChange={(event) => updateField(key, event.target.value === "" ? null : Number(event.target.value))}
          />
          {evidence ? <small>Source: {evidence}</small> : null}
        </label>
      );
    }

    if (ARRAY_KEYS.has(key)) {
      return (
        <label className="review-editor-field review-editor-field-wide" key={key}>
          <span>{label}</span>
          <textarea
            rows={2}
            value={display(value)}
            placeholder="Separate multiple values with commas"
            onChange={(event) => updateField(key, event.target.value.split(",").map((item) => item.trim()).filter(Boolean))}
          />
          {evidence ? <small>Source: {evidence}</small> : null}
        </label>
      );
    }

    return (
      <label className="review-editor-field" key={key}>
        <span>{label}</span>
        <input
          type="text"
          value={display(value)}
          onChange={(event) => updateField(key, event.target.value || null)}
        />
        {evidence ? <small>Source: {evidence}</small> : null}
      </label>
    );
  }

  return (
    <section className="review-studio panel" aria-label="Document review studio">
      <div className="review-studio-header">
        <div>
          <div className="eyebrow">SOURCE-TO-RECORD REVIEW</div>
          <h2>{document?.file_name ?? "Document review"}</h2>
          <p>Compare the original file with each extracted field. Edits remain a draft until the normal approval action is completed.</p>
        </div>
        <button type="button" className="button button-secondary" onClick={onClose}>Close review</button>
      </div>

      {loading ? <p className="review-studio-state">Loading document and extracted fields...</p> : null}
      {error ? <p className="dashboard-error" role="alert">{error}</p> : null}

      {!loading && document ? (
        <>
          <div className="review-studio-split">
            <div className="review-source-pane">
              <div className="review-pane-heading"><strong>Original source</strong><a href={previewSource + "?download=1"}>Download original</a></div>
              {document.content_type.startsWith("image/") ? (
                <div className="review-image-frame"><img src={previewSource} alt={"Original document " + document.file_name} /></div>
              ) : (
                <iframe title={"Original document " + document.file_name} src={previewSource} />
              )}
            </div>
            <div className="review-editor-pane">
              <div className="review-pane-heading"><strong>Structured draft</strong><span>Editable fields</span></div>
              <label className="review-editor-field review-type-field">
                <span>Document type override</span>
                <select value={documentType} onChange={(event) => setDocumentType(event.target.value as DocumentType)}>
                  {DOCUMENT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                </select>
              </label>
              {FIELD_SECTIONS.map((section) => (
                <section className="review-editor-section" key={section.title}>
                  <h3>{section.title}</h3>
                  <div className="review-editor-grid">
                    {section.fields.map(([key, label]) => renderField(key, label))}
                  </div>
                </section>
              ))}
              {goodsItems.length > 0 ? (
                <section className="review-editor-section review-goods-items">
                  <h3>Extracted goods lines · verify against source</h3>
                  <div className="review-goods-list">
                    {goodsItems.map((item, index) => (
                      <article className="review-goods-item" key={String(index) + String(item.description ?? "")}>
                        <strong>{String(item.description ?? "Description missing")}</strong>
                        <span>
                          {[item.quantity, item.unit].filter((value) => value !== null && value !== undefined && value !== "").join(" ")}
                          {item.hs_code ? " · Printed HS " + String(item.hs_code) : ""}
                          {item.country_of_origin ? " · Origin " + String(item.country_of_origin) : ""}
                        </span>
                      </article>
                    ))}
                  </div>
                  <small>Line descriptions and printed HS codes are AI-assisted extraction values. Confirm them against the original document before using them for classification or declarations.</small>
                </section>
              ) : null}
            </div>
          </div>

          {missingFields.length ? (
            <div className="review-studio-warning">
              <strong>Fields still required</strong>
              <span>{missingFields.map((field) => field.replaceAll("_", " ")).join(" · ")}</span>
            </div>
          ) : null}
          {message ? <p className="review-studio-success" role="status">{message}</p> : null}
          {error ? <p className="dashboard-error" role="alert">{error}</p> : null}
          <div className="review-studio-footer">
            <span>Manual changes are marked as reviewed by the operator. No shipment is written by saving this draft.</span>
            <button type="button" className="button button-primary" onClick={saveDraft} disabled={saving}>
              {saving ? "Saving draft..." : "Save reviewed draft"}
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
