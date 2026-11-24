"use client";

import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { reviewDocumentAction } from "@/app/actions";
import {
  LOGISTICS_DOCUMENT_TYPES,
  logisticsDocumentTypeLabel,
  type LogisticsDocumentType
} from "@/types/logistics";

type DocumentType = LogisticsDocumentType | "other" | "unknown";

type FieldEvidence = {
  source_line?: string;
  matched_label?: string;
  line_number?: number;
  method?: string;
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
  documents: DocumentRecord[];
};

type FieldKind = "text" | "number" | "list" | "transport";
type ReviewField = {
  key: string;
  label: string;
  kind?: FieldKind;
  helper?: string;
};

type ReviewGroup = {
  title: string;
  fields: ReviewField[];
};

type LocalDocumentState = {
  document_type: string;
  extracted_data: Record<string, unknown>;
  processing_status: string;
  missing_fields: string[];
};

type SaveResult = {
  success?: boolean;
  error?: string;
  processingStatus?: string;
  missingFields?: string[];
  warnings?: string[];
};

const DOCUMENT_TYPES: DocumentType[] = [
  ...LOGISTICS_DOCUMENT_TYPES,
  "other",
  "unknown"
];

const FIELD_GROUPS: Record<string, ReviewGroup[]> = {
  consignment_note: [
    {
      title: "Consignment identity",
      fields: [
        { key: "primary_reference_number", label: "Consignment / Lorry Receipt number" },
        { key: "transport_mode", label: "Transport mode", kind: "transport" },
        { key: "vehicle_plate_number", label: "Lorry / vehicle registration plate" },
        { key: "driver_name", label: "Driver name / reference" }
      ]
    },
    {
      title: "Parties and route",
      fields: [
        { key: "shipper_or_seller", label: "Consignor / shipper" },
        { key: "consignee_or_buyer", label: "Consignee / receiver" },
        { key: "origin", label: "Origin / pickup location" },
        { key: "destination", label: "Destination / delivery location" }
      ]
    },
    {
      title: "Cargo",
      fields: [
        { key: "package_count", label: "Packages / cartons", kind: "number" },
        { key: "gross_weight_kg", label: "Gross weight (kg)", kind: "number" },
        { key: "trade_terms", label: "Trade terms" }
      ]
    }
  ],
  delivery_order: [
    {
      title: "Delivery instruction",
      fields: [
        { key: "primary_reference_number", label: "Delivery Order number" },
        { key: "transport_mode", label: "Transport mode", kind: "transport" },
        { key: "vehicle_plate_number", label: "Lorry / vehicle registration plate" },
        { key: "driver_name", label: "Driver name / reference" }
      ]
    },
    {
      title: "Parties and movement",
      fields: [
        { key: "shipper_or_seller", label: "Issuer / shipper" },
        { key: "consignee_or_buyer", label: "Consignee / collection party" },
        { key: "origin", label: "Collection / release location" },
        { key: "destination", label: "Delivery location" }
      ]
    },
    {
      title: "Cargo",
      fields: [
        { key: "package_count", label: "Packages / units", kind: "number" },
        { key: "gross_weight_kg", label: "Gross weight (kg)", kind: "number" },
        { key: "container_numbers", label: "Container numbers", kind: "list" }
      ]
    }
  ],
  commercial_invoice: [
    {
      title: "Invoice identity",
      fields: [
        { key: "primary_reference_number", label: "Invoice number" },
        { key: "shipper_or_seller", label: "Seller / exporter" },
        { key: "consignee_or_buyer", label: "Buyer / importer" }
      ]
    },
    {
      title: "Commercial value",
      fields: [
        { key: "total_amount", label: "Invoice total", kind: "number" },
        { key: "currency", label: "Currency (ISO 4217)", helper: "Use a three-letter code, such as MYR, USD or SGD." },
        { key: "trade_terms", label: "Incoterms / trade terms" }
      ]
    },
    {
      title: "Customs preparation",
      fields: [
        { key: "goods_descriptions", label: "Goods descriptions", kind: "list" },
        { key: "hs_codes", label: "HS codes for operator review", kind: "list", helper: "Six-digit suggestions are review candidates, not approved tariff classifications." }
      ]
    },
    {
      title: "Shipment context",
      fields: [
        { key: "transport_mode", label: "Transport mode", kind: "transport" },
        { key: "origin", label: "Origin / place of dispatch" },
        { key: "destination", label: "Destination / place of delivery" }
      ]
    }
  ],
  packing_list: [
    {
      title: "Document and parties",
      fields: [
        { key: "primary_reference_number", label: "Packing list / shipment reference" },
        { key: "shipper_or_seller", label: "Shipper / exporter" },
        { key: "consignee_or_buyer", label: "Consignee / importer" }
      ]
    },
    {
      title: "Packages and weight",
      fields: [
        { key: "package_count", label: "Total packages", kind: "number" },
        { key: "gross_weight_kg", label: "Gross weight (kg)", kind: "number" },
        { key: "container_numbers", label: "Container numbers", kind: "list" }
      ]
    },
    {
      title: "Customs preparation",
      fields: [
        { key: "goods_descriptions", label: "Goods descriptions", kind: "list" },
        { key: "hs_codes", label: "HS codes for operator review", kind: "list", helper: "Six-digit suggestions are review candidates, not approved tariff classifications." }
      ]
    },
    {
      title: "Routing",
      fields: [
        { key: "origin", label: "Origin" },
        { key: "destination", label: "Destination" },
        { key: "transport_mode", label: "Transport mode", kind: "transport" }
      ]
    }
  ],
  bill_of_lading: [
    {
      title: "Ocean document identity",
      fields: [
        { key: "primary_reference_number", label: "B/L number" },
        { key: "bill_of_lading_number", label: "Master B/L number" },
        { key: "house_bill_of_lading_number", label: "House B/L number" },
        { key: "booking_reference", label: "Booking reference" }
      ]
    },
    {
      title: "Parties and vessel",
      fields: [
        { key: "shipper_or_seller", label: "Shipper / exporter" },
        { key: "consignee_or_buyer", label: "Consignee / importer" },
        { key: "vessel_or_flight", label: "Vessel / voyage" },
        { key: "transport_mode", label: "Transport mode", kind: "transport" }
      ]
    },
    {
      title: "Route and equipment",
      fields: [
        { key: "origin", label: "Port of loading / origin" },
        { key: "destination", label: "Port of discharge / destination" },
        { key: "container_numbers", label: "ISO 6346 container numbers", kind: "list", helper: "Separate identifiers with commas. Check-digit problems are warnings, not automatic corrections." },
        { key: "gross_weight_kg", label: "Gross weight (kg)", kind: "number" },
        { key: "package_count", label: "Packages", kind: "number" }
      ]
    }
  ],
  air_waybill: [
    {
      title: "Air waybill identity",
      fields: [
        { key: "primary_reference_number", label: "AWB number" },
        { key: "transport_mode", label: "Transport mode", kind: "transport" },
        { key: "vessel_or_flight", label: "Flight number" }
      ]
    },
    {
      title: "Parties and airports",
      fields: [
        { key: "shipper_or_seller", label: "Shipper / exporter" },
        { key: "consignee_or_buyer", label: "Consignee / importer" },
        { key: "origin", label: "Origin airport / city" },
        { key: "destination", label: "Destination airport / city" }
      ]
    },
    {
      title: "Cargo",
      fields: [
        { key: "package_count", label: "Packages", kind: "number" },
        { key: "gross_weight_kg", label: "Gross weight (kg)", kind: "number" }
      ]
    }
  ],
  customs_declaration: [
    {
      title: "Declaration identity",
      fields: [
        { key: "primary_reference_number", label: "Customs reference / K1 / K2" },
        { key: "transport_mode", label: "Transport mode", kind: "transport" }
      ]
    },
    {
      title: "Importer, exporter and route",
      fields: [
        { key: "shipper_or_seller", label: "Exporter / declarant" },
        { key: "consignee_or_buyer", label: "Importer / consignee" },
        { key: "origin", label: "Origin" },
        { key: "destination", label: "Destination" }
      ]
    },
    {
      title: "Declared goods",
      fields: [
        { key: "hs_codes", label: "HS codes", kind: "list" },
        { key: "total_amount", label: "Declared value", kind: "number" },
        { key: "currency", label: "Currency (ISO 4217)" },
        { key: "package_count", label: "Packages", kind: "number" },
        { key: "gross_weight_kg", label: "Gross weight (kg)", kind: "number" }
      ]
    }
  ],
  other: [
    {
      title: "Document details",
      fields: [
        { key: "primary_reference_number", label: "Document reference" },
        { key: "shipper_or_seller", label: "Shipper / issuer" },
        { key: "consignee_or_buyer", label: "Consignee / recipient" },
        { key: "origin", label: "Origin" },
        { key: "destination", label: "Destination" },
        { key: "transport_mode", label: "Transport mode", kind: "transport" }
      ]
    }
  ],
  unknown: [
    {
      title: "Document details",
      fields: [
        { key: "primary_reference_number", label: "Document reference" },
        { key: "shipper_or_seller", label: "Shipper / issuer" },
        { key: "consignee_or_buyer", label: "Consignee / recipient" },
        { key: "origin", label: "Origin" },
        { key: "destination", label: "Destination" }
      ]
    }
  ]
};

