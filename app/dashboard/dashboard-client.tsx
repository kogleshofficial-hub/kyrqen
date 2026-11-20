"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { reviewDocumentAction } from "@/app/actions";
import { TrackingShareButton } from "@/components/tracking-share-button";

type Organization = { id: string; name: string; slug: string };
type Shipment = {
  id: string;
  organization_id: string;
  reference: string | null;
  tracking_number: string | null;
  carrier: string | null;
  origin_port: string | null;
  destination_port: string | null;
  status: string;
  public_tracking_enabled: boolean;
  created_at: string;
};
type DocumentRecord = {
  id: string;
  organization_id: string;
  shipment_id: string | null;
  document_type: string;
  processing_status: string;
  extraction_review_status: string;
  approved_at: string | null;
  approved_by: string | null;
  sha256: string;
  extraction_provider: string;
  extracted_data: Record<string, unknown> | null;
  field_evidence: Record<string, FieldEvidence>;
  file_name: string;
  file_size: number;
  missing_fields: string[];
  processing_error: string | null;
  created_at: string;
};
type Props = {
  organizations: Organization[];
  shipments: Shipment[];
  documents: DocumentRecord[];
  shipmentError: string | null;
  documentError: string | null;
};

type ExtractionData = {
  document_type: string;
  classification_source: string;
  [key: string]: unknown;
};

type FieldEvidence = {
  source_line: string;
  matched_label: string;
  line_number: number;
  method: string;
};

type Discrepancy = {
  rule_code: string;
  field_key: string;
  severity: "critical_review" | "warning" | "advisory";
  title: string;
  description: string;
  observed_values: Record<string, unknown>;
  source_document_ids: string[];
};

type FieldRecord = {
  value: unknown;
  confidence: "high" | "medium" | "unverified" | "not_present";
  source_snippet: string | null;
};

type ExtractionResult = {
  success?: boolean;
  error?: string;
  document?: { id: string; status: string; file_name: string };
  shipment?: { id: string; tracking_number: string | null; reference: string | null } | null;
  extraction?: ExtractionData;
  fields?: Record<string, FieldRecord>;
  field_evidence?: Record<string, FieldEvidence>;
  duplicate?: { id: string; file_name: string; processing_status: string };
  extraction_method?: "groq_api" | "openrouter_api" | "cloudflare_workers_ai" | "deterministic_pdf_text";
  extraction_warnings?: string[];
  invalid_container_numbers?: Array<{
    containerNumber: string;
    calculatedCheckDigit: number;
    suggestedCorrection: string;
  }>;
  discrepancies?: Discrepancy[];
  discrepancy_audit_warning?: string | null;
  validation?: { is_complete: boolean; missing_fields: string[]; requires_human_review: boolean };
  audit_logged?: boolean;
};

const fieldGroups: Array<{ title: string; fields: Array<[string, string]> }> = [
  {
    title: "Document & references",
    fields: [
      ["document_type", "Document type"],
      ["bill_of_lading_number", "Master Bill of Lading"],
      ["house_bill_of_lading_number", "House Bill of Lading"],
      ["booking_reference", "Booking reference"],
      ["shipment_reference", "Shipment reference"],
      ["tracking_number", "Carrier tracking / waybill"]
    ]
  },
  {
    title: "Parties, carrier & routing",
    fields: [
      ["shipper", "Shipper / exporter"],
      ["consignee", "Consignee / importer"],
      ["notify_party", "Notify party"],
      ["carrier", "Carrier"],
      ["scac", "SCAC"],
      ["vessel_or_flight_number", "Vessel / voyage / flight"],
      ["origin_port", "Port of loading / origin"],
      ["origin_unlocode", "Origin UN/LOCODE"],
      ["destination_port", "Port of discharge / destination"],
      ["destination_unlocode", "Destination UN/LOCODE"]
    ]
  },
  {
    title: "Equipment & cargo",
    fields: [
      ["container_numbers", "Container numbers"],
      ["gross_weight", "Gross weight"],
      ["net_weight", "Net weight"],
      ["package_count", "Packages / cartons"],
      ["measurement_cbm", "Volume (CBM)"],
      ["cargo_description", "Cargo description"],
      ["hs_codes", "HS codes"]
    ]
  },
  {
    title: "Commercial terms",
    fields: [
      ["incoterms", "Incoterms"],
      ["freight_payment_terms", "Freight payment"],
      ["declared_value", "Declared / invoice value"],
      ["declared_currency", "Currency"]
    ]
  }
];

