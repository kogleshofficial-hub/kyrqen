"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  recordScannedPageReviewAction,
  reviewDocumentAction,
  saveDraftDocumentAction
} from "@/app/actions";
import { validateIso6346Container } from "@/src/lib/freight-validation";
import { runShipmentDiscrepancyAudit } from "@/lib/compliance/discrepancyEngine";
import { validateIataAirWaybillNumber } from "@/lib/compliance/tradeValidator";
import SourcePdfViewer from "@/components/SourcePdfViewer";
import ShipmentComparisonMatrix from "@/components/ShipmentComparisonMatrix";
import { runCustomsPreflight } from "@/lib/intelligence/customs-preflight";
import { buildTradeValidationInput } from "@/lib/compliance/tradeValidationAdapter";
import { validateTradeRecord } from "@/lib/compliance/tradeValidator";

export type DraftEvidence = {
  source_line?: string;
  raw_snippet?: string | null;
  matched_label?: string;
  line_number?: number;
  page_number?: number | null;
  bounding_box?: { x: number; y: number; width: number; height: number } | null;
  confidence_score?: number | null;
  source_document_id?: string;
  original_ai_value?: unknown;
  human_corrected_value?: unknown;
};

export type DraftPacketDocument = {
  id: string;
  fileName: string;
  contentType: string;
  fileSize: number;
  sha256: string;
  documentType: string;
  processingStatus: string;
  reviewStatus: string;
  scanReviewedAt: string | null;
  scanReviewedBy: string | null;
  scanReviewNote: string | null;
  createdAt: string;
  extractedData: Record<string, unknown>;
  fieldEvidence: Record<string, DraftEvidence>;
  missingFields: string[];
  totalPages: number | null;
};

type Props = {
  draftId: string;
  documents: DraftPacketDocument[];
  initialDocumentId: string;
  role: string;
  canReview: boolean;
  canOverride: boolean;
  associationAmbiguous: boolean;
  reconciliationUnavailable: boolean;
  reviewMessage: string | null;
  errorMessage: string | null;
};

type FieldDefinition = {
  key: string;
  label: string;
  kind?: "text" | "number" | "list" | "long";
};

type WorkbenchDiscrepancySignal = {
  code: string;
  severity: "critical" | "warning";
  field: string;
  title: string;
  message: string;
  observed: Record<string, unknown>;
  sourceDocumentIds: string[];
};

const FIELD_GROUPS: Array<{ title: string; keys: FieldDefinition[] }> = [
  {
    title: "Routing & transport",
    keys: [
      { key: "origin_port", label: "Port of loading" },
      { key: "origin_unlocode", label: "POL UN/LOCODE" },
      { key: "destination_port", label: "Port of discharge" },
      { key: "destination_unlocode", label: "POD UN/LOCODE" },
      { key: "vessel_or_flight_number", label: "Vessel / flight" },
      { key: "voyage_number", label: "Voyage number" },
      { key: "estimated_departure_date", label: "ETD" },
      { key: "estimated_arrival_date", label: "ETA" }
    ]
  },
  {
    title: "Parties & entities",
    keys: [
      { key: "shipper", label: "Shipper name", kind: "long" },
      { key: "shipper_address", label: "Shipper address", kind: "long" },
      { key: "consignee", label: "Consignee name", kind: "long" },
      { key: "consignee_address", label: "Consignee address", kind: "long" },
      { key: "notify_party", label: "Notify party", kind: "long" }
    ]
  },
  {
    title: "Containers & equipment",
    keys: [
      { key: "container_numbers", label: "Container identifiers", kind: "list" },
      { key: "container_type", label: "Equipment size / type" },
      { key: "seal_numbers", label: "Seal numbers", kind: "list" },
      { key: "gross_weight", label: "Gross weight (KG)", kind: "number" }
    ]
  },
  {
    title: "Cargo & commercial",
    keys: [
      { key: "gross_weight", label: "Gross weight", kind: "number" },
      { key: "weight_unit", label: "Gross weight unit" },
      { key: "net_weight", label: "Net weight", kind: "number" },
      { key: "net_weight_unit", label: "Net weight unit" },
      { key: "package_count", label: "Package count", kind: "number" },
      { key: "package_unit", label: "Package unit" },
      { key: "measurement_cbm", label: "Volume (CBM)", kind: "number" },
      { key: "incoterms", label: "Incoterm 2020" },
      { key: "freight_payment_terms", label: "Freight payment terms" },
      { key: "declared_value", label: "Declared value", kind: "number" },
      { key: "declared_currency", label: "Currency" },
      { key: "hs_codes", label: "HS codes", kind: "list" },
      { key: "cargo_description", label: "Cargo description", kind: "long" }
    ]
  },
  {
    title: "Document references",
    keys: [
      { key: "bill_of_lading_number", label: "Master B/L" },
      { key: "house_bill_of_lading_number", label: "House B/L" },
      { key: "invoice_number", label: "Invoice number" },
      { key: "booking_reference", label: "Booking reference" },
      { key: "tracking_number", label: "Carrier tracking / waybill" }
    ]
  }
];

const DOCUMENT_SHORT: Record<string, string> = {
  bill_of_lading: "BL",
  commercial_invoice: "CI",
  certificate_of_origin: "CO",
  packing_list: "PL",
  consignment_note: "CN",
  air_waybill: "AWB",
  delivery_order: "DO",
  customs_declaration: "CD",
  other: "OTHER",
  unknown: "DOC"
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function sourceTag(document: DraftPacketDocument, evidence?: DraftEvidence): string {
  const code = DOCUMENT_SHORT[document.documentType] ?? "DOC";
  return typeof evidence?.page_number === "number" ? code + " · p." + evidence.page_number : code + " · page unresolved";
}

function confidenceLevel(value: unknown): "high" | "medium" | "low" | "unscored" {
  if (typeof value !== "number" || !Number.isFinite(value)) return "unscored";
  if (value >= 0.95) return "high";
  if (value >= 0.75) return "medium";
  return "low";
}

function parsedValue(raw: string, original: unknown, kind?: FieldDefinition["kind"]): unknown {
  if (kind === "list" || Array.isArray(original)) {
    return raw.split(",").map((part) => part.trim()).filter(Boolean);
  }
  if (kind === "number" || typeof original === "number") {
    if (!raw.trim()) return null;
    const number = Number(raw.replace(/,/g, ""));
    return Number.isFinite(number) ? number : raw;
  }
  if (typeof original === "boolean") return raw.trim().toLowerCase() === "true";
  if (original && typeof original === "object") {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === ""
    || (Array.isArray(value) && value.length === 0);
}

function partySimilarity(left: unknown, right: unknown): number | null {
  if (typeof left !== "string" || typeof right !== "string" || !left.trim() || !right.trim()) return null;
  const a = left.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const b = right.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (a === b) return 100;
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const previous = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = previous;
    }
  }
  const edit = 1 - row[b.length] / Math.max(a.length, b.length, 1);
  const tokensA = new Set(a.split(" ").filter(Boolean));
  const tokensB = new Set(b.split(" ").filter(Boolean));
  const shared = [...tokensA].filter((token) => tokensB.has(token)).length;
  const token = tokensA.size + tokensB.size
    ? (2 * shared) / (tokensA.size + tokensB.size)
    : 0;
  return Math.round(Math.max(edit, token) * 100);
}

function collectMissingFields(document: DraftPacketDocument, values: Record<string, unknown>): string[] {
  return document.missingFields.filter((field) => {
    const key = field.startsWith("document_specific_fields.")
      ? field.slice("document_specific_fields.".length)
      : field;
    const value = field.startsWith("document_specific_fields.")
      ? asRecord(values.document_specific_fields)[key]
      : values[key];
    return isEmpty(value);
  });
}

function currentMissingFieldsFor(document: DraftPacketDocument, values: Record<string, unknown>): string[] {
  return [...new Set([
    ...collectMissingFields(document, values).filter((field) => {
      if (field === "container_numbers_invalid_check_digit") return false;
      if (field === "net_weight_exceeds_gross_weight") return false;
      if (field === "master_air_waybill_invalid_check_digit") {
        const masterAwb = asRecord(values.document_specific_fields).master_air_waybill_number;
        return typeof masterAwb !== "string" || !validateIataAirWaybillNumber(masterAwb).valid;
      }
      if (field === "shipment_reference_or_tracking_number") {
        return !String(values.shipment_reference ?? values.tracking_number ?? "").trim();
      }
      if (field === "package_count_or_gross_weight") {
        return isEmpty(values.package_count) && isEmpty(values.gross_weight);
      }
      return true;
    }),
    ...requiredFieldErrors(document, values)
  ])];
}

