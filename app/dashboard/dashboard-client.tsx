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

type Props = {
  organizations: Organization[];
  shipments: Shipment[];
  shipmentError: string | null;
};

type ExtractionResult = {
  success?: boolean;
  error?: string;
  document?: { id: string; status: string; file_name: string };
  shipment?: { id: string; tracking_number: string | null } | null;
  validation?: { is_complete: boolean; missing_fields: string[]; requires_human_review: boolean };
};

function readableStatus(value: string) {
  return value.replaceAll("_", " ");
}

export function DashboardClient({ organizations, shipments, shipmentError }: Props) {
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
    <div className="dashboard-grid">
      <section className="panel">
        <div className="panel-header"><h2>Shipment register</h2><span>RECENT RECORDS</span></div>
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
            <span>{file ? (file.size / 1024).toFixed(0) + " KB selected" : "PDF only · Bill of Lading, invoice, packing list"}</span>
            <input
              ref={fileInputRef}
              id="shipment-pdf"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => {
                const selected = event.target.files?.[0] ?? null;
                setFile(selected);
                setError(null);
              }}
            />
          </label>
          <div className="upload-actions">
            <span className="upload-note">Files are stored in a private organization folder.</span>
            <button className="button button-primary" type="submit" disabled={busy || !file}>
              {busy ? "Processing…" : "Upload & extract ↗"}
            </button>
          </div>
          {error ? <p className="upload-result error" role="alert">{error}</p> : null}
          {result ? (
            <div className="upload-result success" role="status">
              <strong>Document processed.</strong><br />
              Status: {result.document?.status ?? "saved"}. {result.validation?.requires_human_review ? "Some fields need human review." : "Required fields were present in the extraction."}
              {result.validation?.missing_fields?.length ? <div>Missing: {result.validation.missing_fields.join(", ")}</div> : null}
              {result.document?.id ? <div>Document ID: {result.document.id}</div> : null}
            </div>
          ) : null}
        </form>
      </section>
    </div>
  );
}
