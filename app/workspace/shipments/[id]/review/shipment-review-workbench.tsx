"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import SourcePdfViewer from "@/components/SourcePdfViewer";
import {
  decideFieldCorrectionAction,
  proposeFieldCorrectionAction,
  resolveShipmentFindingAction
} from "./actions";
import type {
  FieldCorrection,
  ReviewDocument,
  ReviewEvent,
  ReviewFinding
} from "./page";

type Props = {
  shipmentId: string;
  role: string;
  canReview: boolean;
  documents: ReviewDocument[];
  findings: ReviewFinding[];
  corrections: FieldCorrection[];
  events: ReviewEvent[];
};

type EvidenceRecord = {
  source_line?: string;
  raw_snippet?: string | null;
  matched_label?: string;
  line_number?: number;
  method?: string;
  page_number?: number | null;
  bounding_box?: { x: number; y: number; width: number; height: number } | null;
  bounding_box_scope?: "source_line" | null;
  confidence_score?: number | null;
  source_document_id?: string;
};

type AmendmentDraft = {
  subject: string;
  body: string;
  disclaimer: string;
  differences: Array<{
    label: string;
    documents: Array<{ fileName: string; value: string }>;
  }>;
};

const FIELD_LABELS: Record<string, string> = {
  document_type: "Document type",
  bill_of_lading_number: "Master Bill of Lading",
  house_bill_of_lading_number: "House Bill of Lading",
  booking_reference: "Booking reference",
  shipment_reference: "Shipment reference",
  tracking_number: "Carrier tracking / waybill",
  shipper: "Shipper / exporter",
  consignee: "Consignee / importer",
  notify_party: "Notify party",
  carrier: "Carrier",
  scac: "SCAC",
  vessel_or_flight_number: "Vessel / voyage / flight",
  origin_port: "Port of loading / origin",
  origin_unlocode: "Origin UN/LOCODE",
  destination_port: "Port of discharge / destination",
  destination_unlocode: "Destination UN/LOCODE",
  container_numbers: "Container numbers",
  seal_numbers: "Seal numbers",
  gross_weight: "Gross weight",
  weight_unit: "Gross weight unit",
  net_weight: "Net weight",
  net_weight_unit: "Net weight unit",
  package_count: "Packages / cartons",
  package_unit: "Package unit",
  measurement_cbm: "Volume (CBM)",
  cargo_description: "Cargo description",
  hs_codes: "HS codes",
  incoterms: "Incoterms",
  trade_terms: "Printed trade terms",
  freight_payment_terms: "Freight payment",
  declared_value: "Declared / invoice value",
  declared_currency: "Currency"
};

const GROUPS: Array<{ title: string; keys: string[] }> = [
  {
    title: "Document & references",
    keys: [
      "document_type", "bill_of_lading_number", "house_bill_of_lading_number",
      "booking_reference", "shipment_reference", "tracking_number"
    ]
  },
  {
    title: "Parties, carrier & routing",
    keys: [
      "shipper", "consignee", "notify_party", "carrier", "scac",
      "vessel_or_flight_number", "origin_port", "origin_unlocode",
      "destination_port", "destination_unlocode"
    ]
  },
  {
    title: "Equipment & cargo",
    keys: [
      "container_numbers", "seal_numbers", "gross_weight", "weight_unit", "net_weight",
      "net_weight_unit", "package_count", "package_unit", "measurement_cbm",
      "cargo_description", "hs_codes"
    ]
  },
  {
    title: "Commercial terms",
    keys: [
      "incoterms", "trade_terms", "freight_payment_terms",
      "declared_value", "declared_currency"
    ]
  }
];

function readable(value: string): string {
  return value.replaceAll("_", " ");
}

function documentTypeLabel(value: string): string {
  const labels: Record<string, string> = {
    bill_of_lading: "Bill of Lading",
    commercial_invoice: "Commercial Invoice",
    certificate_of_origin: "Certificate of Origin",
    packing_list: "Packing List",
    customs_declaration: "Customs Declaration",
    consignment_note: "Consignment Note",
    delivery_order: "Delivery Order",
    air_waybill: "Air Waybill",
    other: "Other",
    unknown: "Unclassified"
  };
  return labels[value] ?? readable(value);
}