function readableStatus(value: string) {
  return value.replaceAll("_", " ");
}

function extractionProviderLabel(value: string) {
  if (value === "groq_api") return "Groq · GPT-OSS 120B";
  if (value === "openrouter_api") return "OpenRouter · free router";
  if (value === "cloudflare_workers_ai") return "Cloudflare Workers AI · Llama 3.1 8B";
  return "Deterministic local parser";
}

function documentTypeLabel(value: unknown) {
  if (typeof value !== "string") return "Unclassified";
  const labels: Record<string, string> = {
    bill_of_lading: "Bill of Lading",
    commercial_invoice: "Commercial Invoice",
    packing_list: "Packing List",
    customs_declaration: "Customs Declaration",
    other: "Other",
    unknown: "Unclassified"
  };
  return labels[value] ?? readableStatus(value);
}

function classificationLabel(value: unknown) {
  if (value === "document_heading") return "Identified from document heading";
  if (value === "file_name") return "Suggested from file name — verify heading";
  if (value === "ai_model") return "AI-assisted classification — verify against source";
  return "Classification not confirmed";
}

function formatValue(value: unknown, key: string, extraction: ExtractionData): string {
  if (value === null || value === undefined || value === "") return "Not found";
  if (Array.isArray(value)) return value.length > 0 ? value.map(String).join(", ") : "None found";
  if (typeof value === "number") {
    if (key === "gross_weight") return value.toLocaleString("en-US") + " " + String(extraction.weight_unit ?? "");
    if (key === "net_weight") return value.toLocaleString("en-US") + " " + String(extraction.net_weight_unit ?? extraction.weight_unit ?? "");
    if (key === "measurement_cbm") return value.toLocaleString("en-US") + " CBM";
    if (key === "declared_value") return value.toLocaleString("en-US") + " " + String(extraction.declared_currency ?? "");
    if (key === "package_count") return value.toLocaleString("en-US") + (extraction.package_unit ? " " + String(extraction.package_unit) : "");
    return value.toLocaleString("en-US");
  }
  return String(value);
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function formatDate(value: string) {
  return value.slice(0, 10);
}

function severityLabel(value: Discrepancy["severity"]) {
  if (value === "critical_review") return "Critical review";
  if (value === "warning") return "Warning";
  return "Advisory";
}

export function DashboardClient({ organizations, shipments, documents, shipmentError, documentError }: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [reviewingDocumentId, setReviewingDocumentId] = useState<string | null>(null);
  const [result, setResult] = useState<ExtractionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setResult(null);

    if (!file) {
      setError("Choose a PDF document first.");
      return;
    }
    if (!organizationId) {
      setError("Select an organization workspace.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError("The selected PDF is larger than 4 MB.");
      return;
    }
    if (file.type && file.type !== "application/pdf") {
      setError("Choose a PDF file. Other file types are not accepted.");
      return;
    }

    const body = new FormData();
    body.append("file", file);
    body.append("organizationId", organizationId);

    setBusy(true);
    try {
      const response = await fetch("/api/extract", {
        method: "POST",
        headers: { "x-kyrqen-request": "1" },
        body
      });
      const payload = (await response.json()) as ExtractionResult;
      if (!response.ok) {
        if (response.status === 409 && payload.duplicate) {
          setError(
            `This exact PDF already exists in this workspace as "${payload.duplicate.file_name}" (record ${payload.duplicate.id}). The existing record was kept; no second upload was stored.`
          );
          router.refresh();
          return;
        }
        throw new Error(payload.error ?? "Document processing failed.");
      }
      setResult(payload);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to upload this document.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-header"><h2>Shipment register</h2><span>RECENT RECORDS · {shipments.length} SHOWN</span></div>
          {shipmentError ? <p className="dashboard-error">{shipmentError}</p> : null}
          <div className="shipment-table-wrap">
            <table className="shipment-table">
              <thead><tr><th>SHIPMENT / B/L REFERENCE</th><th>TRACKING</th><th>CARRIER</th><th>ROUTE</th><th>STATUS</th><th>CLIENT LINK</th></tr></thead>
              <tbody>
                {shipments.length === 0 ? (
                  <tr><td className="table-empty" colSpan={6}>No shipment records yet.<br />Upload a source document to create or link a shipment record.</td></tr>
                ) : shipments.map((shipment) => (
                  <tr key={shipment.id}>
                    <td>{shipment.reference ?? "Needs reference"}</td>
                    <td>{shipment.tracking_number ?? "—"}</td>
                    <td>{shipment.carrier ?? "—"}</td>
                    <td>{shipment.origin_port ?? "—"} → {shipment.destination_port ?? "—"}</td>
                    <td><span className="status-tag">{readableStatus(shipment.status)}</span></td>
                    <td><div className="flex min-w-[190px] flex-col items-start gap-2"><TrackingShareButton shipmentId={shipment.id} reference={shipment.reference} carrier={shipment.carrier} originPort={shipment.origin_port} destinationPort={shipment.destination_port} status={shipment.status} enabled={shipment.public_tracking_enabled} /><a href={"/api/shipments/" + shipment.id + "/export?format=csv"} className="inline-flex min-h-11 items-center text-xs font-semibold text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-950">Export approved CSV ↓</a></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header"><h2>Document intake</h2><span>PDF / UP TO 4 MB</span></div>
          <form className="upload-panel-body" onSubmit={handleUpload}>
            <label className="field-label" htmlFor="upload-organization">Save to workspace</label>
            <select
              className="upload-select"
              id="upload-organization"
              value={organizationId}
              onChange={(event) => setOrganizationId(event.target.value)}
            >
              {organizations.map((organization) => (
                <option value={organization.id} key={organization.id}>{organization.name}</option>
              ))}
            </select>
            <label className="upload-drop" htmlFor="shipment-pdf">
              <span className="upload-icon">↑</span>
              <strong>{file ? file.name : "Choose a shipping document"}</strong>
              <span>{file ? formatFileSize(file.size) + " selected" : "PDF only · Bill of Lading, invoice, packing list"}</span>
              <input
                ref={fileInputRef}
                id="shipment-pdf"
                type="file"
                accept="application/pdf,.pdf"
                onChange={(event) => {
                  const selected = event.target.files?.[0] ?? null;
                  setFile(selected);
                  setError(null);
                  setResult(null);
                }}
              />
            </label>
            <div className="upload-actions">
              <span className="upload-note">Files stay in a private workspace bucket. PDF text is parsed locally first. When enabled, text may be sent in order to Groq, OpenRouter, or Cloudflare Workers AI; each provider has its own limits and billing terms. Deterministic local parsing remains the final fallback. Upload customer documents only with authorization.</span>
              <button className="button button-primary" type="submit" disabled={busy || !file}>
                {busy ? "Processing…" : "Upload & extract ↗"}
              </button>
            </div>
            {error ? <p className="upload-result error" role="alert">{error}</p> : null}
            {result ? (
              <div className="upload-result success" role="status">
                <div className="extraction-result-heading">
                  <div>
                    <strong>{documentTypeLabel(result.extraction?.document_type)}</strong>
                    <small>{classificationLabel(result.extraction?.classification_source)}</small>
                  </div>
                  <span className={"status-tag " + (result.validation?.requires_human_review ? "status-tag-needs_review" : "status-tag-processed")}>
                    {readableStatus(result.document?.status ?? "saved")}
                  </span>
                </div>
                <div className="extraction-meta">
                  <span>{result.document?.file_name ?? "Uploaded PDF"}</span>
                  <span>{result.extraction_method === "groq_api"
                    ? "Groq · GPT-OSS 120B"
                    : result.extraction_method === "openrouter_api"
                      ? "OpenRouter · free model router"
                      : result.extraction_method === "cloudflare_workers_ai"
                        ? "Cloudflare Workers AI · Llama 3.1 8B"
                        : "Local deterministic text rules"}</span>
                  {result.shipment?.reference ? <span>Shipment: {result.shipment.reference}</span> : null}
                  {result.shipment?.tracking_number ? <span>Tracking: {result.shipment.tracking_number}</span> : null}
                </div>
                <p className="extraction-review-note">
                  {result.validation?.requires_human_review
                    ? "Review required: resolve the missing fields or validation issues. No shipment record has been created."
                    : "Extraction is awaiting an authorized operator's approval. No shipment record has been created yet."}
                </p>

                {result.validation?.missing_fields?.length ? (
                  <div className="extraction-warning">
                    <strong>Review required</strong>
                    <span>{result.validation.missing_fields.map((field) => field.replaceAll("_", " ")).join(" · ")}</span>
                  </div>
                ) : null}

                {result.extraction ? (
                  <div className="extraction-groups">
                    {fieldGroups.map((group) => (
                      <section className="extraction-group" key={group.title}>
                        <h3>{group.title}</h3>
                        <div className="extraction-fields">
                          {group.fields.map(([key, label]) => {
                            const value = result.extraction?.[key];
                            const evidence = result.field_evidence?.[key];
                            return (
                              <div className="extraction-field" key={key}>
                                <span>{label}</span>
                                <strong>{key === "document_type"
                                  ? documentTypeLabel(value)
                                  : formatValue(value, key, result.extraction as ExtractionData)}</strong>
                                {result.fields?.[key] ? (
                                  <small className={result.fields[key].confidence === "high" ? "document-review-evidence-strong" : "document-review-unverified"}>
                                    Evidence: {result.fields[key].confidence.replaceAll("_", " ")}
                                    {result.fields[key].source_snippet ? " · " + result.fields[key].source_snippet : ""}
                                  </small>
                                ) : evidence ? (
                                  <small>Source line {evidence.line_number} · {evidence.matched_label}: {evidence.source_line}</small>
                                ) : value !== null && value !== undefined && value !== "" ? (
                                  <small className="document-review-unverified">Evidence snippet unavailable · verify against the source</small>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                  </div>
                ) : null}

                {result.invalid_container_numbers?.map((item) => (
                  <div className="extraction-warning" key={item.containerNumber}>
                    <strong>ISO 6346 check-digit review: {item.containerNumber}</strong>
                    <span>The calculated check digit is {item.calculatedCheckDigit}. The suggested full number is {item.suggestedCorrection}; verify the original printed identifier. Kyrqen has not changed it.</span>
                  </div>
                ))}

                {result.discrepancies?.length ? (
                  <section className="discrepancy-panel">
                    <div className="discrepancy-heading">
                      <h3>Cross-document review findings</h3>
                      <span>{result.discrepancies.length} finding{result.discrepancies.length === 1 ? "" : "s"}</span>
                    </div>
                    {result.discrepancies.map((finding, index) => (
                      <div className={"discrepancy-item discrepancy-" + finding.severity} key={finding.rule_code + finding.field_key + index}>
                        <div><strong>{finding.title}</strong><span>{severityLabel(finding.severity)}</span></div>
                        <p>{finding.description}</p>
                        <small>{Object.entries(finding.observed_values).map(([label, value]) => label + ": " + JSON.stringify(value)).join(" · ")}</small>
                      </div>
                    ))}
                    <p className="document-register-footnote">These are data-quality review signals, not a legal customs decision or an automatic customs hold.</p>
                  </section>
                ) : null}

                {result.discrepancy_audit_warning ? (
                  <div className="extraction-warning">{result.discrepancy_audit_warning}</div>
                ) : null}

                {result.extraction_warnings?.map((warning, index) => (
                  <div className="document-error" key={index}>{warning}</div>
                ))}
                <div className="extraction-footer">
                  <span>{result.audit_logged ? "Upload event recorded in workspace audit log" : "Upload event could not be written to the audit log"}</span>
                  <span>{Object.keys(result.field_evidence ?? {}).length} source-linked field(s)</span>
                </div>
              </div>
            ) : null}
          </form>
        </section>
      </div>

      <section className="panel document-panel">
        <div className="panel-header"><h2>Document register</h2><span>LATEST {documents.length} OF ALL DOCUMENTS</span></div>
        {documentError ? <p className="dashboard-error document-error-banner">{documentError}</p> : null}
        <div className="document-table-wrap">
          <table className="document-table">
            <thead>
              <tr><th>SOURCE FILE</th><th>UPLOADED</th><th>SHIPMENT LINK</th><th>PROCESSING</th><th>HUMAN REVIEW</th><th>ACTION</th></tr>
            </thead>
            <tbody>
              {documents.length === 0 ? (
                <tr><td className="table-empty" colSpan={6}>No documents in this workspace yet.<br />Upload a Bill of Lading, invoice or packing list to begin.</td></tr>
              ) : documents.map((document) => {
                const pendingReview = document.extraction_review_status === "pending";
                const canApprove = pendingReview
                  && document.processing_status === "processed"
                  && document.missing_fields.length === 0;
                const canReject = pendingReview && !document.shipment_id;
                const isReviewing = reviewingDocumentId === document.id;

                return (
                  <tr key={document.id}>
                    <td className="document-file-cell">
                      <strong>{document.file_name}</strong>
                      <small>{documentTypeLabel(document.document_type)} · {formatFileSize(document.file_size)}</small>
                      <small>Extraction engine: {extractionProviderLabel(document.extraction_provider)}</small>
                      {document.missing_fields.length > 0 ? (
                        <small className="document-missing">Needs fields: {document.missing_fields.slice(0, 3).join(", ")}</small>
                      ) : null}
                      {document.processing_error ? <small className="document-error">{document.processing_error}</small> : null}
                      <details className="document-review-details">
                        <summary>Inspect extracted draft &amp; evidence</summary>
                        {document.extracted_data ? (
                          <div className="document-review-fields">
                            {Object.entries(document.extracted_data)
                              .filter(([, value]) => value !== null && value !== undefined && value !== "")
                              .map(([key, value]) => {
                                const evidence = document.field_evidence?.[key];
                                const shownValue = Array.isArray(value)
                                  ? value.map(String).join(", ")
                                  : typeof value === "object"
                                    ? JSON.stringify(value)
                                    : String(value);
                                return (
                                  <div className="document-review-field" key={key}>
                                    <strong>{key.replaceAll("_", " ")}</strong>
                                    <span>{shownValue}</span>
                                    {evidence?.source_line ? (
                                      <small>Source line {evidence.line_number}: “{evidence.source_line}”</small>
                                    ) : (
                                      <small className="document-review-unverified">No deterministic source-line match. Verify this value in the original PDF.</small>
                                    )}
                                  </div>
                                );
                              })}
                          </div>
                        ) : (
                          <p className="document-review-note">No structured extraction is available for this record.</p>
                        )}
                        <div className="document-fingerprint">
                          <span>SHA-256 fingerprint</span>
                          <code>{document.sha256}</code>
                        </div>
                      </details>
                    </td>
                    <td>{formatDate(document.created_at)}</td>
                    <td>{document.shipment_id ? "Linked to shipment" : "Not linked"}</td>
                    <td><span className={"status-tag status-tag-" + document.processing_status}>{readableStatus(document.processing_status)}</span></td>
                    <td className="document-review-cell">
                      <span className={"status-tag " + (document.extraction_review_status === "approved"
                        ? "status-tag-processed"
                        : document.extraction_review_status === "rejected"
                          ? "status-tag-failed"
                          : "status-tag-needs_review")}>
                        {readableStatus(document.extraction_review_status)}
                      </span>
                      {document.approved_at ? (
                        <small className="document-review-note">
                          Approved {formatDate(document.approved_at)}
                          {document.approved_by ? " · by " + document.approved_by.slice(0, 8) : ""}
                        </small>
                      ) : null}
                      {canApprove ? (
                        <form
                          action={reviewDocumentAction}
                          className="document-review-form"
                          onSubmit={() => setReviewingDocumentId(document.id)}
                        >
                          <input type="hidden" name="documentId" value={document.id} />
                          <input type="hidden" name="decision" value="approve" />
                          <button
                            className="button button-primary review-action-button"
                            type="submit"
                            disabled={isReviewing}
                          >
                            {isReviewing ? "Saving decision…" : document.shipment_id ? "Confirm existing link" : "Approve & create shipment"}
                          </button>
                        </form>
                      ) : pendingReview && !document.shipment_id ? (
                        <small className="document-review-note">
                          {document.missing_fields.length > 0
                            ? "Resolve missing fields before approval."
                            : "Awaiting validation before approval."}
                        </small>
                      ) : null}
                      {canReject ? (
                        <form
                          action={reviewDocumentAction}
                          className="document-review-form"
                          onSubmit={() => setReviewingDocumentId(document.id)}
                        >
                          <input type="hidden" name="documentId" value={document.id} />
                          <input type="hidden" name="decision" value="reject" />
                          <button
                            className="button button-secondary review-action-button"
                            type="submit"
                            disabled={isReviewing}
                          >
                            {isReviewing ? "Saving decision…" : "Reject document"}
                          </button>
                        </form>
                      ) : null}
                    </td>
                    <td><a className="document-download" href={"/api/documents/" + document.id + "/download"}>Download PDF ↗</a></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="document-register-footnote">Downloads use short-lived signed links. Access is checked against your authenticated workspace membership.</div>
      </section>
    </>
  );
}
