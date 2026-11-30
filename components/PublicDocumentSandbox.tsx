"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";

type DemoEvidence = {
  source_line?: string;
  raw_snippet?: string | null;
  matched_label?: string;
  line_number?: number;
  page_number?: number | null;
  bounding_box?: { x: number; y: number; width: number; height: number } | null;
  method?: string;
};

type DemoResult = {
  success: true;
  document: { file_name: string; pages: number; text_characters: number; stored: false };
  extraction: Record<string, unknown>;
  field_evidence: Record<string, DemoEvidence>;
  container_validation: Array<{
    container_number: string;
    valid: boolean;
    expected_check_digit: number | null;
    suggested_correction: string | null;
  }>;
  master_awb_validation: { valid: boolean; expectedCheckDigit?: number | null } | null;
  validation: { is_complete: boolean; missing_fields: string[]; requires_human_review: true; shipment_created: false };
  extraction_method: string;
  warnings: string[];
};

const FIELD_LABELS: Record<string, string> = {
  document_type: "Document type",
  shipment_reference: "Shipment reference",
  bill_of_lading_number: "Bill of Lading number",
  booking_reference: "Booking reference",
  shipper: "Shipper",
  consignee: "Consignee",
  carrier: "Carrier",
  origin_port: "Origin port",
  destination_port: "Destination port",
  origin_unlocode: "Origin UN/LOCODE",
  destination_unlocode: "Destination UN/LOCODE",
  container_numbers: "Containers",
  gross_weight: "Gross weight",
  net_weight: "Net weight",
  package_count: "Packages",
  measurement_cbm: "Volume",
  incoterms: "Incoterms",
  declared_value: "Declared value",
  declared_currency: "Currency",
  hs_codes: "HS codes"
};

function display(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not found";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "None found";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function PublicDocumentSandbox() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<DemoResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0] ?? null;
    setFile(next);
    setResult(null);
    setError("");
  }

  async function runExtraction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;

    setBusy(true);
    setError("");
    setResult(null);

    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/demo/extract", {
        method: "POST",
        body,
        cache: "no-store",
        credentials: "same-origin"
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const message = payload && typeof payload.error === "string"
          ? payload.error
          : "The sample could not be processed.";
        throw new Error(message);
      }
      setResult(payload as DemoResult);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The sample could not be processed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="public-sandbox" id="live-sandbox" aria-labelledby="public-sandbox-heading">
      <div className="public-sandbox-intro">
        <div className="eyebrow">TRY THE DOCUMENT ENGINE</div>
        <h2 id="public-sandbox-heading">One document.<br /><span>A real extraction preview.</span></h2>
        <p>Upload a sample PDF to see what Kyrqen can identify from its readable text layer. No account is required, and this public demonstration does not save the file or create a shipment.</p>
        <div className="public-sandbox-guardrails">
          <span>PDF only · 2 MB maximum</span>
          <span>3 samples per hour per network</span>
          <span>No shipment writes</span>
        </div>
      </div>

      <div className="public-sandbox-workspace">
        <form className="public-sandbox-upload" onSubmit={runExtraction}>
          <label htmlFor="public-demo-file">Select a freight document</label>
          <input
            id="public-demo-file"
            type="file"
            accept=".pdf,application/pdf"
            onChange={onFileChange}
            disabled={busy}
          />
          <div className="public-sandbox-fileline">
            <span>{file ? file.name : "No document selected"}</span>
            <span>{file ? (file.size / 1024 / 1024).toFixed(2) + " MB" : "2 MB limit"}</span>
          </div>
          <button className="button button-primary" type="submit" disabled={!file || busy}>
            {busy ? "Reading document…" : "Extract sample"}
          </button>
          <p>Readable PDF text is processed locally by the Kyrqen parser. Scanned image-only PDFs are not OCR-processed by this public endpoint.</p>
          {error ? <div className="public-sandbox-error" role="alert">{error}</div> : null}
        </form>

        {busy ? (
          <div className="public-sandbox-empty" role="status">
            <span className="public-sandbox-spinner" aria-hidden="true" />
            <strong>Building a reviewable draft</strong>
            <p>Reading the PDF text layer and matching extracted values to source lines.</p>
          </div>
        ) : null}

        {!busy && !result ? (
          <div className="public-sandbox-empty">
            <span className="public-sandbox-empty-mark" aria-hidden="true">PDF</span>
            <strong>Draft first. Verify next. Commit last.</strong>
            <p>Your result will appear here with extracted fields, validation signals and source evidence.</p>
          </div>
        ) : null}

        {result ? (
          <div className="public-sandbox-result" aria-live="polite">
            <div className="public-sandbox-result-heading">
              <div>
                <span className="review-kicker">UNVERIFIED SAMPLE</span>
                <h3>{result.document.file_name}</h3>
                <p>{result.document.pages} page(s) · {result.document.text_characters.toLocaleString("en-US")} readable characters</p>
              </div>
              <span className="public-sandbox-draft-pill">DRAFT ONLY</span>
            </div>

            <div className="public-sandbox-fields">
              {Object.entries(result.extraction)
                .filter(([key, value]) => FIELD_LABELS[key] && value !== null && value !== "" && !(Array.isArray(value) && !value.length))
                .map(([key, value]) => {
                  const evidence = result.field_evidence[key];
                  return (
                    <article className="public-sandbox-field" key={key}>
                      <span>{FIELD_LABELS[key] ?? key}</span>
                      <strong>{display(value)}</strong>
                      {evidence ? (
                        <small>
                          {typeof evidence.page_number === "number" ? "Page " + evidence.page_number : "Page unresolved"}
                          {evidence.line_number ? " · line " + evidence.line_number : ""}
                          {evidence.matched_label ? " · " + evidence.matched_label : ""}
                        </small>
                      ) : <small>No direct text anchor</small>}
                      {evidence?.raw_snippet ? <blockquote>{evidence.raw_snippet}</blockquote> : null}
                    </article>
                  );
                })}
            </div>

            {result.container_validation.length ? (
              <div className="public-sandbox-checks">
                <h4>Container identifier checks</h4>
                {result.container_validation.map((item) => (
                  <p key={item.container_number}>
                    <strong>{item.container_number}</strong>
                    <span className={item.valid ? "is-valid" : "is-invalid"}>
                      {item.valid ? "Check digit valid" : "Check digit invalid"}
                    </span>
                    {!item.valid && item.expected_check_digit !== null
                      ? <small>Expected digit: {item.expected_check_digit}</small>
                      : null}
                  </p>
                ))}
              </div>
            ) : null}

            <div className="public-sandbox-checks">
              <h4>Review readiness</h4>
              <p>{result.validation.missing_fields.length
                ? result.validation.missing_fields.length + " review item(s) need attention"
                : "No required-field gaps detected by the sample rules"}</p>
              {result.validation.missing_fields.length ? (
                <ul>{result.validation.missing_fields.map((field) => <li key={field}>{field.replaceAll("_", " ")}</li>)}</ul>
              ) : null}
            </div>

            <div className="public-sandbox-warning">
              {result.warnings.map((warning) => <p key={warning}>{warning}</p>)}
              <strong>No shipment was created. The source PDF and this preview were not saved.</strong>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
