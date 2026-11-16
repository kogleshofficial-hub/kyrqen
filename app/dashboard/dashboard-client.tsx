"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Organization = { id: string; name: string; slug: string };
type Shipment = {
  id: string;
  organization_id: string;
  tracking_number: string | null;
  carrier: string | null;
  origin_port: string | null;
  destination_port: string | null;
  status: string;
  created_at: string;
};
type DocumentRecord = {
  id: string;
  organization_id: string;
  shipment_id: string | null;
  document_type: string;
  processing_status: string;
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
type ExtractionPreview = {
  tracking_number: string | null;
  carrier: string | null;
  origin_port: string | null;
  destination_port: string | null;
  document_type: string;
};
type ExtractionResult = {
  success?: boolean;
  error?: string;
  document?: { id: string; status: string; file_name: string };
  shipment?: { id: string; tracking_number: string | null } | null;
  extraction?: ExtractionPreview;
  extraction_method?: "cloudflare_workers_ai" | "deterministic_pdf_text";
  extraction_warnings?: string[];
  invalid_container_numbers?: Array<{
    containerNumber: string;
    calculatedCheckDigit: number;
    suggestedCorrection: string;
  }>;
  validation?: { is_complete: boolean; missing_fields: string[]; requires_human_review: boolean };
};

function readableStatus(value: string) {
  return value.replaceAll("_", " ");
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function formatDate(value: string) {
  return value.slice(0, 10);
}

export function DashboardClient({ organizations, shipments, documents, shipmentError, documentError }: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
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
      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-header"><h2>Shipment register</h2><span>RECENT RECORDS · {shipments.length} SHOWN</span></div>
          {shipmentError ? <p className="dashboard-error">Unable to load shipments: {shipmentError}</p> : null}
          <div className="shipment-table-wrap">
            <table className="shipment-table">
              <thead><tr><th>TRACKING REFERENCE</th><th>CARRIER</th><th>ROUTE</th><th>STATUS</th></tr></thead>
              <tbody>
                {shipments.length === 0 ? (
                  <tr><td className="table-empty" colSpan={4}>No shipment records yet.<br />Upload a source document to create the first record.</td></tr>
                ) : shipments.map((shipment) => (
                  <tr key={shipment.id}>
                    <td>{shipment.tracking_number ?? "Needs review"}</td>
                    <td>{shipment.carrier ?? "—"}</td>
                    <td>{shipment.origin_port ?? "—"} → {shipment.destination_port ?? "—"}</td>
                    <td><span className="status-tag">{readableStatus(shipment.status)}</span></td>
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
              <span className="upload-note">Files are stored privately. PDF text is processed on this server by default; if optional Cloudflare Workers AI is enabled, document content is sent to Cloudflare. Upload only documents you are authorized to process.</span>
              <button className="button button-primary" type="submit" disabled={busy || !file}>
                {busy ? "Processing…" : "Upload & extract ↗"}
              </button>
            </div>
            {error ? <p className="upload-result error" role="alert">{error}</p> : null}
            {result ? (
              <div className="upload-result success" role="status">
                <strong>
                  {result.extraction_method === "cloudflare_workers_ai"
                    ? "AI extraction completed."
                    : "PDF text extraction completed using deterministic rules."}
                </strong><br />
                File: {result.document?.file_name ?? "Uploaded PDF"}<br />
                Status: {readableStatus(result.document?.status ?? "saved")}.
                {result.validation?.requires_human_review ? " Human review is required before relying on these fields." : " Required fields were present; verify against the source document before operational use."}
                {result.extraction_method === "deterministic_pdf_text"
                  ? <div className="document-error">No AI model was used for this extraction. Kyrqen read the PDF text layer and applied deterministic field rules.</div>
                  : null}
                {result.validation?.missing_fields?.length ? <div>Missing: {result.validation.missing_fields.join(", ")}</div> : null}
                {result.extraction_warnings?.map((warning, index) => (
                  <div className="document-error" key={index}>{warning}</div>
                ))}
                {result.invalid_container_numbers?.map((item) => (
                  <div className="document-error" key={item.containerNumber}>
                    Container {item.containerNumber} failed the ISO 6346 check-digit test.
                    {item.suggestedCorrection ? " Calculated check digit suggests " + item.suggestedCorrection + "; verify it against the source." : ""}
                  </div>
                ))}
                {result.extraction ? (
                  <div className="extraction-preview">
                    <div><span>Tracking reference</span><strong>{result.extraction.tracking_number ?? "Not found"}</strong></div>
                    <div><span>Carrier</span><strong>{result.extraction.carrier ?? "Not found"}</strong></div>
                    <div><span>Route</span><strong>{(result.extraction.origin_port ?? "Unknown") + " → " + (result.extraction.destination_port ?? "Unknown")}</strong></div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </form>
        </section>
      </div>

      <section className="panel document-panel">
        <div className="panel-header"><h2>Document register</h2><span>LATEST {documents.length} OF ALL DOCUMENTS</span></div>
        {documentError ? <p className="dashboard-error document-error-banner">Some document information could not be loaded. Refresh the page or contact your workspace administrator.</p> : null}
        <div className="document-table-wrap">
          <table className="document-table">
            <thead>
              <tr><th>SOURCE FILE</th><th>UPLOADED</th><th>SHIPMENT LINK</th><th>PROCESSING</th><th>ACTION</th></tr>
            </thead>
            <tbody>
              {documents.length === 0 ? (
                <tr><td className="table-empty" colSpan={5}>No documents in this workspace yet.<br />Upload a Bill of Lading, invoice or packing list to begin.</td></tr>
              ) : documents.map((document) => (
                <tr key={document.id}>
                  <td className="document-file-cell">
                    <strong>{document.file_name}</strong>
                    <small>{readableStatus(document.document_type)} · {formatFileSize(document.file_size)}</small>
                    {document.missing_fields.length > 0 ? (
                      <small className="document-missing">Needs fields: {document.missing_fields.slice(0, 3).join(", ")}</small>
                    ) : null}
                    {document.processing_error ? <small className="document-error">{document.processing_error}</small> : null}
                  </td>
                  <td>{formatDate(document.created_at)}</td>
                  <td>{document.shipment_id ? "Linked to shipment" : "Not linked"}</td>
                  <td><span className={"status-tag status-tag-" + document.processing_status}>{readableStatus(document.processing_status)}</span></td>
                  <td><a className="document-download" href={"/api/documents/" + document.id + "/download"}>Download PDF ↗</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="document-register-footnote">Downloads use short-lived signed links. Access is checked against your authenticated workspace membership.</div>
      </section>
    </>
  );
}
