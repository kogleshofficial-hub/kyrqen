"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { linkSupportingDocumentAction, reviewDocumentAction } from "@/app/actions";
import { runBrowserPdfOcr } from "@/lib/extraction/browserOcr";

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
  extracted_data: Record<string, unknown> | null;
  field_evidence: Record<string, FieldEvidence> | null;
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
  scanned_page_numbers?: number[];
  ocr_status?: "not_assessed" | "required_not_configured" | "completed" | "partial";
  ocr_engine?: string | null;
  ocr_languages?: string[];
  document_specific_fields?: Record<string, string | null>;
  line_items?: Array<{
    description: string;
    quantity: number | null;
    unit: string | null;
    unit_price: number | null;
    amount: number | null;
    tax_rate: number | null;
    hs_code: string | null;
  }>;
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
  extraction_method?: "groq_api" | "openrouter_api" | "deterministic_pdf_text";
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

function documentTypeLabel(value: unknown, extraction?: Record<string, unknown> | null) {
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
  const specific = extraction?.document_specific_fields;
  const subtype = specific && typeof specific === "object" && !Array.isArray(specific)
    ? (specific as Record<string, unknown>).document_subtype
    : null;
  const subtypeLabels: Record<string, string> = {
    credit_note: "Credit Note",
    purchase_order: "Purchase Order",
    proforma_invoice: "Proforma Invoice",
    certificate_of_origin: "Certificate of Origin",
    arrival_notice: "Arrival Notice",
    booking_confirmation: "Booking Confirmation",
    shipping_instruction: "Shipping Instructions",
    proof_of_delivery: "Proof of Delivery"
  };
  if (value === "other" && typeof subtype === "string" && subtypeLabels[subtype]) return subtypeLabels[subtype];
  return labels[value] ?? readableStatus(value);
}

function classificationLabel(value: unknown) {
  if (value === "document_heading") return "Identified from document heading";
  if (value === "file_name") return "Suggested from file name .  verify heading";
  if (value === "ai_model") return "Provider-suggested classification. Verify against source.";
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

function formatSavedValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not found";
  if (Array.isArray(value)) return value.map((item) => formatSavedValue(item)).join(" · ");
  if (typeof value === "object") return JSON.stringify(value) ?? ". ";
  return String(value);
}

function readableFieldName(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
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

function createSamplePdf(): File {
  const lines = [
    "KYRQEN SAMPLE PACKET - DEMONSTRATION ONLY",
    "NOT VALID FOR CARRIAGE - DO NOT USE FOR A REAL SHIPMENT",
    "BILL OF LADING",
    "Master B/L No: DEMO-BL-2026-001",
    "Booking Reference: DEMO-BKG-001",
    "Shipment Reference: DEMO-SHIPMENT-001",
    "Shipper: Example Export Sdn Bhd",
    "Consignee: Example Import BV",
    "Vessel/Voyage: DEMO VOYAGER / 001W",
    "Port of Loading: Port Klang",
    "Port of Discharge: Rotterdam",
    "Container No.: CMAU1234565",
    "Gross Weight: 18,000 KGS",
    "Net Weight: 18,500 KGS",
    "Number of Packages: 240 CARTONS",
    "Measurement CBM: 38.500 CBM",
    "Incoterms 2020: FOB Port Klang",
    "FOR PRODUCT DEMONSTRATION ONLY - NOT A VALID TRANSPORT DOCUMENT"
  ];
  const escapePdfText = (value: string) => value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const commands = ["BT", "/F1 9 Tf", "48 760 Td"];
  lines.forEach((line, index) => {
    if (index > 0) commands.push("0 -14 Td");
    commands.push("(" + escapePdfText(line) + ") Tj");
  });
  commands.push("ET");
  const stream = commands.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + new TextEncoder().encode(stream).length + " >>\nstream\n" + stream + "\nendstream"
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(new TextEncoder().encode(pdf).length);
    pdf += (index + 1) + " 0 obj\n" + objects[index] + "\nendobj\n";
  }
  const xrefOffset = new TextEncoder().encode(pdf).length;
  pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, "0") + " 00000 n \n";
  pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF";
  return new File([new TextEncoder().encode(pdf)], "Kyrqen-Sample-Bill-of-Lading.pdf", {
    type: "application/pdf",
    lastModified: Date.now()
  });
}