function initialValue(data: Record<string, unknown>, key: string): unknown {
  const aliases: Record<string, string[]> = {
    shipper_or_seller: ["shipper_or_seller", "shipper"],
    consignee_or_buyer: ["consignee_or_buyer", "consignee"],
    origin: ["origin", "origin_port"],
    destination: ["destination", "destination_port"],
    vessel_or_flight: ["vessel_or_flight", "vessel_or_flight_number"],
    total_amount: ["total_amount", "declared_value"],
    currency: ["currency", "declared_currency"],
    primary_reference_number: [
      "primary_reference_number",
      "bill_of_lading_number",
      "house_bill_of_lading_number",
      "booking_reference",
      "shipment_reference",
      "tracking_number"
    ],
    gross_weight_kg: ["gross_weight_kg"]
  };
  const value = aliases[key]
    ? aliases[key].map((alias) => data[alias]).find((candidate) => candidate !== undefined && candidate !== null)
    : data[key];

  if (key === "gross_weight_kg" && value === undefined) {
    if (data.weight_unit === "kg") return data.gross_weight ?? "";
    return "";
  }
  if (Array.isArray(value)) return value.join(", ");
  return value ?? "";
}

function fieldGroups(documentType: string): ReviewGroup[] {
  return FIELD_GROUPS[documentType] ?? FIELD_GROUPS.unknown;
}

