"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { reviewDocumentAction } from "@/app/actions";
import type { LogisticsDocumentType, LogisticsGoodsItem } from "@/types/logistics";

type DocumentType = LogisticsDocumentType;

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
  sha256: string;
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
    title: "Document and references",
    fields: [
      ["primary_reference_number", "Primary reference number"],
      ["transport_mode", "Transport mode"],
      ["shipment_reference", "Shipment reference"],
      ["bill_of_lading_number", "Master Bill of Lading number"],
      ["house_bill_of_lading_number", "House Bill of Lading number"],
      ["air_waybill_number", "Air Waybill number"],
      ["invoice_number", "Invoice number"],
      ["booking_reference", "Booking reference"],
      ["tracking_number", "Carrier tracking or waybill number"]
    ]
  },
  {
    title: "Parties and routing",
    fields: [
      ["shipper", "Shipper or consignor"],
      ["consignee", "Consignee or buyer"],
      ["notify_party", "Notify party"],
      ["carrier", "Carrier or haulier"],
      ["scac", "SCAC"],
      ["origin_port", "Origin or place of receipt"],
      ["destination_port", "Destination or place of delivery"],
      ["origin_unlocode", "Origin UN/LOCODE"],
      ["destination_unlocode", "Destination UN/LOCODE"]
    ]
  },
  {
    title: "Equipment and cargo",
    fields: [
      ["vehicle_registration", "Vehicle registration or plate"],
      ["driver_name", "Driver name"],
      ["vessel_or_flight_number", "Vessel, voyage or flight"],
      ["container_numbers", "Container numbers"],
      ["package_count", "Package count"],
      ["package_unit", "Package unit"],
      ["gross_weight", "Gross weight"],
      ["weight_unit", "Gross-weight unit"],
      ["net_weight", "Net weight"],
      ["net_weight_unit", "Net-weight unit"],
      ["measurement_cbm", "Volume in CBM"],
      ["cargo_description", "Goods description"]
    ]
  },
  {
    title: "Commercial and HS codes",
    fields: [
      ["declared_value", "Invoice or declared amount"],
      ["declared_currency", "Invoice currency"],
      ["incoterms", "Incoterms code"],
      ["trade_terms", "Printed trade terms"],
      ["freight_payment_terms", "Freight payment terms"],
      ["hs_codes", "Printed HS codes"],
      ["country_of_origin", "Country of origin"]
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
  const [viewerZoom, setViewerZoom] = useState("100");
  const [viewerPage, setViewerPage] = useState(1);
  const approvalFormRef = useRef<HTMLFormElement>(null);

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
      const unresolved = (payload.missing_fields ?? []) as string[];
      setMissingFields(unresolved);
      setMessage(
        unresolved.length
          ? "Draft saved. Resolve the listed fields before approval."
          : "Draft saved. The validated draft can now be submitted for approval."
      );
      setEditedFields([]);
      onSaved();
      return unresolved.length === 0;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The review could not be saved.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function approveDraft() {
    if (saving) return;
    if (document?.processing_status !== "processed") {
      setError("This source is not in a processed state. Resolve extraction or OCR issues before approval.");
      return;
    }
    const ready = await saveDraft();
    if (!ready) return;
    approvalFormRef.current?.requestSubmit();
  }

  function confidenceFor(key: string, value: unknown): "high" | "review" | "missing" {
    if (value === null || value === undefined || value === ""
      || (Array.isArray(value) && value.length === 0)) return "missing";
    const evidence = document?.field_evidence?.[key];
    if (evidence && typeof evidence.confidence === "number" && evidence.confidence >= 0.85
      && (evidence.source_snippet || evidence.source_line)) return "high";
    return "review";
  }



  const goodsItems: LogisticsGoodsItem[] = Array.isArray(draft.goods_items)
    ? draft.goods_items.flatMap((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return [];
        const record = item as Record<string, unknown>;
        if (typeof record.description !== "string") return [];
        return [{
          description: record.description,
          quantity: typeof record.quantity === "number" && Number.isFinite(record.quantity) ? record.quantity : null,
          unit: typeof record.unit === "string" ? record.unit : null,
          hs_code: typeof record.hs_code === "string" ? record.hs_code : null,
          country_of_origin: typeof record.country_of_origin === "string" ? record.country_of_origin : null
        }];
      })
    : [];

  function updateGoodsItem(index: number, key: keyof LogisticsGoodsItem, value: string | number | null) {
    const next = goodsItems.map((item, itemIndex) =>
      itemIndex === index ? { ...item, [key]: value } : item
    );
    updateField("goods_items", next);
  }

  function addGoodsItem() {
    updateField("goods_items", [
      ...goodsItems,
      { description: "", quantity: null, unit: null, hs_code: null, country_of_origin: null }
    ]);
  }

  function removeGoodsItem(index: number) {
    updateField("goods_items", goodsItems.filter((_, itemIndex) => itemIndex !== index));
  }

  function renderField(key: string, label: string) {
    const value = draft[key];
    const evidence = evidenceFor(document?.field_evidence?.[key]);
    const confidence = confidenceFor(key, value);
    const confidenceBadge = <em className={"review-confidence-pill review-confidence-" + confidence}>{confidence === "high" ? "High" : confidence === "review" ? "Review" : "Missing"}</em>;
    const evidenceLine = evidence ?? "No verbatim source snippet was captured. Verify directly against the source.";
    if (key === "transport_mode") {
      return (
        <label className="review-editor-field" key={key}>
          <span className="review-editor-label">{label}{confidenceBadge}</span>
          <select value={display(value) || "unknown"} onChange={(event) => updateField(key, event.target.value)}>
            <option value="unknown">Unknown</option>
            <option value="sea">Sea</option>
            <option value="road">Road</option>
            <option value="air">Air</option>
            <option value="rail">Rail</option>
          </select>
          <small>Source: {evidenceLine}</small>
        </label>
      );
    }

    if (NUMERIC_KEYS.has(key)) {
      return (
        <label className="review-editor-field" key={key}>
          <span className="review-editor-label">{label}{confidenceBadge}</span>
          <input
            type="number"
            step={key === "package_count" ? "1" : "any"}
            min="0"
            value={value === null || value === undefined ? "" : String(value)}
            onChange={(event) => updateField(key, event.target.value === "" ? null : Number(event.target.value))}
          />
          <small>Source: {evidenceLine}</small>
        </label>
      );
    }

    if (ARRAY_KEYS.has(key)) {
      return (
        <label className="review-editor-field review-editor-field-wide" key={key}>
          <span className="review-editor-label">{label}{confidenceBadge}</span>
          <textarea
            rows={2}
            value={display(value)}
            placeholder="Separate multiple values with commas"
            onChange={(event) => updateField(key, event.target.value.split(",").map((item) => item.trim()).filter(Boolean))}
          />
          <small>Source: {evidenceLine}</small>
        </label>
      );
    }

    return (
      <label className="review-editor-field" key={key}>
        <span className="review-editor-label">{label}{confidenceBadge}</span>
        <input
          type="text"
          value={display(value)}
          onChange={(event) => updateField(key, event.target.value || null)}
        />
        <small>Source: {evidenceLine}</small>
      </label>
    );
  }

  return (
    <section className="review-studio panel" aria-label="Document review studio" onKeyDown={(event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        void approveDraft();
      }
    }}>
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
              <div className="review-pane-heading review-source-toolbar">
                <div><strong>Original source</strong><small className="review-fingerprint" title={document.sha256}>SHA-256 · {document.sha256}</small></div>
                <div className="review-view-controls">
                  {!document.content_type.startsWith("image/") ? (
                    <>
                      <label>Zoom
                        <select value={viewerZoom} onChange={(event) => setViewerZoom(event.target.value)}>
                          <option value="75">75%</option><option value="100">100%</option><option value="125">125%</option><option value="FitH">Fit width</option>
                        </select>
                      </label>
                      <label>Page
                        <input type="number" min="1" max="999" value={viewerPage}
                          onChange={(event) => setViewerPage(Math.max(1, Number(event.target.value) || 1))} />
                      </label>
                    </>
                  ) : null}
                  <a href={previewSource + "?download=1"}>Download original</a>
                </div>
              </div>
              {document.content_type.startsWith("image/") ? (
                <div className="review-image-frame"><img src={previewSource} alt={"Original document " + document.file_name} style={{ transform: "scale(" + (Number(viewerZoom) > 0 ? Number(viewerZoom) / 100 : 1) + ")", transformOrigin: "top left" }} /></div>
              ) : (
                <iframe title={"Original document " + document.file_name} src={previewSource + (viewerZoom === "FitH" ? "#page=" + viewerPage + "&view=FitH" : "#page=" + viewerPage + "&zoom=" + viewerZoom)} />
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
                <details className="review-editor-section review-collapsible-section" key={section.title}>
                  <summary>{section.title}<span>Show or hide fields</span></summary>
                  <div className="review-editor-grid">
                    {section.fields.map(([key, label]) => renderField(key, label))}
                  </div>
                </details>
              ))}
              <section className="review-editor-section review-goods-items">
                <div className="review-goods-heading">
                  <h3>Goods line items · edit and verify against source</h3>
                  <button type="button" className="button button-secondary" onClick={addGoodsItem}>Add goods line</button>
                </div>
                {goodsItems.length > 0 ? (
                  <div className="review-goods-list">
                    {goodsItems.map((item, index) => (
                      <article className="review-goods-item" key={String(index) + item.description}>
                        <div className="review-goods-item-heading">
                          <strong>Line {index + 1}</strong>
                          <button type="button" className="button button-secondary" onClick={() => removeGoodsItem(index)}>Remove</button>
                        </div>
                        <label className="review-editor-field review-editor-field-wide">
                          <span>Goods description</span>
                          <input value={item.description} onChange={(event) => updateGoodsItem(index, "description", event.target.value)} />
                        </label>
                        <div className="review-editor-grid">
                          <label className="review-editor-field">
                            <span>Quantity</span>
                            <input type="number" min="0" step="any" value={item.quantity ?? ""} onChange={(event) => updateGoodsItem(index, "quantity", event.target.value === "" ? null : Number(event.target.value))} />
                          </label>
                          <label className="review-editor-field">
                            <span>Unit</span>
                            <input value={item.unit ?? ""} onChange={(event) => updateGoodsItem(index, "unit", event.target.value || null)} />
                          </label>
                          <label className="review-editor-field">
                            <span>Printed HS code</span>
                            <input value={item.hs_code ?? ""} onChange={(event) => updateGoodsItem(index, "hs_code", event.target.value || null)} />
                          </label>
                          <label className="review-editor-field">
                            <span>Country of origin</span>
                            <input value={item.country_of_origin ?? ""} onChange={(event) => updateGoodsItem(index, "country_of_origin", event.target.value || null)} />
                          </label>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="review-studio-state">No goods line items were extracted. Add them manually if the source document contains itemized goods.</p>
                )}
                <small>Goods line descriptions and printed HS codes are extraction values. Confirm them against the original before using them for HS screening or declarations.</small>
              </section>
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
            <span>Cmd/Ctrl + Enter saves the draft, validates it, then invokes the existing atomic approval transaction. Evidence confidence is a label-match heuristic, not a probability.</span>
            <div className="review-footer-actions">
              <button type="button" className="button button-secondary" onClick={saveDraft} disabled={saving}>
                {saving ? "Saving draft..." : "Save draft"}
              </button>
              <button type="button" className="button button-primary" onClick={approveDraft} disabled={saving || document?.processing_status !== "processed"}>
                {saving ? "Saving..." : "Approve & write shipment"}
              </button>
              <form ref={approvalFormRef} action={reviewDocumentAction} className="review-hidden-form">
                <input type="hidden" name="documentId" value={documentId} />
                <input type="hidden" name="decision" value="approve" />
              </form>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