export function DashboardClient({ organizations, shipments, documents, shipmentError, documentError }: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExtractionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocrLanguage, setOcrLanguage] = useState("eng+msa");
  const [ocrProgress, setOcrProgress] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [copiedFindingId, setCopiedFindingId] = useState<string | null>(null);

  async function processUpload(uploadFile: File | null, useSampleTextLayer = false) {
    setError(null);
    setResult(null);

    if (!uploadFile) {
      setError("Choose a PDF document first.");
      return;
    }
    if (!organizationId) {
      setError("Select an organization workspace.");
      return;
    }
    if (uploadFile.size > 4 * 1024 * 1024) {
      setError("The selected PDF is larger than 4 MB.");
      return;
    }
    if (uploadFile.type && uploadFile.type !== "application/pdf") {
      setError("Choose a PDF file. Other file types are not accepted.");
      return;
    }

    setBusy(true);
    setOcrProgress("Preparing private browser-side OCR…");
    try {
      let ocrPages: Awaited<ReturnType<typeof runBrowserPdfOcr>>["pages"] = [];
      let ocrLanguages: string[] = [];
      let ocrFallback = "";

      if (useSampleTextLayer) {
        setOcrProgress("Demo PDF has a selectable text layer. Running the normal extraction and review flow…");
      } else {
        try {
          const ocrResult = await runBrowserPdfOcr(uploadFile, ocrLanguage, setOcrProgress);
          ocrPages = ocrResult.pages;
          ocrLanguages = ocrResult.languages;
          setOcrProgress(ocrResult.attemptedPageNumbers.length
            ? "OCR evidence prepared for page(s) " + ocrResult.attemptedPageNumbers.join(", ") + ". Submitting the draft…"
            : "No low-text pages were found. Native PDF text extraction will be used.");
        } catch (ocrError) {
          ocrFallback = ocrError instanceof Error ? ocrError.message : "Browser OCR could not run.";
          setOcrProgress("Browser OCR unavailable. Low-text pages will be held for direct operator inspection.");
        }
      }

      const body = new FormData();
      body.append("file", uploadFile);
      body.append("organizationId", organizationId);
      const ocrJson = JSON.stringify(ocrPages);
      const ocrBytes = new TextEncoder().encode(ocrJson).byteLength;
      if (ocrBytes <= 240_000) {
        body.append("ocrPages", ocrJson);
        body.append("ocrLanguages", JSON.stringify(ocrLanguages));
      } else {
        ocrFallback = "OCR evidence exceeded the 240 KB transfer limit. Detected low-text pages will require manual review.";
        setOcrProgress("OCR evidence exceeded the secure transfer limit. Pages will require manual review.");
        body.append("ocrPages", "[]");
        body.append("ocrLanguages", JSON.stringify(ocrLanguages));
      }

      const response = await fetch("/api/extract", {
        method: "POST",
        headers: { "x-kyrqen-request": "1" },
        body
      });
      const payload = (await response.json()) as ExtractionResult;
      if (!response.ok) throw new Error(payload.error ?? "Document processing failed.");
      if (ocrFallback) {
        payload.extraction_warnings = [...(payload.extraction_warnings ?? []), ocrFallback];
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


  async function copyDiscrepancyForChat(finding: Discrepancy, key: string) {
    const message = [
      "Kyrqen document review",
      "Finding: " + finding.title,
      "Field / rule: " + finding.field_key + " · " + finding.rule_code,
      "Details: " + finding.description,
      "Observed values: " + JSON.stringify(finding.observed_values),
      "Please compare these details with the original source document and confirm the authoritative value. This draft does not change the document."
    ].join("\n");
    try {
      await navigator.clipboard.writeText(message);
      setCopiedFindingId(key);
      window.setTimeout(() => setCopiedFindingId((current) => current === key ? null : current), 1800);
    } catch {
      setCopiedFindingId("copy-error");
    }
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await processUpload(file);
  }

  async function handleSamplePacket() {
    const sample = createSamplePdf();
    setFile(sample);
    setError(null);
    setResult(null);
    await processUpload(sample, true);
  }

  return (
    <>
      <div className="dashboard-grid">
        <section className="panel" id="shipment-register">
          <div className="panel-header"><h2>Shipment register</h2><span>RECENT RECORDS · {shipments.length} SHOWN</span></div>
          {shipmentError ? <p className="dashboard-error">{shipmentError}</p> : null}
          <div className="shipment-table-wrap">
            <table className="shipment-table">
              <thead><tr><th>SHIPMENT / B/L REFERENCE</th><th>TRACKING</th><th>CARRIER</th><th>ROUTE</th><th>STATUS</th></tr></thead>
              <tbody>
                {shipments.length === 0 ? (
                  <tr><td className="table-empty" colSpan={5}>No shipment records yet.<br />Upload a source document to create or link a shipment record.</td></tr>
                ) : shipments.map((shipment) => (
                  <tr key={shipment.id}>
                    <td><Link className="shipment-review-link" href={"/workspace/shipments/" + shipment.id + "/review"}>{shipment.reference ?? shipment.tracking_number ?? "Open evidence review"} ↗</Link></td>
                    <td>{shipment.tracking_number ?? ". "}</td>
                    <td>{shipment.carrier ?? ". "}</td>
                    <td>{shipment.origin_port ?? ". "} → {shipment.destination_port ?? ". "}</td>
                    <td><span className="status-tag">{readableStatus(shipment.status)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel" id="document-intake">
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
            <div className="upload-step-tracker" aria-label="Three-step packet workflow">
              <div className="upload-step is-current"><span>1</span><strong>Drop Packet</strong><small>B/L · Invoice · Packing List · AWB</small></div>
              <i aria-hidden="true">→</i>
              <div className="upload-step"><span>2</span><strong>Review Flags</strong><small>Container · AWB · Weight · Terms</small></div>
              <i aria-hidden="true">→</i>
              <div className="upload-step"><span>3</span><strong>Approve &amp; Send</strong><small>Authorized human sign-off</small></div>
            </div>
            <div className="upload-drop-actions">
              <label
                className={"upload-drop" + (dragActive ? " is-dragging" : "")}
                htmlFor="shipment-pdf"
                onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
                onDragLeave={(event) => { event.preventDefault(); setDragActive(false); }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragActive(false);
                  const dropped = event.dataTransfer.files?.[0] ?? null;
                  if (!dropped) return;
                  if ((dropped.type && dropped.type !== "application/pdf") || !dropped.name.toLowerCase().endsWith(".pdf")) {
                    setError("Choose a PDF file. Other file types are not accepted.");
                    return;
                  }
                  setFile(dropped);
                  setError(null);
                  setResult(null);
                }}
              >
                <span className="upload-icon">↑</span>
                <strong>{file ? file.name : "Drop a shipment PDF here"}</strong>
                <span>{file ? formatFileSize(file.size) + " selected" : "Drop a PDF here or browse files · up to 4 MB"}</span>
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
              <button className="button button-secondary sample-packet-button" type="button" onClick={handleSamplePacket} disabled={busy}>
                ✦ Try with Sample Packet (1-Click)
              </button>
            </div>
            <label className="field-label" htmlFor="ocr-language">Scanned document language</label>
            <select
              className="upload-select"
              id="ocr-language"
              value={ocrLanguage}
              onChange={(event) => setOcrLanguage(event.target.value)}
              disabled={busy}
            >
              <option value="eng">English</option>
              <option value="eng+msa">English + Malay</option>
              <option value="eng+chi_sim">English + Simplified Chinese</option>
              <option value="eng+tam">English + Tamil</option>
              <option value="eng+ara">English + Arabic</option>
              <option value="eng+fra">English + French</option>
              <option value="eng+deu">English + German</option>
              <option value="eng+spa">English + Spanish</option>
            </select>
            <details className="upload-privacy-details">
              <summary>How privacy &amp; OCR work ⓘ</summary>
              <p>The original PDF is uploaded to Kyrqen&apos;s private document storage through the authenticated workspace flow. Scanned pages can be rendered and OCR-processed in your browser; only extracted text candidates and page coordinates accompany the request. If a hosted extraction provider has already been configured by the workspace, extracted text may be sent to it for structured fields. Extraction remains a draft, and low-text pages still require operator inspection before shipment approval.</p>
            </details>
            <div className="upload-actions">
              <span className="upload-note">Your PDF stays private to this workspace. Extraction creates a draft; an authorized operator reviews it before approval.</span>
              <button className="button button-primary" type="submit" disabled={busy || !file}>
                {busy ? "Processing…" : "Upload & review draft →"}
              </button>
            </div>
            {busy ? (
              <div className="upload-scan-pulse" role="status" aria-live="polite">
                <span className="upload-scan-indicator" aria-hidden="true" />
                <div><strong>Preparing your document review…</strong><small>Extracting readable text, preparing source evidence and checking available shipment fields.</small></div>
              </div>
            ) : null}
            {ocrProgress ? <p className="upload-result" role="status">{ocrProgress}</p> : null}
            {error ? <p className="upload-result error" role="alert">{error}</p> : null}
            {result ? (
              <div className="upload-result success" role="status">
                <div className="extraction-result-heading">
                  <div>
                    <strong>{documentTypeLabel(result.extraction?.document_type, result.extraction as Record<string, unknown> | undefined)}</strong>
                    <small>{classificationLabel(result.extraction?.classification_source)}</small>
                  </div>
                  <span className={"status-tag " + (result.validation?.requires_human_review ? "status-tag-needs_review" : "status-tag-processed")}>
                    {readableStatus(result.document?.status ?? "saved")}
                  </span>
                </div>
                <div className="extraction-meta">
                  <span>{result.document?.file_name ?? "Uploaded PDF"}</span>
                  <span>{result.extraction_method === "groq_api" ? "Groq API · GPT-OSS 120B" : result.extraction_method === "openrouter_api" ? "OpenRouter · free model router" : "Local deterministic text rules"}</span>
                  {result.extraction?.ocr_status && result.extraction.ocr_status !== "not_assessed"
                    ? <span>Browser OCR: {result.extraction.ocr_status.replaceAll("_", " ")} · {result.extraction.scanned_page_numbers?.length ?? 0} page(s)</span>
                    : null}
                  {result.extraction?.ocr_languages?.length
                    ? <span>OCR language(s): {result.extraction.ocr_languages.join(", ")}</span>
                    : null}
                  {result.shipment?.reference ? <span>Shipment: {result.shipment.reference}</span> : null}
                  {result.shipment?.tracking_number ? <span>Tracking: {result.shipment.tracking_number}</span> : null}
                </div>
                <p className="extraction-review-note">
                  {result.validation?.requires_human_review
                    ? "Review required: resolve the missing fields or validation issues. No shipment record has been created."
                    : "Extraction is awaiting an authorized operator's approval. No shipment record has been created yet."}
                </p>
                <div className={"extraction-outcome-banner " + (((result.discrepancies?.length ?? 0) + (result.invalid_container_numbers?.length ?? 0)) > 0 || result.validation?.requires_human_review ? "is-review" : "is-pending")}>
                  <strong>{(result.discrepancies?.length ?? 0) + (result.invalid_container_numbers?.length ?? 0) > 0
                    ? ((result.discrepancies?.length ?? 0) + (result.invalid_container_numbers?.length ?? 0)) + " review signal(s) need operator attention"
                    : result.validation?.requires_human_review
                      ? "Manual review is still required"
                      : "No current validation signals · awaiting operator sign-off"}</strong>
                  <span>These are extraction and validation results for this document draft. Confirm the source evidence; nothing is approved or committed yet.</span>
                </div>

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
                    {Object.entries(result.extraction.document_specific_fields ?? {})
                      .filter(([key, value]) => key !== "document_subtype" && value !== null && value !== "")
                      .length > 0 ? (
                      <section className="extraction-group">
                        <h3>Document-specific details</h3>
                        <div className="extraction-fields">
                          {Object.entries(result.extraction.document_specific_fields ?? {})
                            .filter(([key, value]) => key !== "document_subtype" && value !== null && value !== "")
                            .map(([key, value]) => {
                              const evidence = result.field_evidence?.[key];
                              return (
                                <div className="extraction-field" key={key}>
                                  <span>{readableFieldName(key)}</span>
                                  <strong>{String(value)}</strong>
                                  {evidence ? (
                                    <small>{evidence.method === "file_name" ? "Filename hint: " + evidence.source_line : "Source line " + evidence.line_number + " · " + evidence.matched_label + ": " + evidence.source_line}</small>
                                  ) : (
                                    <small>AI-extracted value · verify against the original</small>
                                  )}
                                </div>
                              );
                            })}
                        </div>
                      </section>
                    ) : null}
                    {result.extraction.line_items?.length ? (
                      <section className="extraction-group">
                        <h3>Extracted line items · {result.extraction.line_items.length}</h3>
                        <div className="shipment-table-wrap">
                          <table className="shipment-table">
                            <thead><tr><th>DESCRIPTION</th><th>QUANTITY</th><th>UNIT PRICE</th><th>AMOUNT</th><th>TAX RATE</th><th>HS CODE</th></tr></thead>
                            <tbody>
                              {result.extraction.line_items.map((item, index) => (
                                <tr key={index}>
                                  <td>{item.description}</td>
                                  <td>{item.quantity === null ? ". " : String(item.quantity) + (item.unit ? " " + item.unit : "")}</td>
                                  <td>{item.unit_price === null ? ". " : item.unit_price.toLocaleString("en-US")}</td>
                                  <td>{item.amount === null ? ". " : item.amount.toLocaleString("en-US")}</td>
                                  <td>{item.tax_rate === null ? ". " : String(item.tax_rate) + "%"}</td>
                                  <td>{item.hs_code ?? ". "}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <small>Line items are model-extracted candidates. Reconcile quantities, unit prices, taxes and totals against the source before approval.</small>
                      </section>
                    ) : null}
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
                    {result.discrepancies.map((finding, index) => {
                      const copyKey = finding.rule_code + ":" + finding.field_key + ":" + index;
                      return (
                        <div className={"discrepancy-item discrepancy-" + finding.severity} key={copyKey}>
                          <div><strong>{finding.title}</strong><span>{severityLabel(finding.severity)}</span></div>
                          <p>{finding.description}</p>
                          <small>{Object.entries(finding.observed_values).map(([label, value]) => label + ": " + JSON.stringify(value)).join(" · ")}</small>
                          <button type="button" className="review-chat-copy-button" onClick={() => void copyDiscrepancyForChat(finding, copyKey)}>
                            {copiedFindingId === copyKey ? "Copied ✓" : copiedFindingId === "copy-error" ? "Clipboard unavailable" : "Copy for WhatsApp / WeChat"}
                          </button>
                        </div>
                      );
                    })}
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

      <section className="panel document-panel" id="document-register">
        <div className="panel-header"><h2>Document register</h2><span>LATEST {documents.length} OF ALL DOCUMENTS</span></div>
        {documentError ? <p className="dashboard-error document-error-banner">{documentError}</p> : null}
        <div className="document-table-wrap">
          <table className="document-table">
            <thead>
              <tr><th>SOURCE FILE</th><th>UPLOADED</th><th>SHIPMENT LINK</th><th>PROCESSING</th><th>HUMAN REVIEW</th><th>ACTION</th></tr>
            </thead>
            <tbody>
              {documents.length === 0 ? (
                <tr><td className="table-empty" colSpan={6}>No documents in this workspace yet.<br />Upload a freight, commercial or supporting trade document to begin.</td></tr>
              ) : documents.map((document) => {
                const pendingReview = document.extraction_review_status === "pending";
                const storedData = document.extracted_data;
                const storedSpecific = storedData?.document_specific_fields;
                const storedSubtype = storedSpecific && typeof storedSpecific === "object" && !Array.isArray(storedSpecific)
                  ? (storedSpecific as Record<string, unknown>).document_subtype
                  : null;
                const needsExistingShipmentLink = document.document_type === "other"
                  && typeof storedSubtype === "string"
                  && ["credit_note", "purchase_order", "proforma_invoice", "certificate_of_origin", "arrival_notice", "booking_confirmation", "shipping_instruction", "proof_of_delivery"].includes(storedSubtype)
                  && pendingReview
                  && document.missing_fields.length === 1
                  && document.missing_fields[0] === "existing_shipment_association_required"
                  && !document.shipment_id;
                const organizationShipments = shipments.filter((shipment) => shipment.organization_id === document.organization_id);
                const canReject = pendingReview && !document.shipment_id;

                return (
                  <tr key={document.id}>
                    <td className="document-file-cell">
                      <strong>{document.file_name}</strong>
                      <small>{documentTypeLabel(document.document_type, document.extracted_data)} · {formatFileSize(document.file_size)}</small>
                      {document.missing_fields.length > 0 ? (
                        <small className="document-missing">Needs fields: {document.missing_fields.slice(0, 3).join(", ")}</small>
                      ) : null}
                      {document.processing_error ? <small className="document-error">{document.processing_error}</small> : null}
                      {document.extracted_data ? (
                        <details className="document-extraction-details">
                          <summary>View extracted fields</summary>
                          <div className="document-extraction-details-body">
                            {Object.entries(document.extracted_data)
                              .filter(([key, value]) => key !== "classification_source" && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0))
                              .map(([key, value]) => {
                                const evidence = document.field_evidence?.[key];
                                return (
                                  <div key={key}>
                                    <strong>{readableFieldName(key)}</strong>
                                    <span>{formatSavedValue(value)}</span>
                                    {evidence ? <small>{evidence.method === "file_name" ? "Filename hint · " + evidence.source_line : "Source line " + evidence.line_number + " · " + evidence.matched_label}</small> : null}
                                  </div>
                                );
                              })}
                          </div>
                        </details>
                      ) : null}
                    </td>
                    <td>{formatDate(document.created_at)}</td>
                    <td>{document.shipment_id ? "Linked to shipment" : "Not linked"}</td>
                    <td>
                      <span className={"status-tag " + (document.processing_status === "processed" ? "status-pill-success" : document.processing_status === "failed" ? "status-pill-warning" : "status-pill-neutral")}>
                        {document.processing_status === "processed" ? "Extracted ✓" : document.processing_status === "failed" ? "Needs Manual Check" : readableStatus(document.processing_status)}
                      </span>
                    </td>
                    <td className="document-review-cell">
                      <span className={"status-tag " + (document.extraction_review_status === "approved"
                        ? "status-pill-success"
                        : document.extraction_review_status === "rejected"
                          ? "status-pill-danger"
                          : document.missing_fields.length > 0
                            ? "status-pill-warning"
                            : "status-pill-info")}>
                        {document.extraction_review_status === "approved"
                          ? "Approved"
                          : document.extraction_review_status === "rejected"
                            ? "Rejected"
                            : document.missing_fields.length > 0
                              ? "Missing Fields"
                              : pendingReview
                                ? "Ready to Review"
                                : readableStatus(document.extraction_review_status)}
                      </span>
                      {pendingReview ? (
                        <Link className="button button-primary review-action-button" href={document.shipment_id
                          ? "/workspace/shipments/" + document.shipment_id + "/review"
                          : "/workspace/review/" + document.id}>
                          Review &amp; Approve →
                        </Link>
                      ) : null}
                      {needsExistingShipmentLink ? (
                        organizationShipments.length > 0 ? (
                          <form action={linkSupportingDocumentAction} className="document-review-form">
                            <input type="hidden" name="documentId" value={document.id} />
                            <label className="field-label" htmlFor={"existing-shipment-" + document.id}>Associate with existing shipment</label>
                            <select
                              className="upload-select"
                              id={"existing-shipment-" + document.id}
                              name="shipmentId"
                              required
                              defaultValue=""
                            >
                              <option value="" disabled>Select a shipment…</option>
                              {organizationShipments.map((shipment) => (
                                <option value={shipment.id} key={shipment.id}>
                                  {shipment.reference ?? shipment.tracking_number ?? "Shipment"} · {shipment.origin_port ?? "Origin"} → {shipment.destination_port ?? "Destination"}
                                </option>
                              ))}
                            </select>
                            <button className="button button-secondary review-action-button" type="submit">Link to existing shipment</button>
                          </form>
                        ) : (
                          <small className="document-review-note">This supporting document requires an existing shipment, but this workspace has no shipment records yet.</small>
                        )
                      ) : null}
                      {canReject ? (
                        <details className="document-secondary-actions">
                          <summary>••• More actions</summary>
                          <form action={reviewDocumentAction} className="document-review-form">
                            <input type="hidden" name="documentId" value={document.id} />
                            <input type="hidden" name="decision" value="reject" />
                            <button className="button button-secondary review-action-button" type="submit">Reject document</button>
                          </form>
                        </details>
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