function displayValue(value: unknown, key: string, data: Record<string, unknown>): string {
  if (value === null || value === undefined || value === "") return "Not found in extraction";
  if (Array.isArray(value)) return value.length ? value.map(String).join(", ") : "Empty list";
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "number") {
    if (key === "gross_weight") return value.toLocaleString("en-US") + " " + String(data.weight_unit ?? "");
    if (key === "net_weight") return value.toLocaleString("en-US") + " " + String(data.net_weight_unit ?? data.weight_unit ?? "");
    if (key === "measurement_cbm") return value.toLocaleString("en-US") + " CBM";
    if (key === "declared_value") return value.toLocaleString("en-US") + " " + String(data.declared_currency ?? "");
    if (key === "package_count") return value.toLocaleString("en-US") + (data.package_unit ? " " + String(data.package_unit) : "");
    return value.toLocaleString("en-US");
  }
  return String(value);
}

function comparisonKey(value: unknown): string {
  const values = Array.isArray(value) ? value : [value];
  return values.map((item) => String(item ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9.]+/g, " ")
    .trim()
    .replace(/\s+/g, " "))
    .filter(Boolean)
    .sort()
    .join("|");
}

function jsonForCorrection(value: unknown): string {
  if (value === null || value === undefined) return '""';
  return JSON.stringify(value, null, 2);
}