function formatDate(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function textOf(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(String).join(", ");
  return String(value);
}

function normalizeFieldInput(field: ReviewField, raw: string): unknown {
  if (field.kind === "number") {
    if (!raw.trim()) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (field.kind === "list") {
    return raw.split(/[\n,;]+/).map((item) => item.trim()).filter(Boolean);
  }
  return raw.trim();
}

function documentTypeBadgeClass(type: string): string {
  if (type === "bill_of_lading") return "document-type-badge document-type-badge-sea";
  if (type === "consignment_note" || type === "delivery_order") return "document-type-badge document-type-badge-road";
  if (type === "air_waybill") return "document-type-badge document-type-badge-air";
  if (type === "commercial_invoice") return "document-type-badge document-type-badge-commercial";
  return "document-type-badge";
}

function providerLabel(provider: string): string {
  if (provider === "groq_api") return "Groq text";
  if (provider === "openrouter_api") return "OpenRouter text";
  if (provider === "cloudflare_workers_ai") return "Cloudflare Workers AI";
  if (provider === "groq_vision_api") return "Groq Vision OCR";
  if (provider === "openrouter_vision_api") return "OpenRouter Vision OCR";
  if (provider === "deterministic_image_review") return "Manual image review";
  return "Local deterministic extraction";
}

function evidenceFor(
  data: Record<string, unknown>,
  evidence: Record<string, FieldEvidence>,
  key: string
): { confidence: string; snippet: string | null } | null {
  const logistics = data.logistics_fields;
  if (logistics && typeof logistics === "object" && !Array.isArray(logistics)) {
    const record = (logistics as Record<string, unknown>)[key];
    if (record && typeof record === "object" && !Array.isArray(record)) {
      const item = record as { confidence?: unknown; source_snippet?: unknown };
      return {
        confidence: typeof item.confidence === "string" ? item.confidence : "unverified",
        snippet: typeof item.source_snippet === "string" ? item.source_snippet : null
      };
    }
    return null;
  }

  const source = evidence[key];
  if (!source) return null;
  return {
    confidence: "source matched",
    snippet: source.source_line ?? null
  };
}

type HsSuggestionView = {
  goods_description: string;
  hs_code: string;
  confidence_score: number | null;
  rationale: string;
};

function hsSuggestionsFrom(value: unknown): HsSuggestionView[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate) => {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return [];
    const item = candidate as Record<string, unknown>;
    if (typeof item.hs_code !== "string" || !/^[0-9]{6}$/.test(item.hs_code)) return [];
    return [{
      goods_description: typeof item.goods_description === "string" ? item.goods_description : "Goods description not recorded",
      hs_code: item.hs_code,
      confidence_score: typeof item.confidence_score === "number" && Number.isFinite(item.confidence_score)
        ? item.confidence_score : null,
      rationale: typeof item.rationale === "string" ? item.rationale : "Review the source product specification and destination tariff schedule."
    }];
  });
}

