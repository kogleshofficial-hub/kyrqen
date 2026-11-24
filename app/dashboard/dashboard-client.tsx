"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { TrackingShareButton } from "@/components/tracking-share-button";
import { DocumentReviewStudio } from "@/components/DocumentReviewStudio";
import { ChargeAuditPanel } from "@/components/ChargeAuditPanel";
import { FreeTimeEditor } from "@/components/FreeTimeEditor";
import { hasSupportedDocumentExtension } from "@/lib/documents/fileTypes";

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
  vessel_eta: string | null;
  free_time_days: number;
  demurrage_deadline: string | null;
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
  extraction_method?: "groq_api" | "openrouter_api" | "cloudflare_workers_ai" | "groq_vision_api" | "openrouter_vision_api" | "deterministic_image_review" | "deterministic_pdf_text";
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

function shipmentDeadlineMs(shipment: Shipment): number | null {
  if (shipment.status === "delivered") return null;
  if (shipment.demurrage_deadline) {
    const explicitDeadline = new Date(shipment.demurrage_deadline).getTime();
    return Number.isFinite(explicitDeadline) ? explicitDeadline : null;
  }
  if (!shipment.vessel_eta) return null;
  const eta = new Date(shipment.vessel_eta).getTime();
  if (!Number.isFinite(eta)) return null;
  const freeTimeDays = Number.isFinite(shipment.free_time_days)
    ? Math.max(0, Math.min(90, shipment.free_time_days))
    : 5;
  return eta + freeTimeDays * 24 * 60 * 60 * 1000;
}