function requiredFieldErrors(document: DraftPacketDocument, values: Record<string, unknown>): string[] {
  const type = document.documentType;
  const missing: string[] = [];
  const add = (key: string) => { if (isEmpty(values[key])) missing.push(key); };
  const hasReference = [
    values.primary_reference_number,
    values.bill_of_lading_number,
    values.house_bill_of_lading_number,
    values.booking_reference,
    values.shipment_reference,
    values.tracking_number
  ].some((value) => !isEmpty(value));

  if (["bill_of_lading", "air_waybill", "consignment_note", "delivery_order", "customs_declaration"].includes(type)
    && !hasReference) missing.push("shipment_reference");
  if (!["bill_of_lading", "air_waybill", "consignment_note", "delivery_order", "customs_declaration", "commercial_invoice", "packing_list"].includes(type)
    && !hasReference) missing.push("shipment_reference");
  if (["bill_of_lading", "air_waybill", "commercial_invoice", "customs_declaration"].includes(type)) {
    add("shipper");
    add("consignee");
  }
  if (["bill_of_lading", "air_waybill"].includes(type)) {
    add("origin_port");
    add("destination_port");
  }
  if (type === "consignment_note" || type === "delivery_order") {
    add("origin_port");
    add("destination_port");
    if (isEmpty(values.package_count) && isEmpty(values.gross_weight)) {
      missing.push("package_count_or_gross_weight");
    }
  }
  if (type === "commercial_invoice") {
    const declaredValue = typeof values.declared_value === "number"
      ? values.declared_value
      : Number(String(values.declared_value ?? ""));
    if (isEmpty(values.declared_value) || !Number.isFinite(declaredValue) || declaredValue < 0) missing.push("declared_value");
    const currency = typeof values.declared_currency === "string" ? values.declared_currency.trim() : "";
    if (!/^[A-Z]{3}$/.test(currency)) missing.push("declared_currency");
  }
  if (type === "packing_list") {
    const packages = typeof values.package_count === "number" ? values.package_count : Number(String(values.package_count ?? ""));
    const grossWeight = typeof values.gross_weight === "number" ? values.gross_weight : Number(String(values.gross_weight ?? ""));
    if (isEmpty(values.package_count) || !Number.isInteger(packages) || packages < 0) missing.push("package_count");
    if (isEmpty(values.gross_weight) || !Number.isFinite(grossWeight) || grossWeight <= 0) missing.push("gross_weight");
    if (!["kg", "lb", "mt", "ton"].includes(String(values.weight_unit ?? ""))) {
      missing.push("weight_unit");
    }
  }
  if (type === "customs_declaration") {
    if (!Array.isArray(values.hs_codes) || values.hs_codes.length === 0) missing.push("hs_codes");
  }

  return [...new Set(missing)];
}


type CorrectionLanguage = "en" | "ms" | "zh" | "es";

const correctionEmailCopy: Record<CorrectionLanguage, {
  subject: string; greeting: string; intro: string; detailNote: string; findings: string;
  missing: string; containers: string; noFindings: string; close: string;
  thanks: string; signature: string; disclaimer: string; copied: string;
}> = {
  en: {
    subject: "Shipment document review", greeting: "Hello,",
    intro: "Please review the source-document details below and confirm the correct values before any amendment is made.",
    detailNote: "Technical finding details are shown in their original wording so the source comparison is not altered.",
    findings: "Cross-document details requiring review:", missing: "Fields not found in the current extraction:",
    containers: "Container identifiers requiring a check:",
    noFindings: "No cross-document differences or listed validation issues are present in this review draft.",
    close: "Please confirm the authoritative values and provide revised source documents where needed. No shipment record has been approved or changed by this message.",
    thanks: "Thank you,", signature: "Freight Operations",
    disclaimer: "Unsent draft. Check the original PDFs, recipient and values before sending.",
    copied: "Correction request copied. It has not been sent."
  },
  ms: {
    subject: "Semakan dokumen penghantaran", greeting: "Salam,",
    intro: "Sila semak butiran dokumen sumber di bawah dan sahkan nilai yang betul sebelum sebarang pindaan dibuat.",
    detailNote: "Butiran pengesahan teknikal dipaparkan dalam bahasa asal supaya perbandingan sumber tidak diubah.",
    findings: "Butiran antara dokumen yang perlu disemak:", missing: "Medan yang tidak ditemui dalam ekstrak semasa:",
    containers: "Nombor kontena yang memerlukan semakan:",
    noFindings: "Tiada perbezaan antara dokumen atau isu pengesahan yang disenaraikan dalam draf semakan ini.",
    close: "Sila sahkan nilai yang menjadi rujukan dan berikan dokumen sumber yang dikemas kini jika perlu. Mesej ini tidak meluluskan atau mengubah rekod penghantaran.",
    thanks: "Terima kasih,", signature: "Operasi Pengangkutan",
    disclaimer: "Draf belum dihantar. Semak PDF asal, penerima dan nilai sebelum menghantarnya.",
    copied: "Permintaan pembetulan disalin. Mesej belum dihantar."
  },
  zh: {
    subject: "货运文件核对", greeting: "您好，",
    intro: "请核对以下原始文件资料，并在进行任何更改前确认正确数值。",
    detailNote: "技术核对详情保留原始表述，以免改变来源对比内容。",
    findings: "需要核对的跨文件资料：", missing: "当前提取结果中未找到的字段：",
    containers: "需要复核的集装箱编号：",
    noFindings: "本次审核草稿中没有列出跨文件差异或验证问题。",
    close: "请确认最终依据的数值，并在需要时提供修订后的原始文件。本邮件不会批准或更改任何货运记录。",
    thanks: "谢谢，", signature: "货运运营团队",
    disclaimer: "未发送草稿。发送前请核对原始 PDF、收件人和数值。",
    copied: "更正请求已复制。邮件尚未发送。"
  },
  es: {
    subject: "Revisión de documentos del envío", greeting: "Hola,",
    intro: "Revise los datos de los documentos originales que aparecen a continuación y confirme los valores correctos antes de realizar cualquier modificación.",
    detailNote: "Los detalles técnicos se conservan en su redacción original para no alterar la comparación de fuentes.",
    findings: "Datos entre documentos que requieren revisión:", missing: "Campos no encontrados en la extracción actual:",
    containers: "Identificadores de contenedor que requieren comprobación:",
    noFindings: "Este borrador no contiene diferencias entre documentos ni incidencias de validación enumeradas.",
    close: "Confirme los valores válidos y facilite documentos originales revisados cuando corresponda. Este mensaje no aprueba ni modifica ningún registro del envío.",
    thanks: "Gracias,", signature: "Operaciones de carga",
    disclaimer: "Borrador sin enviar. Compruebe los PDF originales, el destinatario y los valores antes de enviarlo.",
    copied: "Solicitud de corrección copiada. No se ha enviado."
  }
};

function createCorrectionEmailDraft(input: {
  language: CorrectionLanguage;
  reference: string;
  findings: WorkbenchDiscrepancySignal[];
  missingFields: string[];
  invalidContainers: Array<{ value: string; validation: { error?: string | null } }>;
}) {
  const copy = correctionEmailCopy[input.language];
  const labelFor = (field: string) =>
    FIELD_GROUPS.flatMap((group) => group.keys).find((item) => item.key === field)?.label
    ?? field.replaceAll("_", " ");
  const lines = [
    copy.greeting,
    "",
    copy.intro,
    copy.detailNote,
    "",
    ...(input.findings.length ? [
      copy.findings,
      ...input.findings.map((item, index) => (index + 1) + ". " + labelFor(item.field) + ": " + item.message),
      ""
    ] : []),
    ...(input.missingFields.length ? [
      copy.missing,
      ...input.missingFields.map((field) => "- " + labelFor(field)),
      ""
    ] : []),
    ...(input.invalidContainers.length ? [
      copy.containers,
      ...input.invalidContainers.map((item) => "- " + item.value + ": " + (item.validation.error ?? "Check digit validation failed")),
      ""
    ] : []),
    ...(!input.findings.length && !input.missingFields.length && !input.invalidContainers.length ? [copy.noFindings, ""] : []),
    copy.close,
    "",
    copy.thanks,
    copy.signature,
    "",
    copy.disclaimer
  ];
  return {
    subject: copy.subject + " | " + (input.reference.trim() || "Reference to be confirmed"),
    body: lines.join("\n"),
    copyStatus: copy.copied
  };
}