function customsWarningsFrom(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate) => {
    if (typeof candidate === "string" && candidate.trim()) return [candidate];
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
      const message = (candidate as Record<string, unknown>).message;
      return typeof message === "string" && message.trim() ? [message] : [];
    }
    return [];
  });
}

export function DocumentReviewStudio({ documents }: Props) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(documents[0]?.id ?? null);
  const [drafts, setDrafts] = useState<Record<string, Record<string, unknown>>>({});
  const [documentTypes, setDocumentTypes] = useState<Record<string, string>>({});
  const [localRecords, setLocalRecords] = useState<Record<string, LocalDocumentState>>({});
  const [dirtyById, setDirtyById] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [savingError, setSavingError] = useState<string | null>(null);
  const [saveWarnings, setSaveWarnings] = useState<string[]>([]);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const selectedSource = useMemo(
    () => documents.find((document) => document.id === selectedId) ?? documents[0] ?? null,
    [documents, selectedId]
  );

  const selected = selectedSource
    ? {
        ...selectedSource,
        ...(localRecords[selectedSource.id] ?? {})
      }
    : null;

  const draft = selected
    ? drafts[selected.id] ?? selected.extracted_data ?? {}
    : {};
  const documentType = selected
    ? (documentTypes[selected.id] ?? selected.document_type) as DocumentType
    : "unknown";
  const groups = fieldGroups(documentType);
  const canEdit = Boolean(selected
    && !selected.shipment_id
    && selected.extraction_review_status === "pending"
    && (selected.processing_status === "processed" || selected.processing_status === "needs_review"));
  const canApprove = Boolean(selected
    && !selected.shipment_id
    && selected.extraction_review_status === "pending"
    && selected.processing_status === "processed"
    && selected.missing_fields.length === 0);
  const canReject = Boolean(selected
    && !selected.shipment_id
    && selected.extraction_review_status === "pending");

  function selectDocument(id: string) {
    setSelectedId(id);
    setSavingError(null);
    setSaveWarnings([]);
  }

  function changeField(field: ReviewField, value: string) {
    if (!selected) return;
    const current = drafts[selected.id] ?? selected.extracted_data ?? {};
    setDrafts((previous) => ({
      ...previous,
      [selected.id]: {
        ...current,
        [field.key]: normalizeFieldInput(field, value)
      }
    }));
    setDirtyById((previous) => ({ ...previous, [selected.id]: true }));
    setSavingError(null);
  }

  function changeDocumentType(event: ChangeEvent<HTMLSelectElement>) {
    if (!selected) return;
    setDocumentTypes((previous) => ({ ...previous, [selected.id]: event.target.value }));
    setDirtyById((previous) => ({ ...previous, [selected.id]: true }));
    setSavingError(null);
  }

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !canEdit || saving) return;

    setSaving(true);
    setSavingError(null);
    setSaveWarnings([]);

    try {
      const data = drafts[selected.id] ?? selected.extracted_data ?? {};
      const response = await fetch("/api/documents/" + selected.id + "/extraction", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-kyrqen-request": "1"
        },
        body: JSON.stringify({
          document_type: documentType,
          extracted_data: data
        })
      });
      const payload = await response.json() as SaveResult;
      if (!response.ok) {
        throw new Error(payload.error ?? "The extraction draft could not be saved.");
      }

      const nextStatus = payload.processingStatus ?? (
        (payload.missingFields?.length ?? 0) === 0 ? "processed" : "needs_review"
      );
      const updatedData = {
        ...data,
        document_type: documentType,
        logistics_fields: {}
      };
      setLocalRecords((previous) => ({
        ...previous,
        [selected.id]: {
          document_type: documentType,
          extracted_data: updatedData,
          processing_status: nextStatus,
          missing_fields: payload.missingFields ?? []
        }
      }));
      setDrafts((previous) => ({ ...previous, [selected.id]: updatedData }));
      setDirtyById((previous) => ({ ...previous, [selected.id]: false }));
      setSaveWarnings(payload.warnings ?? []);
      router.refresh();
    } catch (error) {
      setSavingError(error instanceof Error ? error.message : "Unable to save this document.");
    } finally {
      setSaving(false);
    }
  }

  if (!selected) {
    return (
      <section className="panel document-review-studio">
        <div className="document-review-studio-heading">
          <div>
            <h2>Document review studio</h2>
            <p>Review source records and extracted logistics data in one workspace.</p>
          </div>
        </div>
        <div className="document-review-studio-empty">No documents are available in this workspace yet.</div>
      </section>
    );
  }

  return (
    <section className="panel document-review-studio">
      <div className="document-review-studio-heading">
        <div>
          <span className="eyebrow">DOCUMENT OPERATIONS / REVIEW</span>
          <h2>Document register &amp; review studio</h2>
          <p>Select a record to inspect its evidence, adjust detected fields, and save a reviewable draft.</p>
        </div>
        <span className="document-review-studio-count">{documents.length} RECORD{documents.length === 1 ? "" : "S"}</span>
      </div>

      <div className="document-review-studio-layout">
        <aside className="document-review-register" aria-label="Document register">
          <div className="document-review-register-header">
            <strong>Document register</strong>
            <span>Most recent first</span>
          </div>
          <div className="document-review-register-list">
            {documents.map((document) => {
              const active = document.id === selected.id;
              const type = localRecords[document.id]?.document_type
                ?? documentTypes[document.id]
                ?? document.document_type;
              const hsCount = hsSuggestionsFrom(document.extracted_data?.hs_code_suggestions).length;
              const customsWarningCount = customsWarningsFrom(document.extracted_data?.customs_review_warnings).length;
              return (
                <button
                  className={"document-review-register-item" + (active ? " is-active" : "")}
                  key={document.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectDocument(document.id)}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={documentTypeBadgeClass(type)}>
                      {logisticsDocumentTypeLabel(type)}
                    </span>
                    {hsCount > 0 ? <span className="status-tag status-tag-needs_review">HS REVIEW · {hsCount}</span> : null}
                    {customsWarningCount > 0 ? <span className="status-tag status-tag-failed">CUSTOMS CHECK · {customsWarningCount}</span> : null}
                  </div>
                  <strong>{document.file_name}</strong>
                  <span>{formatDate(document.created_at)} · {formatSize(document.file_size)}</span>
                  <span className="document-review-register-status">
                    <i className={"status-dot-small status-dot-" + document.processing_status} />
                    {document.processing_status.replaceAll("_", " ")} · {document.extraction_review_status.replaceAll("_", " ")}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="document-review-register-footer">
            Original source files remain private. Opening the download link creates a short-lived signed URL.
          </div>
        </aside>

        <div className="document-review-editor">
          <div className="document-review-editor-top">
            <div className="document-review-editor-file">
              <span className={documentTypeBadgeClass(documentType)}>
                {logisticsDocumentTypeLabel(documentType)}
              </span>
              <h3>{selected.file_name}</h3>
              <p>{providerLabel(selected.extraction_provider)} · Uploaded {formatDate(selected.created_at)}</p>
            </div>
            <a className="document-review-source-link" href={"/api/documents/" + selected.id + "/download"}>
              Open original ↗
            </a>
          </div>

          <div className="document-review-state-row">
            <span className={"status-tag status-tag-" + selected.processing_status}>
              {selected.processing_status.replaceAll("_", " ")}
            </span>
            <span className={"status-tag " + (selected.extraction_review_status === "approved"
              ? "status-tag-processed"
              : selected.extraction_review_status === "rejected"
                ? "status-tag-failed"
                : "status-tag-needs_review")}>
              {selected.extraction_review_status.replaceAll("_", " ")}
            </span>
            {selected.shipment_id ? <span className="document-review-linked">Linked to shipment</span> : null}
          </div>

          <form className="document-review-editor-form" onSubmit={saveDraft}>
            <div className="document-review-field-wide">
              <label htmlFor="review-document-type">Detected document type</label>
              <select
                id="review-document-type"
                value={documentType}
                disabled={!canEdit || saving}
                onChange={changeDocumentType}
              >
                {DOCUMENT_TYPES.map((type) => (
                  <option key={type} value={type}>{logisticsDocumentTypeLabel(type)}</option>
                ))}
              </select>
              <small>Operators can correct an incorrect automatic classification before approval.</small>
            </div>

            {groups.map((group) => (
              <section className="document-review-field-group" key={group.title}>
                <div className="document-review-group-title">{group.title}</div>
                <div className="document-review-field-grid">
                  {group.fields.map((field) => {
                    const value = initialValue(draft, field.key);
                    const evidence = evidenceFor(draft, selected.field_evidence, field.key);
                    const fieldId = "review-" + selected.id + "-" + field.key;
                    const shown = textOf(value);
                    return (
                      <div className="document-review-input-field" key={field.key}>
                        <label htmlFor={fieldId}>{field.label}</label>
                        {field.kind === "transport" ? (
                          <select
                            id={fieldId}
                            value={shown || "unknown"}
                            disabled={!canEdit || saving}
                            onChange={(event) => changeField(field, event.target.value)}
                          >
                            <option value="unknown">Unknown / not stated</option>
                            <option value="sea">Sea</option>
                            <option value="road">Road</option>
                            <option value="air">Air</option>
                            <option value="multimodal">Multimodal</option>
                          </select>
                        ) : (
                          <input
                            id={fieldId}
                            type={field.kind === "number" ? "number" : "text"}
                            step={field.key === "package_count" ? "1" : "any"}
                            min={field.kind === "number" ? "0" : undefined}
                            value={shown}
                            disabled={!canEdit || saving}
                            placeholder="Not found — enter only after checking the source"
                            onChange={(event) => changeField(field, event.target.value)}
                          />
                        )}
                        {field.helper ? <small>{field.helper}</small> : null}
                        {evidence ? (
                          <small className={evidence.confidence === "high" ? "document-review-evidence-strong" : "document-review-unverified"}>
                            {evidence.confidence.replaceAll("_", " ")}
                            {evidence.snippet ? " · " + evidence.snippet : ""}
                          </small>
                        ) : shown ? (
                          <small className="document-review-unverified">No field-level source evidence. Verify against the original document.</small>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            {hsSuggestionsFrom(draft.hs_code_suggestions).length > 0 ? (
              <section className="document-review-field-group">
                <div className="document-review-group-title">HS code suggestions for operator review</div>
                <div className="hs-review-list">
                  {hsSuggestionsFrom(draft.hs_code_suggestions).map((suggestion, index) => (
                    <article className="hs-review-item" key={suggestion.hs_code + suggestion.goods_description + index}>
                      <div className="hs-review-item-heading">
                        <strong>{suggestion.hs_code}</strong>
                        {suggestion.confidence_score !== null ? <span>Rule match score: {suggestion.confidence_score}/100</span> : null}
                      </div>
                      <p>{suggestion.goods_description}</p>
                      <small>{suggestion.rationale}</small>
                    </article>
                  ))}
                </div>
                <p className="document-review-unverified">These are rule-based candidates, not official tariff rulings. Confirm product details and the destination country&apos;s current tariff schedule before filing.</p>
              </section>
            ) : null}
            {customsWarningsFrom(draft.customs_review_warnings).length > 0 ? (
              <div className="document-review-feedback is-warning">
                <strong>Customs preparation warnings</strong>
                {customsWarningsFrom(draft.customs_review_warnings).map((warning, index) => <span key={index}>{warning}</span>)}
              </div>
            ) : null}

            {selected.missing_fields.length > 0 ? (
              <div className="document-review-feedback is-warning">
                <strong>Required information still missing</strong>
                <span>{selected.missing_fields.map((item) => item.replaceAll("_", " ")).join(" · ")}</span>
              </div>
            ) : null}
            {saveWarnings.length > 0 ? (
              <div className="document-review-feedback is-advisory">
                <strong>Review warnings</strong>
                {saveWarnings.map((warning, index) => <span key={index}>{warning}</span>)}
              </div>
            ) : null}
            {savingError ? (
              <div className="document-review-feedback is-error" role="alert">{savingError}</div>
            ) : null}

            <div className="document-review-save-row">
              <span>
                {dirtyById[selected.id]
                  ? "Unsaved changes"
                  : canEdit
                    ? "Draft saved in the workspace"
                    : "This record is read-only"}
              </span>
              <button className="button button-primary" type="submit" disabled={!canEdit || !dirtyById[selected.id] || saving}>
                {saving ? "Saving draft…" : "Save review draft"}
              </button>
            </div>
          </form>

          <div className="document-review-fingerprint">
            <span>SHA-256 source fingerprint</span>
            <code>{selected.sha256}</code>
          </div>

          <div className="document-review-actions">
            <div>
              <strong>Human approval gate</strong>
              <p>Saving edits never creates a shipment. An authorized operator must approve the validated draft separately.</p>
            </div>
            <div className="document-review-action-buttons">
              {canApprove ? (
                <form
                  action={reviewDocumentAction}
                  onSubmit={() => setReviewingId(selected.id)}
                >
                  <input type="hidden" name="documentId" value={selected.id} />
                  <input type="hidden" name="decision" value="approve" />
                  <button className="button button-primary" type="submit" disabled={reviewingId === selected.id || dirtyById[selected.id] || saving}>
                    {reviewingId === selected.id ? "Approving…" : "Approve & create shipment"}
                  </button>
                </form>
              ) : selected.extraction_review_status === "pending" && !selected.shipment_id ? (
                <span className="document-review-action-note">Resolve validation requirements and save the draft before approval.</span>
              ) : null}
              {canReject ? (
                <form
                  action={reviewDocumentAction}
                  onSubmit={() => setReviewingId(selected.id)}
                >
                  <input type="hidden" name="documentId" value={selected.id} />
                  <input type="hidden" name="decision" value="reject" />
                  <button className="button button-secondary" type="submit" disabled={reviewingId === selected.id || dirtyById[selected.id] || saving}>
                    {reviewingId === selected.id ? "Saving decision…" : "Reject document"}
                  </button>
                </form>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
