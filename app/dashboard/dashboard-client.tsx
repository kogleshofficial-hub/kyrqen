"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { reviewDocumentAction, setActiveWorkspaceAction } from "@/app/actions";
import { SplitScreenReviewStudio } from "@/components/SplitScreenReviewStudio";
import { CommandPalette, type CommandShipmentRecord } from "@/components/CommandPalette";
import { ActiveShipmentsBoard } from "@/components/ActiveShipmentsBoard";
import { RevenueProtection } from "@/components/RevenueProtection";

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
  created_at: string;
  vessel_eta: string | null;
  demurrage_deadline: string | null;
  free_time_days: number;
  consignee?: string | null;
  bill_of_lading_number?: string | null;
  air_waybill_number?: string | null;
  vehicle_registration?: string | null;
  container_numbers?: string[] | null;
};
type DocumentRecord = {
  id: string;
  organization_id: string;
  shipment_id: string | null;
  document_type: string;
  processing_status: string;
  extraction_review_status: string;
  approved_at: string | null;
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
  financeOrganizations: Organization[];
  needsReviewCount: number | null;
  mismatchCount: number | null;
  freeTimeAlertCount: number | null;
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

type ExtractionResult = {
  success?: boolean;
  error?: string;
  document?: { id: string; status: string; file_name: string };
  shipment?: { id: string; tracking_number: string | null; reference: string | null } | null;
  extraction?: ExtractionData;
  field_evidence?: Record<string, FieldEvidence>;
  extraction_method?: "groq_api" | "openrouter_api" | "deterministic_pdf_text" | "groq_vision_ocr" | "openrouter_vision_ocr" | "manual_review_required";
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
      ["primary_reference_number", "Primary reference"],
      ["transport_mode", "Transport mode"],
      ["bill_of_lading_number", "Master Bill of Lading"],
      ["air_waybill_number", "Air Waybill number"],
      ["invoice_number", "Invoice number"],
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
      ["vehicle_registration", "Vehicle registration"],
      ["driver_name", "Driver"],
      ["country_of_origin", "Country of origin"],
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
      ["gross_weight_kg", "Gross weight normalized (kg)"],
      ["net_weight", "Net weight"],
      ["net_weight_kg", "Net weight normalized (kg)"],
      ["package_count", "Packages / cartons"],
      ["measurement_cbm", "Volume (CBM)"],
      ["cargo_description", "Cargo description"],
      ["goods_items", "Extracted goods line items"],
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

function documentTypeLabel(value: unknown) {
  if (typeof value !== "string") return "Unclassified";
  const labels: Record<string, string> = {
    bill_of_lading: "Bill of Lading",
    commercial_invoice: "Commercial Invoice",
    packing_list: "Packing List",
    customs_declaration: "Customs Declaration",
    consignment_note: "Consignment Note",
    delivery_order: "Delivery Order",
    air_waybill: "Air Waybill",
    other: "Other",
    unknown: "Unclassified"
  };
  return labels[value] ?? readableStatus(value);
}

function classificationLabel(value: unknown) {
  if (value === "document_heading") return "Identified from document heading";
  if (value === "file_name") return "Suggested from file name - verify heading";
  if (value === "ai_model") return "AI-assisted classification - verify against source";
  return "Classification not confirmed";
}

function formatValue(value: unknown, key: string, extraction: ExtractionData): string {
  if (value === null || value === undefined || value === "") return "Not found";
  if (Array.isArray(value)) {
    if (key === "goods_items") {
      if (value.length === 0) return "None found";
      return value.slice(0, 20).map((item, index) => {
        if (!item || typeof item !== "object") return String(index + 1) + ". " + String(item);
        const record = item as Record<string, unknown>;
        const detail = [record.description, record.quantity, record.unit, record.hs_code ? "HS " + record.hs_code : null]
          .filter((entry) => entry !== null && entry !== undefined && entry !== "")
          .join(" · ");
        return String(index + 1) + ". " + detail;
      }).join(" | ");
    }
    return value.length > 0 ? value.map(String).join(", ") : "None found";
  }
  if (typeof value === "number") {
    if (key === "gross_weight") return value.toLocaleString("en-US") + " " + String(extraction.weight_unit ?? "");
    if (key === "gross_weight_kg" || key === "net_weight_kg") return value.toLocaleString("en-US") + " kg";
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

export function DashboardClient({ organizations, shipments, documents, shipmentError, documentError, financeOrganizations, needsReviewCount, mismatchCount, freeTimeAlertCount }: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExtractionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewDocumentId, setReviewDocumentId] = useState<string | null>(null);
  const [trackingUrls, setTrackingUrls] = useState<Record<string, string>>({});
  const [trackingNotice, setTrackingNotice] = useState<string | null>(null);
  const [commandShipment, setCommandShipment] = useState<CommandShipmentRecord | null>(null);

  async function ensureTrackingUrl(shipmentId: string): Promise<string> {
    const existing = trackingUrls[shipmentId];
    if (existing) return existing;
    const response = await fetch("/api/shipments/" + shipmentId + "/tracking-token", {
      method: "POST",
      headers: { "x-kyrqen-request": "1" }
    });
    const payload = await response.json() as { url?: string; error?: string };
    if (!response.ok || typeof payload.url !== "string") {
      throw new Error(payload.error ?? "A client tracking link could not be issued.");
    }
    setTrackingUrls((current) => ({ ...current, [shipmentId]: payload.url as string }));
    return payload.url;
  }

  async function copyTrackingLink(shipment: Shipment) {
    try {
      const url = await ensureTrackingUrl(shipment.id);
      await navigator.clipboard.writeText(url);
      setTrackingNotice("Client tracking link issued and copied for " + (shipment.reference ?? shipment.id) + ". Issuing a replacement link disables the previous link.");
      setCommandShipment(null);
    } catch (cause) {
      setTrackingNotice(cause instanceof Error ? cause.message : "The tracking link could not be copied.");
    }
  }

  async function copyWhatsAppStatus(shipment: Shipment) {
    try {
      const url = await ensureTrackingUrl(shipment.id);
      const statusMessage = [
        "Shipment update",
        "Reference: " + (shipment.reference ?? shipment.tracking_number ?? "Not supplied"),
        "Carrier: " + (shipment.carrier ?? "Not supplied"),
        "Route: " + (shipment.origin_port ?? "Not supplied") + " to " + (shipment.destination_port ?? "Not supplied"),
        "Status: " + readableStatus(shipment.status),
        "Client tracking: " + url
      ].join("\n");
      await navigator.clipboard.writeText(statusMessage);
      setTrackingNotice("WhatsApp status update copied. Paste it into the client conversation.");
      setCommandShipment(null);
    } catch (cause) {
      setTrackingNotice(cause instanceof Error ? cause.message : "The WhatsApp status update could not be copied.");
    }
  }

  function exportShipmentCsv() {
    const headings = ["Reference", "Tracking Number", "B/L Number", "Air Waybill", "Carrier", "Consignee", "Origin", "Destination", "Status", "Demurrage Deadline"];
    const quote = (value: unknown) => '"' + String(value ?? "").replaceAll('"', '""') + '"';
    const rows = shipments.map((shipment) => [
      shipment.reference,
      shipment.tracking_number,
      shipment.bill_of_lading_number,
      shipment.air_waybill_number,
      shipment.carrier,
      shipment.consignee,
      shipment.origin_port,
      shipment.destination_port,
      shipment.status,
      shipment.demurrage_deadline
    ].map(quote).join(","));
    const csv = [headings.map(quote).join(","), ...rows].join("\r\n");
    const blob = new Blob(["\\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement("a");
    anchor.href = url;
    anchor.download = "kyrqen-shipments.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setResult(null);

    if (!file) {
      setError("Choose a shipping document first.");
      return;
    }
    if (!organizationId) {
      setError("Select an organization workspace.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError("The selected document is larger than 15 MB.");
      return;
    }
    const allowedMimeTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
    const allowedExtensions = /\.(?:pdf|jpe?g|png|webp)$/i;
    if ((file.type && !allowedMimeTypes.has(file.type.toLowerCase())) || !allowedExtensions.test(file.name)) {
      setError("Choose a PDF, JPG, PNG or WEBP shipping document.");
      return;
    }

    setBusy(true);
    try {
      const workspaceResult = await setActiveWorkspaceAction(organizationId);
      if (!workspaceResult.ok) {
        throw new Error(workspaceResult.error);
      }

      const body = new FormData();
      body.append("file", file);

      const response = await fetch("/api/extract", {
        method: "POST",
        headers: { "x-kyrqen-request": "1" },
        body
      });
      const payload = (await response.json()) as ExtractionResult;
      if (!response.ok) throw new Error(payload.error ?? "Document processing failed.");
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
      <div className="dashboard-command-row">
        <div>
          <p className="dashboard-radar-eyebrow">MORNING OPERATIONS / RISK RADAR</p>
          <div className="dashboard-radar-items">
            <span><strong>{needsReviewCount === null ? "Unavailable" : needsReviewCount.toLocaleString("en-US")}</strong><small>Needs review</small></span>
            <span><strong>{mismatchCount === null ? "Unavailable" : mismatchCount.toLocaleString("en-US")}</strong><small>Cross-document mismatches</small></span>
            <span><strong>{freeTimeAlertCount === null ? "Unavailable" : freeTimeAlertCount.toLocaleString("en-US")}</strong><small>Free-time alerts in 48 hours</small></span>
          </div>
        </div>
        <CommandPalette
          shipments={shipments}
          documents={documents}
          onOpenDocument={setReviewDocumentId}
          onOpenShipment={setCommandShipment}
          onUpload={() => fileInputRef.current?.click()}
          onExportCsv={exportShipmentCsv}
        />
      </div>
      {trackingNotice ? <p className="tracking-copy-notice" role="status">{trackingNotice}</p> : null}
      {commandShipment ? (
        <div className="command-shipment-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setCommandShipment(null);
        }}>
          <section className="command-shipment-dialog" role="dialog" aria-modal="true" aria-labelledby="command-shipment-title">
            <div className="command-shipment-heading">
              <div>
                <p className="dashboard-radar-eyebrow">WORKSPACE SHIPMENT RECORD</p>
                <h2 id="command-shipment-title">{commandShipment.reference ?? commandShipment.tracking_number ?? "Shipment"}</h2>
              </div>
              <button type="button" className="button button-secondary" onClick={() => setCommandShipment(null)}>Close</button>
            </div>
            <div className="command-shipment-grid">
              <div><small>Carrier</small><strong>{commandShipment.carrier ?? "Not supplied"}</strong></div>
              <div><small>Consignee</small><strong>{commandShipment.consignee ?? "Not supplied"}</strong></div>
              <div><small>Route</small><strong>{(commandShipment.origin_port ?? "Origin pending") + " to " + (commandShipment.destination_port ?? "Destination pending")}</strong></div>
              <div><small>Status</small><strong>{readableStatus(commandShipment.status)}</strong></div>
              <div><small>B/L or Air Waybill</small><strong>{commandShipment.bill_of_lading_number ?? commandShipment.air_waybill_number ?? "Not supplied"}</strong></div>
              <div><small>Container or vehicle</small><strong>{commandShipment.container_numbers?.join(", ") ?? commandShipment.vehicle_registration ?? "Not supplied"}</strong></div>
              <div><small>Free-time deadline</small><strong>{commandShipment.demurrage_deadline ? new Date(commandShipment.demurrage_deadline).toLocaleString() : "Not calculated"}</strong></div>
            </div>
            <div className="command-shipment-actions">
              <button type="button" className="button button-secondary" onClick={() => void copyTrackingLink(commandShipment)}>Issue and copy client link</button>
              <button type="button" className="button button-secondary" onClick={() => void copyWhatsAppStatus(commandShipment)}>Copy WhatsApp update</button>
            </div>
          </section>
        </div>
      ) : null}
      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-header"><h2>Shipment register</h2><span>RECENT RECORDS · {shipments.length} SHOWN</span></div>
          {shipmentError ? <p className="dashboard-error">{shipmentError}</p> : null}
          <div className="shipment-table-wrap">
            <table className="shipment-table">
              <thead><tr><th>SHIPMENT / REFERENCE</th><th>TRACKING</th><th>CARRIER</th><th>ROUTE</th><th>STATUS</th><th>CLIENT LINKS</th></tr></thead>
              <tbody>
                {shipments.length === 0 ? (
                  <tr><td className="table-empty" colSpan={6}>No shipment records yet.<br />Upload a source document to create or link a shipment record.</td></tr>
                ) : shipments.map((shipment) => (
                  <tr key={shipment.id} id={"shipment-" + shipment.id}>
                    <td>{shipment.reference ?? "Needs reference"}</td>
                    <td>{shipment.tracking_number ?? "-"}</td>
                    <td>{shipment.carrier ?? "-"}</td>
                    <td>{shipment.origin_port ?? "-"} to {shipment.destination_port ?? "-"}</td>
                    <td><span className="status-tag">{readableStatus(shipment.status)}</span></td>
                    <td className="shipment-client-actions">
                      <button type="button" className="button button-secondary review-action-button" onClick={() => void copyTrackingLink(shipment)}>Copy tracking link</button>
                      <button type="button" className="button button-secondary review-action-button" onClick={() => void copyWhatsAppStatus(shipment)}>Copy WhatsApp status</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="shipment-mobile-list">
            {shipments.length === 0 ? (
              <p className="shipment-mobile-empty">No shipment records yet. Upload a source document to create or link a shipment record.</p>
            ) : shipments.map((shipment) => (
              <article className="shipment-mobile-card" key={"mobile-" + shipment.id}>
                <div className="shipment-mobile-top">
                  <strong>{shipment.reference ?? shipment.tracking_number ?? "Needs reference"}</strong>
                  <span className="status-tag">{readableStatus(shipment.status)}</span>
                </div>
                <p>{shipment.carrier ?? "Carrier not supplied"}{shipment.tracking_number ? " · " + shipment.tracking_number : ""}</p>
                <div className="shipment-mobile-route">
                  <span>{shipment.origin_port ?? "Origin not supplied"}</span>
                  <span aria-hidden="true">to</span>
                  <span>{shipment.destination_port ?? "Destination not supplied"}</span>
                </div>
                <div className="shipment-mobile-actions">
                  <button type="button" className="button button-secondary" onClick={() => void copyTrackingLink(shipment)}>Copy client tracking link</button>
                  <button type="button" className="button button-secondary" onClick={() => void copyWhatsAppStatus(shipment)}>Copy WhatsApp update</button>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header"><h2>Document intake</h2><span>PDF OR IMAGE / UP TO 15 MB</span></div>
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
              <span>{file ? formatFileSize(file.size) + " selected" : "PDF, JPG, PNG or WEBP · seven freight document types"}</span>
              <input
                ref={fileInputRef}
                id="shipment-pdf"
                type="file"
                accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                capture="environment"
                onChange={(event) => {
                  const selected = event.target.files?.[0] ?? null;
                  setFile(selected);
                  setError(null);
                  setResult(null);
                }}
              />
            </label>
            <div className="upload-actions">
              <span className="upload-note">Files are stored privately. Searchable PDFs are parsed locally first. Scanned PDFs and images may be sent to the configured vision provider for OCR, and extracted text may be sent to Groq or OpenRouter. Do not upload customer documents without authorization.</span>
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
                  <span>{result.extraction_method === "groq_api" ? "Groq API · GPT-OSS 120B" : result.extraction_method === "openrouter_api" ? "OpenRouter · model router" : result.extraction_method === "groq_vision_ocr" ? "Groq Vision OCR" : result.extraction_method === "openrouter_vision_ocr" ? "OpenRouter Vision OCR" : result.extraction_method === "manual_review_required" ? "Manual review · no OCR provider" : "Local deterministic text rules"}</span>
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
                                {evidence ? (
                                  <small>Source line {evidence.line_number} · {evidence.matched_label}: {evidence.source_line}</small>
                                ) : value !== null && value !== undefined && value !== "" ? (
                                  <small>AI-extracted value · verify against the source</small>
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
                <tr><td className="table-empty" colSpan={6}>No documents in this workspace yet.<br />Upload a Bill of Lading, Consignment Note, Delivery Order, Air Waybill, invoice, packing list or customs declaration to begin.</td></tr>
              ) : documents.map((document) => {
                const pendingReview = document.extraction_review_status === "pending";
                const canApprove = pendingReview
                  && document.processing_status === "processed"
                  && document.missing_fields.length === 0;
                const canReject = pendingReview && !document.shipment_id;

                return (
                  <tr key={document.id}>
                    <td className="document-file-cell">
                      <strong>{document.file_name}</strong>
                      <small>{documentTypeLabel(document.document_type)} · {formatFileSize(document.file_size)}</small>
                      {document.missing_fields.length > 0 ? (
                        <small className="document-missing">Needs fields: {document.missing_fields.slice(0, 3).join(", ")}</small>
                      ) : null}
                      {document.processing_error ? <small className="document-error">{document.processing_error}</small> : null}
                    </td>
                    <td>{formatDate(document.created_at)}</td>
                    <td>{document.shipment_id ? "Linked to shipment" : "Not linked"}</td>
                    <td><span className={"status-tag status-tag-" + document.processing_status}>{readableStatus(document.processing_status)}</span></td>
                    <td className="document-review-cell">
                      {pendingReview ? (
                        <button type="button" className="button button-secondary review-action-button" onClick={() => setReviewDocumentId(document.id)}>Review fields</button>
                      ) : null}
                      <span className={"status-tag " + (document.extraction_review_status === "approved"
                        ? "status-tag-processed"
                        : document.extraction_review_status === "rejected"
                          ? "status-tag-failed"
                          : "status-tag-needs_review")}>
                        {readableStatus(document.extraction_review_status)}
                      </span>
                      {canApprove ? (
                        <form action={reviewDocumentAction} className="document-review-form">
                          <input type="hidden" name="documentId" value={document.id} />
                          <input type="hidden" name="decision" value="approve" />
                          <button className="button button-primary review-action-button" type="submit">
                            {document.shipment_id ? "Confirm existing link" : "Approve & create shipment"}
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
                        <form action={reviewDocumentAction} className="document-review-form">
                          <input type="hidden" name="documentId" value={document.id} />
                          <input type="hidden" name="decision" value="reject" />
                          <button className="button button-secondary review-action-button" type="submit">Reject document</button>
                        </form>
                      ) : null}
                    </td>
                    <td><a className="document-download" href={"/api/documents/" + document.id + "/download?download=1"}>Download source ↗</a></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="document-register-footnote">Downloads use short-lived signed links. Access is checked against your authenticated workspace membership.</div>
      </section>
      {reviewDocumentId ? (
        <SplitScreenReviewStudio
          key={reviewDocumentId}
          documentId={reviewDocumentId}
          onClose={() => setReviewDocumentId(null)}
          onSaved={() => router.refresh()}
        />
      ) : null}
      <ActiveShipmentsBoard shipments={shipments} />
      {financeOrganizations.length > 0 ? <RevenueProtection organizations={financeOrganizations} shipments={shipments} documents={documents} /> : null}
    </>
  );
}