function formatTimestamp(value: string): string {
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function severityClass(value: string): string {
  const normalized = value.toLowerCase();
  if (normalized.includes("critical")) return "review-severity-critical";
  if (normalized.includes("warning")) return "review-severity-warning";
  return "review-severity-info";
}

function eventLabel(event: ReviewEvent): string {
  const labels: Record<string, string> = {
    "field_correction.proposed": "Field correction proposed",
    "field_correction.accepted": "Field correction accepted",
    "field_correction.rejected": "Field correction rejected",
    "finding.resolved": "Finding resolved",
    "finding.accepted": "Finding accepted with explanation",
    "finding.false_positive": "Finding marked as false positive"
  };
  return labels[event.event_type] ?? readable(event.event_type);
}

function eventSummary(snapshot: unknown): string {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return "";
  const record = snapshot as Record<string, unknown>;
  const field = typeof record.field_key === "string" ? FIELD_LABELS[record.field_key] ?? record.field_key : null;
  const status = typeof record.status === "string" ? readable(record.status) : null;
  const value = "value" in record ? JSON.stringify(record.value) : null;
  return [field, status, value].filter(Boolean).join(" · ");
}

export function ShipmentReviewWorkbench({
  shipmentId,
  role,
  canReview,
  documents,
  findings,
  corrections,
  events
}: Props) {
  const firstDocument = documents[0] ?? null;
  const initialField = Object.keys(firstDocument?.extracted_data ?? {}).find((key) => Boolean(FIELD_LABELS[key])) ?? "shipper";
  const [selectedDocumentId, setSelectedDocumentId] = useState(firstDocument?.id ?? "");
  const selectedDocument = documents.find((document) => document.id === selectedDocumentId) ?? firstDocument;
  const extraction = useMemo(() => selectedDocument?.extracted_data ?? {}, [selectedDocument]);
  const [selectedField, setSelectedField] = useState(initialField);
  const [proposedValue, setProposedValue] = useState(() => jsonForCorrection(firstDocument?.extracted_data?.[initialField]));
  const [amendmentDraft, setAmendmentDraft] = useState<AmendmentDraft | null>(null);
  const [amendmentBusy, setAmendmentBusy] = useState(false);
  const [amendmentError, setAmendmentError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const evidence = selectedDocument?.field_evidence?.[selectedField] as EvidenceRecord | undefined;

  const availableFields = useMemo(() => {
    const keys = Object.keys(extraction);
    return keys.filter((key) => Boolean(FIELD_LABELS[key]));
  }, [extraction]);

  const currentPendingCorrections = corrections.filter((correction) => correction.status === "pending");
  const openFindings = findings.filter((finding) => finding.status === "open");
  const selectedDocumentFindings = selectedDocument
    ? findings.filter((finding) =>
        finding.source_document_ids.includes(selectedDocument.id) || !finding.source_document_ids.length
      )
    : findings;

  const matrixGroups = GROUPS.map((group) => ({
    title: group.title,
    fields: group.keys.filter((key) => documents.some((document) => {
      const value = document.extracted_data?.[key];
      return value !== null && value !== undefined && value !== "";
    }))
  })).filter((group) => group.fields.length > 0);

  function selectMatrixCell(documentId: string, fieldKey: string) {
    const document = documents.find((item) => item.id === documentId);
    if (!document) return;
    setSelectedDocumentId(document.id);
    setSelectedField(fieldKey);
    setProposedValue(jsonForCorrection(document.extracted_data?.[fieldKey]));
  }

  function selectDocument(nextId: string) {
    setSelectedDocumentId(nextId);
    const nextDocument = documents.find((document) => document.id === nextId);
    const nextExtraction = nextDocument?.extracted_data ?? {};
    const nextField = Object.keys(nextExtraction).find((key) => Boolean(FIELD_LABELS[key])) ?? "shipper";
    setSelectedField(nextField);
    setProposedValue(jsonForCorrection(nextExtraction[nextField]));
  }

  function selectField(key: string) {
    setSelectedField(key);
    setProposedValue(jsonForCorrection(extraction[key]));
  }

  const createAmendmentDraft = useCallback(async () => {
    if (documents.length < 2 || amendmentBusy) return;
    setAmendmentBusy(true);
    setAmendmentError("");
    setCopyStatus("");
    try {
      const response = await fetch("/api/intelligence/discrepancy-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ shipmentId })
      });
      const payload = await response.json() as Partial<AmendmentDraft> & { error?: string };
      if (!response.ok) throw new Error(payload.error || "The correction request draft could not be generated.");
      if (typeof payload.subject !== "string" || typeof payload.body !== "string") {
        throw new Error("The correction request response was incomplete.");
      }
      const differences = Array.isArray(payload.differences) ? payload.differences : [];
      if (!differences.length) {
        throw new Error("No supported field differences were found across the stored source documents. Inspect the original PDFs and create a request manually if needed.");
      }
      setAmendmentDraft({
        subject: payload.subject,
        body: payload.body,
        disclaimer: typeof payload.disclaimer === "string" ? payload.disclaimer : "Unsent draft. Verify the source documents and recipient before sending.",
        differences
      });
    } catch (error) {
      setAmendmentError(error instanceof Error ? error.message : "The correction request draft could not be generated.");
    } finally {
      setAmendmentBusy(false);
    }
  }, [documents.length, amendmentBusy, shipmentId]);

  async function copyAmendmentDraft(kind: "email" | "message") {
    if (!amendmentDraft) return;
    const content = kind === "email"
      ? "Subject: " + amendmentDraft.subject + "\n\n" + amendmentDraft.body
      : amendmentDraft.body;
    try {
      await navigator.clipboard.writeText(content);
      setCopyStatus(kind === "email" ? "Email draft copied." : "Message copied.");
    } catch {
      setCopyStatus("Clipboard access was blocked. Select and copy the draft text manually.");
    }
  }

  useEffect(() => {
    function handleReviewShortcuts(event: KeyboardEvent) {
      const target = event.target;
      const editing = target instanceof HTMLElement && (
        target.isContentEditable
        || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
      );
      if (editing || event.altKey || event.ctrlKey || event.metaKey) return;

      const key = event.key.toLowerCase();
      if (key === "j" || key === "k") {
        const candidates = openFindings.filter((finding) => Boolean(FIELD_LABELS[finding.field_key]));
        if (!candidates.length) return;
        event.preventDefault();

        const currentIndex = candidates.findIndex((finding) =>
          finding.field_key === selectedField && finding.source_document_ids.includes(selectedDocumentId)
        );
        const nextIndex = currentIndex === -1
          ? key === "j" ? 0 : candidates.length - 1
          : (currentIndex + (key === "j" ? 1 : -1) + candidates.length) % candidates.length;
        const nextFinding = candidates[nextIndex];
        const nextDocument = documents.find((document) => nextFinding.source_document_ids.includes(document.id))
          ?? selectedDocument;
        if (!nextDocument) return;
        setSelectedDocumentId(nextDocument.id);
        setSelectedField(nextFinding.field_key);
        setProposedValue(jsonForCorrection(nextDocument.extracted_data?.[nextFinding.field_key]));
      } else if (key === "e") {
        event.preventDefault();
        void createAmendmentDraft();
      }
    }

    window.addEventListener("keydown", handleReviewShortcuts);
    return () => window.removeEventListener("keydown", handleReviewShortcuts);
  }, [openFindings, selectedField, selectedDocumentId, documents, selectedDocument, createAmendmentDraft]);

  return (
    <div className="review-workbench">
      <div className="review-workbench-topline">
        <div>
          <span className="review-kicker">SOURCE-TO-RECORD REVIEW</span>
          <strong>{documents.length} linked source document{documents.length === 1 ? "" : "s"}</strong>
        </div>
        <div className="review-topline-stats">
          <span>{openFindings.length} open finding{openFindings.length === 1 ? "" : "s"}</span>
          <span>{currentPendingCorrections.length} pending correction{currentPendingCorrections.length === 1 ? "" : "s"}</span>
          <span>Role: {readable(role)}</span>
          <span className="review-keyboard-hint">J / K next finding · E correction draft</span>
        </div>
      </div>

      {documents.length > 1 ? (
        <section className="review-matrix-panel" aria-labelledby="review-matrix-title">
          <div className="review-matrix-heading">
            <div>
              <span className="review-kicker">PACKET RECONCILIATION</span>
              <h2 id="review-matrix-title">Cross-document matrix</h2>
              <p>Compare extracted values across the linked source files. Select any populated cell to open its document and stored evidence anchor.</p>
            </div>
            <span className="review-source-count">{documents.length} SOURCES</span>
          </div>
          <div className="review-matrix-scroll" role="region" aria-label="Scrollable cross-document comparison" tabIndex={0}>
            <table className="review-matrix-table">
              <thead>
                <tr>
                  <th scope="col">FIELD</th>
                  {documents.map((document) => (
                    <th scope="col" key={document.id}>
                      <span>{documentTypeLabel(document.document_type)}</span>
                      <small title={document.file_name}>{document.file_name}</small>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrixGroups.map((group) => (
                  <Fragment key={group.title}>
                    <tr className="review-matrix-group-row">
                      <th scope="rowgroup" colSpan={documents.length + 1}>{group.title}</th>
                    </tr>
                    {group.fields.map((fieldKey) => {
                      const present = documents.map((document) => document.extracted_data?.[fieldKey])
                        .filter((value) => value !== null && value !== undefined && value !== "");
                      const hasVariance = new Set(present.map(comparisonKey)).size > 1;
                      return (
                        <tr key={fieldKey} className={hasVariance ? "review-matrix-row has-variance" : "review-matrix-row"}>
                          <th scope="row">
                            <span>{FIELD_LABELS[fieldKey] ?? readable(fieldKey)}</span>
                            {hasVariance ? <small>VALUES DIFFER</small> : null}
                          </th>
                          {documents.map((document) => {
                            const value = document.extracted_data?.[fieldKey];
                            const missing = value === null || value === undefined || value === "";
                            const fieldEvidence = document.field_evidence?.[fieldKey] as EvidenceRecord | undefined;
                            const active = selectedDocumentId === document.id && selectedField === fieldKey;
                            return (
                              <td key={document.id}>
                                {missing ? (
                                  <span className="review-matrix-missing">Not present</span>
                                ) : (
                                  <button
                                    type="button"
                                    className={active ? "review-matrix-cell is-selected" : "review-matrix-cell"}
                                    onClick={() => selectMatrixCell(document.id, fieldKey)}
                                    aria-label={"Inspect " + FIELD_LABELS[fieldKey] + " in " + document.file_name}
                                  >
                                    <strong>{displayValue(value, fieldKey, document.extracted_data ?? {})}</strong>
                                    <small>{typeof fieldEvidence?.page_number === "number"
                                      ? "Page " + fieldEvidence.page_number + (fieldEvidence.line_number ? " · line " + fieldEvidence.line_number : "")
                                      : fieldEvidence?.line_number
                                        ? "Source line " + fieldEvidence.line_number + " · page unresolved"
                                        : "No stored page anchor"}</small>
                                  </button>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div className="review-matrix-footnote">“Values differ” is a comparison signal, not a determination of which document is authoritative. Missing values are not treated as verified.</div>
        </section>
      ) : null}

      <div className="review-workbench-grid">
        <section className="review-source-panel">
          <div className="review-panel-header">
            <div>
              <span className="review-kicker">01 / PRIMARY EVIDENCE</span>
              <h2>Original document</h2>
            </div>
            <span className="review-source-count">{documents.length} FILES</span>
          </div>

          {documents.length > 0 && selectedDocument ? (
            <>
              <label className="review-selector-label" htmlFor="review-source-select">Review source</label>
              <select
                id="review-source-select"
                className="review-document-select"
                value={selectedDocument.id}
                onChange={(event) => selectDocument(event.target.value)}
              >
                {documents.map((document) => (
                  <option value={document.id} key={document.id}>
                    {document.file_name} · {documentTypeLabel(document.document_type)}
                  </option>
                ))}
              </select>
              <div className="review-document-meta">
                <div>
                  <strong>{selectedDocument.file_name}</strong>
                  <span>{documentTypeLabel(selectedDocument.document_type)} · {selectedDocument.file_size.toLocaleString("en-US")} bytes</span>
                </div>
                <span className="review-status-chip">{readable(selectedDocument.extraction_review_status)}</span>
              </div>
              {Array.isArray(extraction.scanned_page_numbers) && extraction.scanned_page_numbers.length > 0 ? (
                <div className="source-pdf-scan-warning" role="status">
                  <strong>Likely scanned pages: {(extraction.scanned_page_numbers as number[]).join(", ")}</strong>
                  <span>OCR is not enabled. Inspect these pages directly before approving values that lack text evidence.</span>
                </div>
              ) : null}
              <div className="review-pdf-frame">
                <SourcePdfViewer
                  key={selectedDocument.id + ":" + selectedField + ":" + String(evidence?.page_number ?? 1)}
                  documentId={selectedDocument.id}
                  fileName={selectedDocument.file_name}
                  pageNumber={typeof evidence?.page_number === "number" ? evidence.page_number : 1}
                  totalPages={null}
                  zoom={100}
                  boundingBox={evidence?.bounding_box ?? null}
                  highlight={Boolean(evidence?.bounding_box)}
                />
              </div>
              <div className="review-source-hash">
                <span>SHA-256 SOURCE FINGERPRINT</span>
                <code>{selectedDocument.sha256}</code>
              </div>
              <p className="review-evidence-footnote">
                The file is served using a short-lived signed URL after authenticated workspace membership is checked. The original PDF is not modified by this review.
              </p>
            </>
          ) : (
            <div className="review-empty-state">
              <strong>No linked documents</strong>
              <p>This shipment has no attached source document to inspect.</p>
            </div>
          )}
        </section>

        <section className="review-inspector-panel">
          <div className="review-panel-header">
            <div>
              <span className="review-kicker">02 / STRUCTURED EXTRACTION</span>
              <h2>Extracted fields</h2>
            </div>
            <span className="review-source-count">{availableFields.length} FIELDS</span>
          </div>

          {selectedDocument ? (
            <>
              <p className="review-inspector-intro">
                Select a value to inspect its source line. AI-extracted data is a draft; it is not a human-approved shipment fact.
              </p>
              <div className="review-field-groups">
                {GROUPS.map((group) => {
                  const visibleKeys = group.keys.filter((key) => availableFields.includes(key));
                  if (!visibleKeys.length) return null;
                  return (
                    <section className="review-field-group" key={group.title}>
                      <h3>{group.title}</h3>
                      <div className="review-field-list">
                        {visibleKeys.map((key) => {
                          const value = extraction[key];
                          const active = key === selectedField;
                          const fieldEvidence = selectedDocument.field_evidence?.[key] as EvidenceRecord | undefined;
                          return (
                            <button
                              type="button"
                              className={"review-field-row" + (active ? " is-selected" : "")}
                              key={key}
                              onClick={() => selectField(key)}
                              aria-pressed={active}
                            >
                              <span className="review-field-label">{FIELD_LABELS[key]}</span>
                              <strong>{displayValue(value, key, extraction)}</strong>
                              <small>
                                {typeof fieldEvidence?.page_number === "number"
                                  ? "Page " + fieldEvidence.page_number + " · line " + String(fieldEvidence.line_number ?? "—")
                                  : fieldEvidence?.line_number
                                    ? "Source line " + fieldEvidence.line_number + " · page coordinates not resolved"
                                    : value === null || value === undefined || value === ""
                                      ? "Not extracted"
                                      : "No direct text anchor recorded"}
                              </small>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>

              <section className="review-correction-editor">
                <div className="review-editor-heading">
                  <div>
                    <span className="review-kicker">SELECTED FIELD</span>
                    <h3>{FIELD_LABELS[selectedField] ?? selectedField}</h3>
                  </div>
                  <span className="review-review-state">HUMAN REVIEW REQUIRED</span>
                </div>
                <div className="review-current-value">
                  <span>EXTRACTED VALUE</span>
                  <strong>{displayValue(extraction[selectedField], selectedField, extraction)}</strong>
                </div>
                <div className="review-source-anchor">
                  <span>ORIGINAL SOURCE ANCHOR</span>
                  {evidence?.source_line ? (
                    <blockquote>
                      “{evidence.raw_snippet ?? evidence.source_line}”
                      <small>
                        {evidence.matched_label ?? "Matched source"}
                        {evidence.line_number ? " · line " + evidence.line_number : ""}
                        {typeof evidence.page_number === "number" ? " · page " + evidence.page_number : " · page unresolved"}
                      </small>
                      {evidence.bounding_box ? (
                        <small>
                          Normalized source-line box (x, y, width, height): {evidence.bounding_box.x.toFixed(4)}, {evidence.bounding_box.y.toFixed(4)}, {evidence.bounding_box.width.toFixed(4)}, {evidence.bounding_box.height.toFixed(4)}.
                          Selecting this field opens the source PDF at the matching page.
                        </small>
                      ) : null}
                    </blockquote>
                  ) : (
                    <p>No direct text anchor was stored for this field. Inspect the displayed PDF before proposing a correction.</p>
                  )}
                </div>

                {canReview ? (
                  <form action={proposeFieldCorrectionAction} className="review-correction-form">
                    <input type="hidden" name="shipmentId" value={shipmentId}/>
                    <input type="hidden" name="documentId" value={selectedDocument.id}/>
                    <input type="hidden" name="fieldKey" value={selectedField}/>
                    <label htmlFor="review-proposed-value">Proposed replacement value (JSON)</label>
                    <textarea
                      id="review-proposed-value"
                      name="proposedValue"
                      value={proposedValue}
                      onChange={(event) => setProposedValue(event.target.value)}
                      rows={3}
                      required
                      maxLength={8000}
                      spellCheck={false}
                    />
                    <small className="review-json-hint">
                      Text: &quot;value&quot; · Number: 18450 · List: [&quot;value-1&quot;, &quot;value-2&quot;]. The original extracted value remains preserved in the correction record.
                    </small>
                    <label htmlFor="review-correction-note">Reason and evidence reference</label>
                    <textarea
                      id="review-correction-note"
                      name="note"
                      placeholder="Explain what the source shows and why the extracted value should change."
                      rows={2}
                      required
                      minLength={3}
                      maxLength={2000}
                    />
                    <button className="button button-primary review-submit-button" type="submit">
                      Submit correction proposal
                    </button>
                  </form>
                ) : (
                  <div className="review-readonly-note">
                    Your workspace role is read-only for corrections. An owner, admin or operator must submit and decide changes.
                  </div>
                )}
              </section>
            </>
          ) : (
            <div className="review-empty-state">
              <strong>Extraction unavailable</strong>
              <p>Upload and process a source PDF before reviewing extracted fields.</p>
            </div>
          )}
        </section>
      </div>

      <div className="review-secondary-grid">
        <section className="review-queue-panel">
          <div className="review-panel-header">
            <div>
              <span className="review-kicker">03 / RECONCILIATION</span>
              <h2>Shipment findings</h2>
            </div>
            <div className="review-finding-tools">
              <span className="review-source-count">{openFindings.length} OPEN</span>
              <button
                type="button"
                className="button button-secondary review-email-launch"
                onClick={() => void createAmendmentDraft()}
                disabled={amendmentBusy || documents.length < 2}
                title="Generate an unsent correction request from stored document values and source evidence."
              >
                {amendmentBusy ? "Preparing…" : "Draft correction request · E"}
              </button>
            </div>
          </div>
          {selectedDocumentFindings.length ? (
            <div className="review-finding-list">
              {selectedDocumentFindings.map((finding) => (
                <article className="review-finding-card" key={finding.id}>
                  <div className="review-finding-title-row">
                    <div>
                      <span className={"review-severity " + severityClass(finding.severity)}>{readable(finding.severity)}</span>
                      <h3>{finding.title}</h3>
                    </div>
                    <span className="review-finding-status">{readable(finding.status)}</span>
                  </div>
                  <p>{finding.description}</p>
                  <div className="review-finding-observed">
                    <span>FIELD / RULE</span>
                    <strong>{FIELD_LABELS[finding.field_key] ?? finding.field_key} · {finding.rule_code}</strong>
                    <code>{JSON.stringify(finding.observed_values)}</code>
                  </div>
                  {finding.status === "open" && canReview ? (
                    <form action={resolveShipmentFindingAction} className="review-resolution-form">
                      <input type="hidden" name="shipmentId" value={shipmentId}/>
                      <input type="hidden" name="discrepancyId" value={finding.id}/>
                      <label>Decision</label>
                      <select name="resolution" defaultValue="resolved">
                        <option value="resolved">Resolve after source review</option>
                        <option value="accepted">Accept with documented explanation</option>
                        <option value="false_positive">Mark as false positive</option>
                      </select>
                      <label>Resolution reason</label>
                      <textarea name="note" rows={2} required minLength={3} maxLength={2000} placeholder="Record the evidence reviewed and why this outcome is appropriate."/>
                      <button className="button button-secondary review-submit-button" type="submit">Record finding decision</button>
                    </form>
                  ) : finding.status === "open" ? (
                    <p className="review-readonly-note">A reviewer role is required to resolve this finding.</p>
                  ) : (
                    <p className="review-resolved-note">Decision recorded{finding.resolved_at ? " · " + formatTimestamp(finding.resolved_at) : ""}.</p>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="review-empty-state">
              <strong>No open findings for this source</strong>
              <p>Findings from linked documents will appear here when reconciliation detects a review exception.</p>
            </div>
          )}
        </section>

        <section className="review-queue-panel">
          <div className="review-panel-header">
            <div>
              <span className="review-kicker">04 / CHANGE CONTROL</span>
              <h2>Correction decisions</h2>
            </div>
            <span className="review-source-count">{currentPendingCorrections.length} PENDING</span>
          </div>
          {corrections.length ? (
            <div className="review-correction-list">
              {corrections.map((correction) => {
                const sourceDocument = documents.find((document) => document.id === correction.document_id);
                return (
                  <article className="review-correction-card" key={correction.id}>
                    <div className="review-correction-card-heading">
                      <div>
                        <span>{FIELD_LABELS[correction.field_key] ?? correction.field_key}</span>
                        <strong>{sourceDocument?.file_name ?? "Source document"}</strong>
                      </div>
                      <span className={"review-correction-state review-correction-state-" + correction.status}>{readable(correction.status)}</span>
                    </div>
                    <div className="review-diff-values">
                      <div><span>DOCUMENT ORIGINAL</span><code>{JSON.stringify(correction.original_value_present ? correction.original_value : null)}</code></div>
                      {correction.shipment_original_value_present ? (
                        <div><span>SHIPMENT BEFORE PROPOSAL</span><code>{JSON.stringify(correction.shipment_original_value)}</code></div>
                      ) : null}
                      <div><span>PROPOSED</span><code>{JSON.stringify(correction.proposed_value)}</code></div>
                    </div>
                    <p>{correction.note}</p>
                    {correction.source_evidence?.source_line ? (
                      <blockquote className="review-correction-evidence">Source: {String(correction.source_evidence.source_line)}</blockquote>
                    ) : null}
                    {correction.status === "pending" && canReview ? (
                      <div className="review-decision-actions">
                        <form action={decideFieldCorrectionAction}>
                          <input type="hidden" name="shipmentId" value={shipmentId}/>
                          <input type="hidden" name="correctionId" value={correction.id}/>
                          <input type="hidden" name="decision" value="accept"/>
                          <label className="review-decision-reason">
                            <span>Acceptance reason</span>
                            <textarea name="note" rows={2} required minLength={3} maxLength={2000} placeholder="Record what the source shows and why this correction is accepted."/>
                          </label>
                          <button className="button button-primary review-decision-button" type="submit">Accept correction</button>
                        </form>
                        <form action={decideFieldCorrectionAction}>
                          <input type="hidden" name="shipmentId" value={shipmentId}/>
                          <input type="hidden" name="correctionId" value={correction.id}/>
                          <input type="hidden" name="decision" value="reject"/>
                          <label className="review-decision-reason">
                            <span>Rejection reason</span>
                            <textarea name="note" rows={2} required minLength={3} maxLength={2000} placeholder="Explain why the proposed value is not supported by the source."/>
                          </label>
                          <button className="button button-secondary review-decision-button" type="submit">Reject proposal</button>
                        </form>
                      </div>
                    ) : null}
                    {correction.status !== "pending" ? (
                      <small className="review-decision-meta">
                        {correction.reviewed_at ? formatTimestamp(correction.reviewed_at) : "Decision recorded"}
                        {correction.reviewed_by ? " · reviewer recorded" : ""}
                      </small>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="review-empty-state">
              <strong>No proposed corrections</strong>
              <p>Select an extracted field and submit a source-backed proposal to start a review decision.</p>
            </div>
          )}
        </section>
      </div>

      <section className="review-audit-panel">
        <div className="review-panel-header">
          <div>
            <span className="review-kicker">05 / IMMUTABLE HISTORY</span>
            <h2>Review audit trail</h2>
          </div>
          <span className="review-source-count">{events.length} EVENTS</span>
        </div>
        {events.length ? (
          <ol className="review-audit-list">
            {events.map((event) => (
              <li key={event.id}>
                <span className="review-audit-marker"/>
                <div>
                  <div className="review-audit-event-heading">
                    <strong>{eventLabel(event)}</strong>
                    <time dateTime={event.created_at}>{formatTimestamp(event.created_at)}</time>
                  </div>
                  <p>{event.note}</p>
                  <small>{eventSummary(event.after_snapshot) || event.entity_type + " · " + event.entity_id}</small>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <div className="review-empty-state">
            <strong>No review decisions recorded yet</strong>
            <p>Field proposals and finding decisions will be permanently added to this shipment&apos;s review ledger.</p>
          </div>
        )}
        <div className="review-audit-footnote">
          Review events are append-only at the database layer. The original source PDF, original extraction and each correction proposal are retained as separate records.
        </div>
      </section>

      {amendmentDraft ? (
        <div className="review-email-overlay" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setAmendmentDraft(null);
        }}>
          <section className="review-email-dialog" role="dialog" aria-modal="true" aria-labelledby="review-email-title">
            <div className="review-email-heading">
              <div>
                <span className="review-kicker">UNSENT AMENDMENT DRAFT</span>
                <h2 id="review-email-title">Correction request</h2>
              </div>
              <button type="button" className="button button-secondary" onClick={() => setAmendmentDraft(null)}>Close</button>
            </div>
            <p>{amendmentDraft.disclaimer}</p>
            <label htmlFor="review-email-subject">Subject</label>
            <input id="review-email-subject" value={amendmentDraft.subject} readOnly />
            <label htmlFor="review-email-body">Email body</label>
            <textarea id="review-email-body" value={amendmentDraft.body} readOnly rows={12} />
            <div className="review-email-actions">
              <button type="button" className="button button-primary" onClick={() => void copyAmendmentDraft("email")}>Copy email</button>
              <button type="button" className="button button-secondary" onClick={() => void copyAmendmentDraft("message")}>Copy WhatsApp / WeChat message</button>
              <span role="status">{copyStatus}</span>
            </div>
            <small>Nothing is sent automatically. Confirm the recipient, correct value and applicable document amendment before sending.</small>
          </section>
        </div>
      ) : null}
      {amendmentError ? <div className="review-email-error" role="alert">{amendmentError}</div> : null}
    </div>
  );
}