export default function DraftReviewWorkbench(props: Props) {
  const [activeDocumentId, setActiveDocumentId] = useState(props.initialDocumentId);
  const [valuesByDocument, setValuesByDocument] = useState<Record<string, Record<string, unknown>>>(() =>
    Object.fromEntries(props.documents.map((document) => [document.id, document.extractedData]))
  );
  const [activeField, setActiveField] = useState<string | null>(null);
  const [manualPage, setManualPage] = useState<number | null>(null);
  const [scanReviewNotes, setScanReviewNotes] = useState<Record<string, string>>({});
  const [scanPagesOpened, setScanPagesOpened] = useState<Record<string, number[]>>({});
  const [zoom, setZoom] = useState(100);
  const [highlightEvidence, setHighlightEvidence] = useState(true);
  const [mobilePane, setMobilePane] = useState<"source" | "fields">("fields");
  const [overrideReason, setOverrideReason] = useState("");
  const [rejectionOpen, setRejectionOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [correctionEmailOpen, setCorrectionEmailOpen] = useState(false);
  const [correctionEmailLanguage, setCorrectionEmailLanguage] = useState<CorrectionLanguage>("en");
  const [correctionEmailCopyStatus, setCorrectionEmailCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [preflightStatus, setPreflightStatus] = useState("");
  const [preflightStateByDocument, setPreflightStateByDocument] = useState<Record<string, {
    is_current: boolean;
    run_id: string | null;
    status: string | null;
    findings: Array<Record<string, unknown>>;
    created_at: string | null;
  }>>({});
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const commandInputRef = useRef<HTMLInputElement>(null);
  const approvalForm = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (commandOpen) commandInputRef.current?.focus();
  }, [commandOpen]);

  const activeIndex = Math.max(0, props.documents.findIndex((document) => document.id === activeDocumentId));
  const activeDocument = props.documents[activeIndex] ?? props.documents[0];
  const activeValues = valuesByDocument[activeDocument.id] ?? activeDocument.extractedData;
  const activeEvidence = activeDocument.fieldEvidence;
  const activeSpecificFields = asRecord(activeValues.document_specific_fields);
  const activeDraftDirty = JSON.stringify(activeValues) !== JSON.stringify(activeDocument.extractedData);
  const activePreflightState = preflightStateByDocument[activeDocument.id];
  const customsPreflight = runCustomsPreflight({
    cargoDescription: activeValues.cargo_description,
    countryOfOrigin: activeValues.origin_country ?? activeSpecificFields.origin_country,
    incoterms: activeValues.incoterms ?? activeValues.trade_terms,
    freightPaymentTerms: activeValues.freight_payment_terms,
    hsCodes: activeValues.hs_codes,
    lineItems: activeValues.line_items,
    declaredValue: activeValues.declared_value,
    declaredCurrency: activeValues.declared_currency
  });
  const tradeValidation = validateTradeRecord(buildTradeValidationInput(
    props.documents.map((document) => ({
      fileName: document.fileName,
      extractedData: valuesByDocument[document.id] ?? document.extractedData
    }))
  ));
  const tradeBlockingFindings = tradeValidation.findings.filter((finding) =>
    finding.severity === "CRITICAL"
    || finding.code === "UNLOCODE_MEMBERSHIP_NOT_VERIFIED"
  );
  const tradeWarningFindings = tradeValidation.findings.filter((finding) => finding.severity === "WARNING");
  const currentMissingFields = currentMissingFieldsFor(activeDocument, activeValues);
  const serializedPacketDrafts = JSON.stringify(props.documents
    .filter((document) =>
      document.reviewStatus === "pending"
      && ["processed", "needs_review"].includes(document.processingStatus)
    )
    .map((document) => {
      const values = valuesByDocument[document.id] ?? document.extractedData;
      return {
        documentId: document.id,
        draftValues: values,
        missingFields: currentMissingFieldsFor(document, values)
      };
    }));
  const blPacketDocument = props.documents.find((document) => document.documentType === "bill_of_lading");
  const invoicePacketDocument = props.documents.find((document) => document.documentType === "commercial_invoice");
  const discrepancySignals: WorkbenchDiscrepancySignal[] = runShipmentDiscrepancyAudit(
    props.documents.map((document) => ({
      id: document.id,
      document_type: document.documentType,
      extracted_data: valuesByDocument[document.id] ?? document.extractedData
    }))
  ).map((finding) => ({
    code: finding.rule_code,
    severity: finding.severity === "critical_review" ? "critical" : "warning",
    field: finding.field_key,
    title: finding.title,
    message: finding.description,
    observed: finding.observed_values,
    sourceDocumentIds: finding.source_document_ids
  }));
  const containerNumbers = Array.isArray(activeValues.container_numbers)
    ? activeValues.container_numbers.filter((value): value is string => typeof value === "string")
    : [];
  const containerChecks = containerNumbers.map((value) => ({
    value,
    validation: validateIso6346Container(value)
  }));
  const invalidContainers = containerChecks.filter((item) => !item.validation.valid);
  const correctionEmail = createCorrectionEmailDraft({
    language: correctionEmailLanguage,
    reference: String(activeValues.bill_of_lading_number ?? activeValues.booking_reference ?? activeValues.shipment_reference ?? activeValues.primary_reference_number ?? activeDocument.fileName),
    findings: discrepancySignals,
    missingFields: currentMissingFields,
    invalidContainers
  });

  const scanReviewDocuments = props.documents.map((document) => {
    const rawPages = document.extractedData.scanned_page_numbers;
    const pages = Array.isArray(rawPages)
      ? rawPages.filter((value): value is number =>
        typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 40
      )
      : [];
    return { document, pages };
  }).filter((entry) => entry.pages.length > 0);
  const unreviewedScanDocuments = scanReviewDocuments.filter((entry) => !entry.document.scanReviewedAt);
  const siblingInvalidContainers = props.documents.flatMap((document) => {
    if (document.id === activeDocument.id) return [];
    const siblingValues = valuesByDocument[document.id] ?? document.extractedData;
    const identifiers = Array.isArray(siblingValues.container_numbers)
      ? siblingValues.container_numbers.filter((value): value is string => typeof value === "string")
      : [];
    return identifiers
      .map((value) => ({ document, value, validation: validateIso6346Container(value) }))
      .filter((item) => !item.validation.valid);
  });
  const criticalSignals = discrepancySignals.filter((signal) => signal.severity === "critical");
  const warningSignals = discrepancySignals.filter((signal) => signal.severity === "warning");
  const overrideReady = invalidContainers.length > 0
    && props.canOverride
    && overrideReason.trim().length >= 10;
  const hardBlockers = [
    ...currentMissingFields.map((field) => "Missing required field: " + field.replaceAll("_", " ")),
    ...criticalSignals.map((signal) => signal.title + ": " + signal.message),
    ...tradeBlockingFindings.map((finding) => "Trade validation · " + finding.field + ": " + finding.message),
    ...(props.associationAmbiguous ? ["Shipment association is ambiguous."] : []),
    ...(props.reconciliationUnavailable ? ["Cross-document review data could not be loaded."] : []),
    ...(!props.canReview ? ["Your workspace role is read-only."] : []),
    ...unreviewedScanDocuments.map((entry) =>
      entry.document.fileName + ": scan or low-text pages " + entry.pages.join(", ") + " must be opened, inspected and attested."
    ),
    ...(activeDocument.processingStatus !== "processed" ? ["Document extraction is not in processed state."] : []),
    ...(activeDocument.reviewStatus !== "pending" ? ["Document is not pending review."] : []),
    ...siblingInvalidContainers.map((item) =>
      item.value + " in " + item.document.fileName + " has an invalid ISO 6346 check digit. Switch to that source document to resolve it."
    ),
    ...(invalidContainers.length && !overrideReady
      ? invalidContainers.map((item) => item.value + ": " + (item.validation.error ?? "Invalid ISO 6346 check digit."))
      : [])
  ];
  const canApprove = props.canReview
    && activeDocument.processingStatus === "processed"
    && activeDocument.reviewStatus === "pending"
    && currentMissingFields.length === 0
    && criticalSignals.length === 0
    && warningSignals.length === 0
    && tradeValidation.valid
    && tradeWarningFindings.length === 0
    && unreviewedScanDocuments.length === 0
    && siblingInvalidContainers.length === 0
    && !props.associationAmbiguous
    && !props.reconciliationUnavailable
    && (invalidContainers.length === 0 || overrideReady)
    && !activeDraftDirty
    && activePreflightState?.is_current === true;
  const status = activeDocument.reviewStatus === "approved"
    ? "APPROVED"
    : hardBlockers.length > 0
      ? "BLOCKED"
      : activeDraftDirty || activePreflightState?.is_current !== true
        ? "PREFLIGHT REQUIRED"
        : warningSignals.length > 0 || tradeWarningFindings.length > 0
          ? "NEEDS REVIEW"
          : "READY TO APPROVE";
  useEffect(() => {
    let cancelled = false;
    const documentId = activeDocument.id;
    void fetch("/api/intelligence/customs-preflight?documentId=" + encodeURIComponent(documentId), {
      cache: "no-store"
    }).then(async (response) => {
      const payload = await response.json().catch(() => ({})) as {
        error?: string;
        state?: {
          is_current: boolean;
          run_id: string | null;
          status: string | null;
          findings: Array<Record<string, unknown>>;
          created_at: string | null;
        };
      };
      if (!response.ok || !payload.state || cancelled) return;
      setPreflightStateByDocument((current) => ({
        ...current,
        [documentId]: payload.state as {
          is_current: boolean;
          run_id: string | null;
          status: string | null;
          findings: Array<Record<string, unknown>>;
          created_at: string | null;
        }
      }));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [activeDocument.id]);

  const evidence = activeField ? activeEvidence[activeField] : undefined;
  const pageNumber = typeof evidence?.page_number === "number" ? evidence.page_number : 1;
  const boundingBox = evidence?.bounding_box ?? null;
  const evidenceDocument = props.documents.find((document) => document.id === evidence?.source_document_id) ?? activeDocument;
  const sourceDocument = manualPage === null ? evidenceDocument : activeDocument;
  const displayedPage = manualPage ?? (sourceDocument.totalPages
    ? Math.min(pageNumber, sourceDocument.totalPages)
    : pageNumber);

  function updateField(documentId: string, fieldKey: string, value: unknown) {
    setValuesByDocument((current) => {
      const existing = { ...(current[documentId] ?? {}) };
      if (fieldKey.startsWith("document_specific_fields.")) {
        const nestedKey = fieldKey.slice("document_specific_fields.".length);
        existing.document_specific_fields = {
          ...asRecord(existing.document_specific_fields),
          [nestedKey]: value
        };
      } else {
        existing[fieldKey] = value;
      }
      return { ...current, [documentId]: existing };
    });
  }

  function focusField(fieldKey: string, documentId = activeDocument.id) {
    setManualPage(null);
    setActiveField(fieldKey);
    setActiveDocumentId(documentId);
  }

  function openScanPage(documentId: string, pageNumber: number) {
    setActiveDocumentId(documentId);
    setActiveField(null);
    setManualPage(pageNumber);
    setScanPagesOpened((current) => ({
      ...current,
      [documentId]: [...new Set([...(current[documentId] ?? []), pageNumber])]
    }));
    setMobilePane("source");
  }

  function resetField(fieldKey: string) {
    const original = props.documents.find((document) => document.id === activeDocument.id)?.extractedData;
    const nestedSpecific = fieldKey.startsWith("document_specific_fields.");
    const nestedKey = nestedSpecific ? fieldKey.slice("document_specific_fields.".length) : "";
    const currentEvidence = activeEvidence[fieldKey] ?? activeEvidence[nestedKey];
    const hasStoredAiValue = currentEvidence && Object.prototype.hasOwnProperty.call(currentEvidence, "original_ai_value");
    const aiValue = hasStoredAiValue
      ? currentEvidence?.original_ai_value
      : nestedSpecific
        ? asRecord(original?.document_specific_fields)[nestedKey]
        : original?.[fieldKey];
    updateField(activeDocument.id, fieldKey, aiValue);
  }

  useEffect(() => {
    function handleKeyboard(event: KeyboardEvent) {
      const target = event.target;
      const editing = target instanceof HTMLElement && (
        target.isContentEditable
        || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
      );

      if (event.key === "Escape" && correctionEmailOpen) {
        event.preventDefault();
        setCorrectionEmailOpen(false);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (commandOpen) {
          setCommandOpen(false);
        } else {
          setCommandQuery("");
          setCommandOpen(true);
        }
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        if (canApprove) approvalForm.current?.requestSubmit();
        return;
      }

      if (event.key.toLowerCase() === "c" && correctionEmailOpen) {
        event.preventDefault();
        if (!navigator.clipboard?.writeText) {
          setCorrectionEmailCopyStatus("failed");
          return;
        }
        void navigator.clipboard.writeText("Subject: " + correctionEmail.subject + "\n\n" + correctionEmail.body)
          .then(() => setCorrectionEmailCopyStatus("copied"))
          .catch(() => setCorrectionEmailCopyStatus("failed"));
        return;
      }

      if (editing) return;

      if (event.key.toLowerCase() === "e") {
        event.preventDefault();
        setCorrectionEmailOpen(true);
        setCorrectionEmailCopyStatus("idle");
        return;
      }

      if (event.code === "Space") {
        const flaggedFields = [...new Set([
          ...currentMissingFields,
          ...discrepancySignals.map((signal) => signal.field),
          ...(invalidContainers.length ? ["container_numbers"] : [])
        ])];
        const field = activeField ?? flaggedFields[0];
        const fieldEvidence = field
          ? activeDocument.fieldEvidence[field] ?? activeDocument.fieldEvidence[field.replace("document_specific_fields.", "")]
          : undefined;
        if (field && fieldEvidence) {
          event.preventDefault();
          setActiveField(field);
          setManualPage(null);
          setActiveDocumentId(fieldEvidence.source_document_id ?? activeDocument.id);
          setMobilePane("source");
          return;
        }
      }

      if (event.shiftKey && event.key === "Enter") {
        event.preventDefault();
        if (canApprove) approvalForm.current?.requestSubmit();
        return;
      }

      if (event.key.toLowerCase() === "j" || event.key.toLowerCase() === "k") {
        const flaggedFields = [...new Set([
          ...currentMissingFields,
          ...discrepancySignals.map((signal) => signal.field),
          ...(invalidContainers.length ? ["container_numbers"] : [])
        ])];
        if (!flaggedFields.length) return;
        event.preventDefault();
        const direction = event.key.toLowerCase() === "j" ? 1 : -1;
        const current = activeField ? flaggedFields.indexOf(activeField) : (direction > 0 ? -1 : 0);
        const nextIndex = (current + direction + flaggedFields.length) % flaggedFields.length;
        const next = flaggedFields[nextIndex];
        const evidenceDocument = props.documents.find((document) =>
          Boolean(document.fieldEvidence[next] || document.fieldEvidence[next.replace("document_specific_fields.", "")])
        );
        const sourceId = evidenceDocument?.fieldEvidence[next]?.source_document_id
          ?? evidenceDocument?.id
          ?? activeDocument.id;
        setActiveField(next);
        setActiveDocumentId(sourceId);
        setManualPage(null);
        setMobilePane("fields");
        window.document.getElementById("field-" + next)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }

      if (event.key.toLowerCase() === "a") {
        if (canApprove) {
          event.preventDefault();
          approvalForm.current?.requestSubmit();
        }
        return;
      }

      if (event.altKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        const flaggedFields = [...new Set([
          ...currentMissingFields,
          ...discrepancySignals.map((signal) => signal.field),
          ...(invalidContainers.length ? ["container_numbers"] : [])
        ])];
        if (!flaggedFields.length) return;
        const current = activeField ? flaggedFields.indexOf(activeField) : -1;
        const next = flaggedFields[(current + 1) % flaggedFields.length];
        setActiveField(next);
        setManualPage(null);
        const evidenceSource = activeDocument.fieldEvidence[next]?.source_document_id;
        if (evidenceSource) setActiveDocumentId(evidenceSource);
        setMobilePane("fields");
        window.document.getElementById("field-" + next)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }

      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "1" || event.key === "2" || event.key === "3") {
        const index = Number(event.key) - 1;
        if (props.documents[index]) {
          event.preventDefault();
          setActiveDocumentId(props.documents[index].id);
          setActiveField(null);
          setManualPage(null);
        }
      }
    }

    window.addEventListener("keydown", handleKeyboard);
    return () => window.removeEventListener("keydown", handleKeyboard);
  }, [canApprove, commandOpen, correctionEmailOpen, correctionEmail.subject, correctionEmail.body, currentMissingFields, discrepancySignals, invalidContainers, activeField, activeDocument, props.documents]);

  async function recordCustomsPreflight() {
    if (activeDraftDirty) {
      setPreflightStatus("Save the document changes first. Preflight runs are bound to the saved source evidence.");
      return;
    }
    setPreflightStatus("Recording source-document check…");
    try {
      const response = await fetch("/api/intelligence/customs-preflight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: activeDocument.id })
      });
      const payload = await response.json().catch(() => ({})) as {
        error?: string;
        preflightRunId?: string;
        status?: string;
        findings?: Array<Record<string, unknown>>;
      };
      if (!response.ok) throw new Error(payload.error ?? "Preflight record failed.");
      if (!payload.preflightRunId) throw new Error("The preflight result was not assigned an audit identifier.");
      setPreflightStateByDocument((current) => ({
        ...current,
        [activeDocument.id]: {
          is_current: true,
          run_id: payload.preflightRunId as string,
          status: payload.status ?? null,
          findings: payload.findings ?? [],
          created_at: new Date().toISOString()
        }
      }));
      setPreflightStatus("Preflight run recorded (" + String(payload.status ?? "REVIEW") + "). Approval checks are now tied to this exact saved extraction and evidence.");
    } catch (error) {
      setPreflightStatus(error instanceof Error ? error.message : "Preflight record failed.");
    }
  }

  function renderField(field: FieldDefinition) {
    const nestedSpecific = field.key.startsWith("document_specific_fields.");
    const nestedKey = nestedSpecific ? field.key.slice("document_specific_fields.".length) : "";
    const nestedValues = asRecord(activeValues.document_specific_fields);
    const value = nestedSpecific ? nestedValues[nestedKey] : activeValues[field.key];
    const exists = nestedSpecific
      ? Object.prototype.hasOwnProperty.call(nestedValues, nestedKey)
      : Object.prototype.hasOwnProperty.call(activeValues, field.key);
    const isMissing = currentMissingFields.includes(field.key)
      || currentMissingFields.includes("document_specific_fields." + (nestedSpecific ? nestedKey : field.key));
    if (!exists && !isMissing) return null;

    const fieldEvidence = activeEvidence[field.key] ?? activeEvidence[nestedKey];
    const originalData = activeDocument.extractedData;
    const originalValue = nestedSpecific
      ? asRecord(originalData.document_specific_fields)[nestedKey]
      : originalData[field.key];
    const hasStoredAiValue = fieldEvidence && Object.prototype.hasOwnProperty.call(fieldEvidence, "original_ai_value");
    const resetValue = hasStoredAiValue ? fieldEvidence?.original_ai_value : originalValue;
    const isEdited = JSON.stringify(value) !== JSON.stringify(resetValue);
    const level = confidenceLevel(fieldEvidence?.confidence_score);
    const textValue = displayValue(value);
    const isActive = activeField === field.key;
    const masterAwbValidation = nestedKey === "master_air_waybill_number" && typeof value === "string" && value.trim()
      ? validateIataAirWaybillNumber(value)
      : null;

    return (
      <div className={"workbench-field" + (isActive ? " is-focused" : "")} key={field.key}>
        <div className="workbench-field-top">
          <label htmlFor={"field-" + field.key}>{field.label}</label>
          <div className="workbench-field-meta">
            <span className={"confidence-indicator confidence-" + level} title={level === "unscored" ? "No calibrated confidence score stored" : "Extraction confidence " + fieldEvidence?.confidence_score}>
              {level === "unscored" ? "UNSCORED" : String(Math.round((fieldEvidence?.confidence_score ?? 0) * 100)) + "%"}
            </span>
            <span className="field-source-tag">{sourceTag(activeDocument, fieldEvidence)}</span>
            {isEdited ? <span className="field-edited-tag">EDITED</span> : null}
          </div>
        </div>
        {field.kind === "long" ? (
          <textarea
            id={"field-" + field.key}
            value={textValue}
            rows={2}
            onFocus={() => focusField(field.key)}
            onChange={(event) => updateField(activeDocument.id, field.key, event.target.value)}
          />
        ) : (
          <input
            id={"field-" + field.key}
            type={field.kind === "number" ? "number" : "text"}
            inputMode={field.kind === "number" ? "decimal" : undefined}
            step={field.kind === "number" ? "any" : undefined}
            value={textValue}
            onFocus={() => focusField(field.key)}
            onChange={(event) => updateField(activeDocument.id, field.key, parsedValue(event.target.value, originalValue, field.kind))}
          />
        )}
        {masterAwbValidation && !masterAwbValidation.valid ? (
          <small className="workbench-source-line">
            {masterAwbValidation.expectedCheckDigit === null
              ? "Invalid Master AWB format. Use 11 digits: 3-digit airline prefix, 7-digit serial and 1 check digit."
              : `Invalid Master AWB check digit. Expected ${masterAwbValidation.expectedCheckDigit}. Suggested candidate: ${masterAwbValidation.suggestedCorrection}. Verify the source before changing this value.`}
          </small>
        ) : null}
        {fieldEvidence?.raw_snippet || fieldEvidence?.source_line ? (
          <small className="workbench-source-line">{fieldEvidence.raw_snippet ?? fieldEvidence.source_line}</small>
        ) : null}
        {isEdited ? (
          <button type="button" className="workbench-reset-field" onClick={() => resetField(field.key)}>
            Reset to AI draft
          </button>
        ) : null}
      </div>
    );
  }

  function renderContainerTable() {
    if (!Object.prototype.hasOwnProperty.call(activeValues, "container_numbers")
      && !currentMissingFields.includes("container_numbers")) return null;

    const equipment = String(activeValues.container_type ?? activeValues.container_size_type ?? "");
    const seals = Array.isArray(activeValues.seal_numbers)
      ? activeValues.seal_numbers.map(String)
      : [];
    const rows = containerNumbers.length ? containerNumbers : [""];
    return (
      <section className="workbench-container-table">
        <div className="workbench-subsection-heading">
          <h4>Container register</h4>
          <button type="button" onClick={() => updateField(activeDocument.id, "container_numbers", [...containerNumbers, ""])}>+ Add container</button>
        </div>
        <div className="workbench-table-scroll">
          <table>
            <thead><tr><th>Container number</th><th>Size / type</th><th>Seal number</th><th>ISO 6346</th></tr></thead>
            <tbody>
              {rows.map((container, index) => {
                const validation = validateIso6346Container(container);
                return (
                  <tr key={index}>
                    <td>
                      <input
                        aria-label={"Container number " + (index + 1)}
                        className="workbench-container-input font-mono"
                        value={container}
                        onFocus={() => focusField("container_numbers")}
                        onChange={(event) => {
                          const next = [...rows];
                          next[index] = event.target.value;
                          updateField(activeDocument.id, "container_numbers", next);
                        }}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={"Container size and type " + (index + 1)}
                        className="workbench-container-input"
                        value={equipment}
                        placeholder="40GP"
                        onChange={(event) => updateField(activeDocument.id, "container_type", event.target.value.toUpperCase())}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={"Container seal number " + (index + 1)}
                        className="workbench-container-input"
                        value={seals[index] ?? ""}
                        onChange={(event) => {
                          const next = [...seals];
                          next[index] = event.target.value;
                          updateField(activeDocument.id, "seal_numbers", next);
                        }}
                      />
                    </td>
                    <td>
                      <span className={validation.valid ? "iso-badge iso-valid" : "iso-badge iso-invalid"}>
                        {container.trim()
                          ? validation.valid ? "ISO VALID ✓" : "INVALID ✕"
                          : "NOT ENTERED"}
                      </span>
                      {!validation.valid && container.trim() ? (
                        <small className="iso-detail">{validation.error}</small>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  function renderDiscrepancyCard(signal: WorkbenchDiscrepancySignal) {
    const noteKey = signal.code + ":" + signal.field;
    const sourceDocumentId = signal.sourceDocumentIds.find((id) => {
      const document = props.documents.find((item) => item.id === id);
      return Boolean(document?.fieldEvidence[signal.field]);
    }) ?? signal.sourceDocumentIds[0];
    return (
      <article className={"workbench-discrepancy" + (signal.severity === "critical" ? " is-critical" : "")} key={noteKey}>
        <div className="workbench-discrepancy-heading">
          <div><span>{signal.severity === "critical" ? "CRITICAL BLOCKER" : "REVIEW EXCEPTION"}</span><h3>{signal.title}</h3></div>
          <span>{signal.severity.toUpperCase()}</span>
        </div>
        <p>{signal.message}</p>
        <div className="workbench-observed-values">
          {Object.entries(signal.observed).map(([key, value]) => (
            <div key={key}><span>{key.replaceAll("_", " ")}</span><strong>{displayValue(value)}</strong></div>
          ))}
        </div>
        {sourceDocumentId ? (
          <button
            type="button"
            className="workbench-save-button"
            onClick={() => { focusField(signal.field, sourceDocumentId); setMobilePane("source"); }}
          >
            Inspect source evidence
          </button>
        ) : null}
      </article>
    );
  }

  const returnTo = "/workspace/review/" + props.draftId;
  const serializedValues = JSON.stringify(activeValues);
  const serializedMissing = JSON.stringify(currentMissingFields);

  return (
    <main className="full-workbench-shell">
      {commandOpen ? (
        <div className="workbench-command-backdrop" onMouseDown={() => setCommandOpen(false)}>
          <section className="workbench-command-panel" role="dialog" aria-modal="true" aria-labelledby="workbench-command-title" onMouseDown={(event) => event.stopPropagation()}>
            <div className="workbench-command-heading">
              <strong id="workbench-command-title">Find a source document or shipment field</strong>
              <button type="button" onClick={() => setCommandOpen(false)} aria-label="Close command bar">ESC</button>
            </div>
            <input
              ref={commandInputRef}
              value={commandQuery}
              onChange={(event) => setCommandQuery(event.target.value)}
              placeholder="Search file name, document type, reference or extracted value"
              aria-label="Search shipment packet"
            />
            <div className="workbench-command-results">
              {props.documents.filter((document) => {
                const haystack = [
                  document.fileName,
                  document.documentType,
                  JSON.stringify(valuesByDocument[document.id] ?? document.extractedData)
                ].join(" ").toLowerCase();
                return !commandQuery.trim() || haystack.includes(commandQuery.trim().toLowerCase());
              }).slice(0, 8).map((document) => (
                <button
                  type="button"
                  key={document.id}
                  onClick={() => {
                    setActiveDocumentId(document.id);
                    setActiveField(null);
                    setManualPage(null);
                    setCommandOpen(false);
                  }}
                >
                  <span>{DOCUMENT_SHORT[document.documentType] ?? "DOC"}</span>
                  <strong>{document.fileName}</strong>
                  <small>{document.reviewStatus.replaceAll("_", " ")}</small>
                </button>
              ))}
              {!props.documents.some((document) => {
                const haystack = [document.fileName, document.documentType, JSON.stringify(valuesByDocument[document.id] ?? document.extractedData)].join(" ").toLowerCase();
                return !commandQuery.trim() || haystack.includes(commandQuery.trim().toLowerCase());
              }) ? <p>No source documents match this search.</p> : null}
            </div>
          </section>
        </div>
      ) : null}
      <header className="workbench-header">
        <div className="workbench-header-left">
          <Link href="/workspace/queue" className="workbench-back-link">← Queue</Link>
          <span className="workbench-header-divider" />
          <div className="workbench-draft-id">
            <strong>DRAFT-{props.draftId.slice(0, 4).toUpperCase()}</strong>
            <span className={"workbench-status status-" + status.toLowerCase().replaceAll(" ", "-")}>{status}</span>
          </div>
        </div>
        <nav className="workbench-document-tabs" aria-label="Shipment packet documents">
          {props.documents.slice(0, 3).map((document, index) => (
            <button
              className={document.id === activeDocument.id ? "is-active" : ""}
              key={document.id}
              type="button"
              onClick={() => { setActiveDocumentId(document.id); setActiveField(null); setManualPage(null); }}
            >
              <span>{index + 1}</span> {DOCUMENT_SHORT[document.documentType] ?? "DOC"}
            </button>
          ))}
        </nav>
        <div className="workbench-header-actions">
          <button type="button" className="workbench-reject-button" disabled={!props.canReview || activeDocument.reviewStatus !== "pending"} onClick={() => setRejectionOpen(true)}>Reject draft</button>
          <form ref={approvalForm} action={reviewDocumentAction} className="workbench-approve-form">
            <input type="hidden" name="documentId" value={activeDocument.id} />
            <input type="hidden" name="decision" value="approve" />
            <input type="hidden" name="returnTo" value={returnTo} />
            <input type="hidden" name="draftValues" value={serializedValues} />
            <input type="hidden" name="missingFields" value={serializedMissing} />
            <input type="hidden" name="packetDrafts" value={serializedPacketDrafts} />
            <input type="hidden" name="overrideReason" value={overrideReason} />
            <span className="workbench-approve-wrap" title={canApprove ? "Approve this source document and create or link the shipment." : hardBlockers.join(" ")}>
              <button className="workbench-approve-button" type="submit" disabled={!canApprove}>Approve &amp; Commit Shipment</button>
            </span>
          </form>
        </div>
      </header>

      <div className="workbench-shortcut-hint" role="note">
        <span>KEYBOARD</span> <kbd>J</kbd>/<kbd>K</kbd> move through flags <span>·</span> <kbd>Space</kbd> open source <span>·</span> <kbd>E</kbd> correction email <span>·</span> <kbd>C</kbd> copy open email <span>·</span> <kbd>⌘ Enter</kbd> approve when ready
      </div>
      {props.reviewMessage ? <div className="workbench-message workbench-message-success" role="status">{props.reviewMessage}</div> : null}
      {props.errorMessage ? <div className="workbench-message workbench-message-error" role="alert">{props.errorMessage}</div> : null}

      <div className="workbench-mobile-switch">
        <button type="button" className={mobilePane === "source" ? "is-active" : ""} onClick={() => setMobilePane("source")}>Source document</button>
        <button type="button" className={mobilePane === "fields" ? "is-active" : ""} onClick={() => setMobilePane("fields")}>Fields &amp; checks</button>
      </div>

      <div className="workbench-main-grid">
        <section className={"workbench-source-pane" + (mobilePane === "source" ? " mobile-visible" : "")}>
          <div className="workbench-pane-toolbar">
            <div className="workbench-pane-title">
              <span>01 / SOURCE EVIDENCE</span>
              <strong>{sourceDocument.fileName}</strong>
            </div>
            <div className="workbench-view-controls">
              <button type="button" aria-label="Zoom out" onClick={() => setZoom((current) => Math.max(50, current - 10))}>−</button>
              <span className="font-mono tabular-nums">{zoom}%</span>
              <button type="button" aria-label="Zoom in" onClick={() => setZoom((current) => Math.min(150, current + 10))}>+</button>
              <span className="workbench-toolbar-divider" />
                  <label className="workbench-highlight-toggle">
                <input type="checkbox" checked={highlightEvidence} onChange={(event) => setHighlightEvidence(event.target.checked)} />
                <span>Highlight evidence</span>
              </label>
            </div>
          </div>
          <div className="workbench-source-hashbar">
            <span className="source-type-chip">{DOCUMENT_SHORT[sourceDocument.documentType] ?? "DOC"}</span>
            <code>{sourceDocument.sha256}</code>
          </div>
          <div className="workbench-pdf-viewport">
            {Array.isArray(activeValues.scanned_page_numbers) && activeValues.scanned_page_numbers.length > 0 ? (
              <div className="source-pdf-scan-warning" role="status">
                <strong>Scan / low-text review required · {activeValues.scanned_page_numbers.join(", ")}</strong>
                <span>OCR status: {String(activeValues.ocr_status ?? "not recorded").replaceAll("_", " ")}. OCR output is an unverified draft candidate. Inspect the original pages and verify the extracted values before attesting.</span>
              </div>
            ) : null}
            <div className="workbench-pdf-stage" style={{ width: zoom + "%" }}>
              <SourcePdfViewer
                key={sourceDocument.id + ":" + displayedPage}
                documentId={sourceDocument.id}
                fileName={sourceDocument.fileName}
                contentType={sourceDocument.contentType}
                fileSize={sourceDocument.fileSize}
                sha256={sourceDocument.sha256}
                pageNumber={displayedPage}
                totalPages={sourceDocument.totalPages}
                zoom={zoom}
                boundingBox={evidence?.source_document_id === sourceDocument.id ? boundingBox : null}
                highlight={highlightEvidence && evidence?.source_document_id === sourceDocument.id}
              />
            </div>
          </div>
          <div className="workbench-source-footnote">
            <span>PRIVATE DOCUMENT</span>
            <span>Pages are rendered from the original PDF geometry. Highlight boxes use the same normalized page coordinates as the extracted source lines.</span>
          </div>
        </section>

        <section className={"workbench-inspector-pane" + (mobilePane === "fields" ? " mobile-visible" : "")}>
          <div className="workbench-inspector-heading">
            <div><span>02 / STRUCTURED REVIEW</span><h1>Shipment draft</h1></div>
            <span className="workbench-role-chip">{props.role.replaceAll("_", " ")}</span>
          </div>
          <ShipmentComparisonMatrix
            documents={props.documents}
            valuesByDocument={valuesByDocument}
            onInspect={(fieldKey, sourceDocumentId) => {
              focusField(fieldKey, sourceDocumentId);
              setMobilePane("source");
            }}
          />

          {hardBlockers.length ? (
            <div className="workbench-blocker-list" role="alert">
              <strong>Approval blocked</strong>
              {hardBlockers.map((blocker) => <span key={blocker}>{blocker}</span>)}
            </div>
          ) : null}

          {scanReviewDocuments.length > 0 ? (
            <section className="workbench-discrepancy-section scan-review-section" aria-labelledby="scan-review-title">
              <div className="workbench-section-heading">
                <h2 id="scan-review-title">Scanned page verification</h2>
                <span>{unreviewedScanDocuments.length} DOCUMENT(S) AWAITING ATTESTATION</span>
              </div>
              <p>Open every flagged page in the original source viewer. Confirm its printed content is legible and that OCR candidates, where present, match the document. A note is required for the audit record. This attestation does not approve the shipment.</p>
              {scanReviewDocuments.map(({ document, pages }) => (
                <article className="scan-review-document" key={document.id}>
                  <div className="scan-review-document-heading">
                    <div>
                      <strong>{document.fileName}</strong>
                      <small>{DOCUMENT_SHORT[document.documentType] ?? "DOC"} · OCR {String(document.extractedData.ocr_status ?? "not recorded").replaceAll("_", " ")}</small>
                    </div>
                    <span className={document.scanReviewedAt ? "scan-review-status is-reviewed" : "scan-review-status is-pending"}>
                      {document.scanReviewedAt ? "INSPECTED" : "INSPECTION REQUIRED"}
                    </span>
                  </div>
                  <div className="scan-review-pages">
                    {pages.map((page) => {
                      const opened = (scanPagesOpened[document.id] ?? []).includes(page);
                      return (
                        <button type="button" key={page} onClick={() => openScanPage(document.id, page)}>
                          {opened ? "Opened ✓ · " : ""}Original page {page}
                        </button>
                      );
                    })}
                  </div>
                  {document.scanReviewedAt ? (
                    <div className="scan-review-recorded">
                      <strong>Inspection recorded · {new Date(document.scanReviewedAt).toLocaleString()}</strong>
                      <span>{document.scanReviewNote}</span>
                    </div>
                  ) : (
                    <form action={recordScannedPageReviewAction} className="scan-review-form">
                      <input type="hidden" name="documentId" value={document.id} />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <small className="scan-review-progress">{(scanPagesOpened[document.id] ?? []).filter((page) => pages.includes(page)).length} of {pages.length} flagged page(s) opened in this review session.</small>
                      <label htmlFor={"scan-review-note-" + document.id}>Inspection note</label>
                      <textarea
                        id={"scan-review-note-" + document.id}
                        name="scanReviewNote"
                        value={scanReviewNotes[document.id] ?? ""}
                        onChange={(event) => setScanReviewNotes((current) => ({ ...current, [document.id]: event.target.value }))}
                        minLength={10}
                        maxLength={2000}
                        rows={3}
                        required
                        placeholder="Describe which source pages you opened and what you verified against the printed document."
                      />
                      <button
                        className="workbench-save-button"
                        type="submit"
                        disabled={!props.canReview
                          || pages.some((page) => !(scanPagesOpened[document.id] ?? []).includes(page))
                          || (scanReviewNotes[document.id] ?? "").trim().length < 10}
                      >
                        Record source inspection
                      </button>
                    </form>
                  )}
                </article>
              ))}
            </section>
          ) : null}

          <section className="workbench-discrepancy-section" aria-labelledby="trade-validation-title">
            <div className="workbench-section-heading">
              <h2 id="trade-validation-title">Deterministic trade-data checks</h2>
              <span>{tradeValidation.status.replaceAll("_", " ")} · {tradeValidation.findings.length} FINDING(S)</span>
            </div>
            <p>Checks only explicit values in the current document packet. A clean result is not customs clearance, legal advice, or proof that a carrier or port accepted the data.</p>
            {tradeValidation.findings.length ? tradeValidation.findings.map((finding) => (
              <article
                className={"workbench-discrepancy" + (finding.severity === "CRITICAL" ? " is-critical" : "")}
                key={finding.code + ":" + finding.field}
              >
                <div className="workbench-discrepancy-heading">
                  <div>
                    <span>{finding.severity} · {finding.field.replaceAll(".", " ").replaceAll("_", " ")}</span>
                    <h3>{finding.code.replaceAll("_", " ")}</h3>
                  </div>
                  <span>{finding.severity}</span>
                </div>
                <p>{finding.message}</p>
                <div className="workbench-observed-values">
                  <div><span>Observed</span><strong>{displayValue(finding.observed)}</strong></div>
                </div>
              </article>
            )) : (
              <p>No findings were generated from the explicit trade values available in this packet. Missing source data is not treated as verified.</p>
            )}
            <small>
              {tradeValidation.metadata.limitations.join(" ")}
            </small>
          </section>

          <section className="workbench-discrepancy-section" aria-labelledby="customs-preflight-title">
            <div className="workbench-section-heading">
              <h2 id="customs-preflight-title">Pre-flight customs X-ray</h2>
              <span>{customsPreflight.score}/100 · {customsPreflight.status.replaceAll("_", " ")}</span>
            </div>
            <p>Deterministic packet-quality checks. This score is not a customs clearance probability or authority decision.</p>
            <button type="button" className="workbench-save-button" onClick={recordCustomsPreflight} disabled={!props.canReview || activeDraftDirty || preflightStatus.startsWith("Recording")}>{preflightStatus.startsWith("Recording") ? "Recording…" : activePreflightState?.is_current ? "Refresh source-document preflight" : "Record source-document preflight"}</button>
            {activeDraftDirty ? <small>Save your edited fields before running preflight. This check is tied to the stored extraction and source evidence.</small> : null}
            {activePreflightState?.is_current ? <small role="status">Current saved-version preflight: {activePreflightState.status ?? "REVIEW"} · {activePreflightState.created_at ? new Date(activePreflightState.created_at).toLocaleString() : "time not recorded"}</small> : <small>Approval remains blocked until a preflight is recorded for the current saved document version.</small>}
            {preflightStatus ? <small role="status">{preflightStatus}</small> : null}
            {activePreflightState?.is_current && activePreflightState.findings.length ? activePreflightState.findings.map((finding, index) => (
              <article className={"workbench-discrepancy" + (finding.severity === "critical" ? " is-critical" : "")} key={String(finding.code) + "-server-" + index}>
                <div className="workbench-discrepancy-heading">
                  <div><span>{String(finding.severity ?? "info").toUpperCase()} · {String(finding.field ?? "trade risk").replaceAll("_", " ")}</span><h3>{String(finding.message ?? "Trade-risk review required.")}</h3></div>
                  <span>{String(finding.code ?? "TRADE_RISK_REVIEW")}</span>
                </div>
                <p>{String(finding.recommendation ?? "Review the official source and complete evidence before proceeding.")}</p>
              </article>
            )) : null}
            {activePreflightState?.is_current && activePreflightState.findings.some((finding) => String(finding.code ?? "").includes("POTENTIAL_MATCH") || String(finding.code ?? "") === "INTERNAL_TRADE_WATCHLIST_MATCH") ? (
              <p>Potential trade-risk matches require an authorized, evidence-backed disposition in <Link href="/workspace/protection">Financial Protection</Link>. Shipment approval stays held until the latest decision is a documented false-positive clearance.</p>
            ) : null}
            {customsPreflight.findings.length ? customsPreflight.findings.map((finding) => (
              <article className={"workbench-discrepancy" + (finding.severity === "critical" ? " is-critical" : "")} key={finding.code + finding.field}>
                <div className="workbench-discrepancy-heading">
                  <div><span>{finding.severity.toUpperCase()} · {finding.field.replaceAll("_", " ")}</span><h3>{finding.message}</h3></div>
                  <span>{finding.code}</span>
                </div>
                <p>{finding.recommendation}</p>
              </article>
            )) : <p>No deterministic pre-flight issues were detected in the available fields. Human verification is still required.</p>}
            <small>{customsPreflight.disclaimer}</small>
          </section>

          {warningSignals.length || discrepancySignals.length ? (
            <section className="workbench-discrepancy-section">
              <div className="workbench-section-heading">
                <h2>Cross-document discrepancies</h2>
                <span>{discrepancySignals.length} SIGNAL(S)</span>
              </div>
              {discrepancySignals.map(renderDiscrepancyCard)}
            </section>
          ) : null}

          {invalidContainers.length ? (
            <section className="workbench-container-blockers">
              <h2>Critical container check-digit blockers</h2>
              {invalidContainers.map((item) => (
                <div key={item.value}><strong className="font-mono">{item.value}</strong><span>{item.validation.error}</span></div>
              ))}
              {props.canOverride ? (
                <label>
                  Owner/admin override reason (10–2000 characters)
                  <textarea value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} minLength={10} maxLength={2000} rows={2} placeholder="Explain how the physical container marking was verified." />
                </label>
              ) : (
                <p>Only a workspace owner or admin can override an invalid check digit. Operations members must request an authorized review.</p>
              )}
            </section>
          ) : null}

          <form action={saveDraftDocumentAction} className="workbench-save-form">
            <input type="hidden" name="documentId" value={activeDocument.id} />
            <input type="hidden" name="returnTo" value={returnTo} />
            <input type="hidden" name="draftValues" value={serializedValues} />
            <input type="hidden" name="missingFields" value={serializedMissing} />
            <input type="hidden" name="packetDrafts" value={serializedPacketDrafts} />
            <button type="submit" className="workbench-save-button" disabled={!props.canReview || activeDocument.reviewStatus !== "pending" || !["processed", "needs_review"].includes(activeDocument.processingStatus)}>Save packet changes</button>
          </form>

          <div className="workbench-fields">
            {FIELD_GROUPS.map((group) => {
              const visible = group.keys.filter((field) =>
                Object.prototype.hasOwnProperty.call(activeValues, field.key)
                || currentMissingFields.includes(field.key)
                || currentMissingFields.includes("document_specific_fields." + field.key)
              );
              if (!visible.length) return null;
              return (
                <details className="workbench-field-group" key={group.title} open>
                  <summary><span>{group.title}</span><small>{visible.length} FIELDS</small></summary>
                  <div className="workbench-field-grid">
                    {group.title === "Containers & equipment" ? renderContainerTable() : visible.filter((field) => field.key !== "container_numbers").map(renderField)}
                  </div>
                </details>
              );
            })}
            {Object.keys(asRecord(activeValues.document_specific_fields)).length ? (
              <details className="workbench-field-group" open>
                <summary><span>Document-specific fields</span><small>SUPPORTING DATA</small></summary>
                <div className="workbench-field-grid">
                  {Object.entries(asRecord(activeValues.document_specific_fields)).filter(([key]) => key !== "document_subtype").map(([key, value]) => renderField({ key: "document_specific_fields." + key, label: key.replaceAll("_", " "), kind: typeof value === "number" ? "number" : "text" }))}
                </div>
              </details>
            ) : null}
          </div>

          <section className="workbench-entity-compare">
            <div className="workbench-section-heading"><h2>Party name comparison</h2><span>BL ↔ CI</span></div>
            {(["shipper", "consignee"] as const).map((field) => {
              const blValues = blPacketDocument
                ? valuesByDocument[blPacketDocument.id] ?? blPacketDocument.extractedData
                : null;
              const ciValues = invoicePacketDocument
                ? valuesByDocument[invoicePacketDocument.id] ?? invoicePacketDocument.extractedData
                : null;
              const blValue = blValues ? String(blValues[field] ?? "") : "";
              const ciValue = ciValues ? String(ciValues[field] ?? "") : "";
              const similarity = partySimilarity(blValue, ciValue);
              return (
                <div className="workbench-party-match" key={field}>
                  <span>{field}</span><strong>{similarity === null ? "Not enough data" : similarity + "% name similarity"}</strong>
                  {similarity !== null ? <i className={similarity >= 85 ? "similarity-good" : "similarity-warning"} style={{ width: similarity + "%" }} /> : null}
                </div>
              );
            })}
          </section>

          <div className="workbench-save-status">
            <span>{Object.entries(activeValues).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(activeDocument.extractedData[key])).length} edited field(s) not yet saved</span>
            <span>Selected source: {activeDocument.fileName}</span>
          </div>
        </section>
      </div>

      <footer className="workbench-shortcut-bar">
        <span><kbd>J</kbd>/<kbd>K</kbd> Flagged fields</span>
        <span><kbd>Space</kbd> Inspect source</span>
        <span><kbd>E</kbd> Correction email</span>
        <span><kbd>C</kbd> Copy email</span>
        <span><kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>Enter</kbd> Approve when ready</span>
        <span className="workbench-shortcut-note">Draft edits are saved separately from the shipment approval transaction.</span>
      </footer>

      {rejectionOpen ? (
        <div className="workbench-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRejectionOpen(false); }}>
          <section className="workbench-reject-modal" role="dialog" aria-modal="true" aria-labelledby="reject-draft-title">
            <button type="button" className="workbench-modal-close" aria-label="Close rejection dialog" onClick={() => setRejectionOpen(false)}>×</button>
            <span>DOCUMENT DECISION</span>
            <h2 id="reject-draft-title">Reject this draft?</h2>
            <p>The source document remains stored, but it will be marked rejected and cannot create a shipment through this review action.</p>
            <form action={reviewDocumentAction}>
              <input type="hidden" name="documentId" value={activeDocument.id} />
              <input type="hidden" name="decision" value="reject" />
              <input type="hidden" name="returnTo" value={returnTo} />
              <label htmlFor="draft-rejection-reason">Reason for rejection</label>
              <textarea
                id="draft-rejection-reason"
                name="rejectionReason"
                value={rejectionReason}
                onChange={(event) => setRejectionReason(event.target.value)}
                minLength={10}
                maxLength={2000}
                rows={4}
                required
                placeholder="Explain what is incorrect, incomplete or unsupported by the source documents."
              />
              <small>10–2000 characters. The reason is recorded in the document audit log.</small>
              <div className="workbench-modal-actions">
                <button type="button" className="workbench-reject-cancel" onClick={() => setRejectionOpen(false)}>Cancel</button>
                <button type="submit" className="workbench-reject-confirm" disabled={rejectionReason.trim().length < 10}>Confirm rejection</button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {correctionEmailOpen ? (
        <div className="workbench-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCorrectionEmailOpen(false); }}>
          <section className="workbench-reject-modal workbench-email-modal" role="dialog" aria-modal="true" aria-labelledby="correction-email-title">
            <button type="button" className="workbench-modal-close" aria-label="Close correction email" onClick={() => setCorrectionEmailOpen(false)}>×</button>
            <span>UNSENT CORRECTION REQUEST</span>
            <h2 id="correction-email-title">Prepare a correction email</h2>
            <p>Review the source details, choose a working language and copy the draft. Kyrqen does not send this message.</p>
            <label htmlFor="correction-email-language">Working language</label>
            <select id="correction-email-language" value={correctionEmailLanguage} onChange={(event) => { setCorrectionEmailLanguage(event.target.value as CorrectionLanguage); setCorrectionEmailCopyStatus("idle"); }}>
              <option value="en">English</option>
              <option value="ms">Bahasa Melayu</option>
              <option value="zh">Mandarin</option>
              <option value="es">Spanish</option>
            </select>
            <label htmlFor="correction-email-subject">Subject</label>
            <input id="correction-email-subject" readOnly value={correctionEmail.subject} />
            <label htmlFor="correction-email-body">Message</label>
            <textarea id="correction-email-body" readOnly rows={12} value={correctionEmail.body} />
            <div className="workbench-modal-actions">
              <button type="button" className="workbench-reject-cancel" onClick={() => setCorrectionEmailOpen(false)}>Close</button>
              <button type="button" className="workbench-reject-confirm" onClick={() => {
                void navigator.clipboard.writeText("Subject: " + correctionEmail.subject + "\n\n" + correctionEmail.body)
                  .then(() => setCorrectionEmailCopyStatus("copied"))
                  .catch(() => setCorrectionEmailCopyStatus("failed"));
              }}>Copy message</button>
            </div>
            {correctionEmailCopyStatus === "copied" ? <p role="status">{correctionEmail.copyStatus}</p> : null}
            {correctionEmailCopyStatus === "failed" ? <p role="alert">Clipboard access was blocked. Select the subject and message above and copy them manually.</p> : null}
          </section>
        </div>
      ) : null}
    </main>
  );
}