function freeTimeCountdown(shipment: Shipment, nowMs: number): { label: string; className: string } {
  if (shipment.status === "delivered") {
    return { label: "DELIVERED", className: "demurrage-badge demurrage-badge-neutral" };
  }
  const deadline = shipmentDeadlineMs(shipment);
  if (deadline === null) {
    return { label: "ETA not set", className: "demurrage-badge demurrage-badge-neutral" };
  }
  const remaining = deadline - nowMs;
  if (remaining <= 0) {
    return { label: "OVERDUE · DEMURRAGE ACTIVE", className: "demurrage-badge demurrage-badge-overdue" };
  }
  const hours = Math.max(1, Math.ceil(remaining / (60 * 60 * 1000)));
  if (remaining <= 24 * 60 * 60 * 1000) {
    return {
      label: "EXPIRING IN " + hours + "H",
      className: "demurrage-badge demurrage-badge-urgent"
    };
  }
  const days = Math.floor(remaining / (24 * 60 * 60 * 1000));
  const leftoverHours = Math.floor((remaining % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  return {
    label: days + "d " + leftoverHours + "h left",
    className: "demurrage-badge demurrage-badge-safe"
  };
}

function shipmentCustomsReview(shipmentId: string, documents: DocumentRecord[]) {
  const linked = documents.filter((document) => document.shipment_id === shipmentId);
  let suggestionCount = 0;
  let warningCount = 0;
  for (const document of linked) {
    const data = document.extracted_data;
    const suggestions = data?.hs_code_suggestions;
    const warnings = data?.customs_review_warnings;
    if (Array.isArray(suggestions)) suggestionCount += suggestions.length;
    if (Array.isArray(warnings)) warningCount += warnings.length;
  }
  return { suggestionCount, warningCount };
}

function readableStatus(value: string) {
  return value.replaceAll("_", " ");
}

function extractionProviderLabel(value: string) {
  if (value === "groq_api") return "Groq · GPT-OSS 120B";
  if (value === "openrouter_api") return "OpenRouter · free router";
  if (value === "cloudflare_workers_ai") return "Cloudflare Workers AI · Llama 3.1 8B";
  if (value === "groq_vision_api") return "Groq Vision · Qwen 3.8 27B";
  if (value === "openrouter_vision_api") return "OpenRouter · Vision fallback";
  if (value === "deterministic_image_review") return "Manual image review required";
  return "Deterministic local parser";
}

function documentTypeLabel(value: unknown) {
  if (typeof value !== "string") return "Unclassified";
  const labels: Record<string, string> = {
    consignment_note: "Consignment Note",
    commercial_invoice: "Commercial Invoice",
    delivery_order: "Delivery Order",
    packing_list: "Packing List",
    bill_of_lading: "Bill of Lading",
    air_waybill: "Air Waybill",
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
  const [result, setResult] = useState<ExtractionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => setClockNow(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const prioritizedShipments = [...shipments].sort((left, right) => {
    const leftDeadline = shipmentDeadlineMs(left);
    const rightDeadline = shipmentDeadlineMs(right);
    if (leftDeadline === null && rightDeadline === null) {
      return new Date(right.created_at).getTime() - new Date(left.created_at).getTime();
    }
    if (leftDeadline === null) return 1;
    if (rightDeadline === null) return -1;
    return leftDeadline - rightDeadline;
  });

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setResult(null);

    if (!file) {
      setError("Choose a PDF or image document first.");
      return;
    }
    if (!organizationId) {
      setError("Select an organization workspace.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError("The selected document is larger than 4 MB.");
      return;
    }
    if (!hasSupportedDocumentExtension(file.name)) {
      setError("Choose a PDF, JPG, JPEG, PNG, or WEBP file.");
      return;
    }
    const acceptedTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp", "application/octet-stream"];
    if (file.type && !acceptedTypes.includes(file.type.toLowerCase())) {
      setError("Choose a supported PDF or image file.");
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
            `This exact document already exists in this workspace as "${payload.duplicate.file_name}" (record ${payload.duplicate.id}). The existing record was kept; no second upload was stored.`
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
              <thead><tr><th>SHIPMENT / REFERENCE</th><th>TRACKING</th><th>CARRIER</th><th>ROUTE</th><th>FREE TIME</th><th>STATUS / CUSTOMS</th><th>CLIENT LINK</th></tr></thead>
              <tbody>
                {shipments.length === 0 ? (
                  <tr><td className="table-empty" colSpan={7}>No shipment records yet.<br />Upload a source document to create or link a shipment record.</td></tr>
                ) : prioritizedShipments.map((shipment) => {
                  const countdown = freeTimeCountdown(shipment, clockNow);
                  const customsReview = shipmentCustomsReview(shipment.id, documents);
                  return (
                  <tr key={shipment.id}>
                    <td>{shipment.reference ?? "Needs reference"}</td>
                    <td>{shipment.tracking_number ?? "—"}</td>
                    <td>{shipment.carrier ?? "—"}</td>
                    <td>{shipment.origin_port ?? "—"} → {shipment.destination_port ?? "—"}</td>
                    <td>
                      <div className="flex flex-col items-start gap-2">
                        <span className={countdown.className} title={shipment.demurrage_deadline ?? shipment.vessel_eta ?? "No ETA recorded"}>{countdown.label}</span>
                        {shipment.status !== "delivered" ? (
                          <FreeTimeEditor
                            key={[shipment.id, shipment.vessel_eta ?? "", shipment.free_time_days, shipment.demurrage_deadline ?? ""].join("|")}
                            shipmentId={shipment.id}
                            vesselEta={shipment.vessel_eta}
                            freeTimeDays={shipment.free_time_days}
                            demurrageDeadline={shipment.demurrage_deadline}
                          />
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        <span className="status-tag">{readableStatus(shipment.status)}</span>
                        {customsReview.suggestionCount > 0 ? <span className="status-tag status-tag-needs_review">HS REVIEW · {customsReview.suggestionCount}</span> : null}
                        {customsReview.warningCount > 0 ? <span className="status-tag status-tag-failed">CUSTOMS CHECK · {customsReview.warningCount}</span> : null}
                      </div>
                    </td>
                    <td><div className="flex min-w-[190px] flex-col items-start gap-2"><TrackingShareButton shipmentId={shipment.id} reference={shipment.reference} carrier={shipment.carrier} originPort={shipment.origin_port} destinationPort={shipment.destination_port} status={shipment.status} enabled={shipment.public_tracking_enabled} /><a href={"/api/shipments/" + shipment.id + "/export?format=csv"} className="inline-flex min-h-11 items-center text-xs font-semibold text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-950">Export approved CSV ↓</a></div></td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="charge-audit-note">Free-time display uses the recorded demurrage deadline. If none is set, it estimates from the recorded vessel ETA plus the free-time days. Actual free-time start and expiry depend on the terminal and carrier terms, so confirm the dates against the arrival and discharge record before treating this as a billing deadline.</p>
        </section>

        <section className="panel">
          <div className="panel-header"><h2>Document intake</h2><span>PDF / IMAGE · UP TO 4 MB</span></div>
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
              <span>{file ? formatFileSize(file.size) + " selected" : "PDF, JPG, PNG or WEBP · freight documents and photos"}</span>
              <input
                ref={fileInputRef}
                id="shipment-pdf"
                type="file"
                accept="application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,image/webp,.webp"
                onChange={(event) => {
                  const selected = event.target.files?.[0] ?? null;
                  setFile(selected);
                  setError(null);
                  setResult(null);
                }}
              />
            </label>
            <div className="upload-actions">
              <span className="upload-note">Files stay in a private workspace bucket. PDFs are parsed locally first. If the text layer is missing or short, selected scanned-page images—or uploaded JPG, PNG and WEBP files—may be sent to the configured Groq or OpenRouter vision provider. Review provider limits and data terms before uploading customer records. Unreadable documents remain available for manual review.</span>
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
                        : result.extraction_method === "groq_vision_api"
                          ? "Groq Vision OCR · Qwen 3.8 27B"
                          : result.extraction_method === "openrouter_vision_api"
                            ? "OpenRouter Vision OCR"
                            : result.extraction_method === "deterministic_image_review"
                              ? "Manual image review required"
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

      <ChargeAuditPanel shipments={shipments} documents={documents} />
      {documentError ? <p className="dashboard-error document-error-banner">{documentError}</p> : null}
      <DocumentReviewStudio documents={documents} />
    </>
  );
}
