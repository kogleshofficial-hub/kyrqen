import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { dynamicRpc, dynamicTable } from "@/lib/supabase/dynamic";
import { parseFreightPdfDeterministically } from "@/lib/extraction/pdfFreightParser";
import { extractInboundPdfZip } from "./safe-zip";
import {
  extractInboxAliasCandidates,
  extractTenantSlugCandidates,
  parseExplicitShipmentReferences,
  validateInboundPdf,
  validateInboundZip,
  MAX_INBOUND_PACKET_PDFS,
  type InboundMatchStatus,
  type NormalizedInboundAttachment
} from "./inbound-email";

export type InboundProvider = "postmark" | "resend";

export type InboundMessage = {
  provider: InboundProvider;
  providerMessageId: string;
  messageIdHeader: string | null;
  internetMessageId?: string | null;
  inReplyTo?: string | null;
  references?: string[];
  textBody?: string | null;
  sender: string | null;
  recipients: string[];
  subject: string | null;
  receivedAt: string | null;
  attachments: NormalizedInboundAttachment[];
  attachmentCount: number;
};

export type OrganizationIngestionResult = {
  organizationId: string;
  eventId: string | null;
  status: "processed" | "partial" | "failed" | "duplicate" | "in_progress";
  matchStatus: InboundMatchStatus | null;
  matchedShipmentId: string | null;
  acceptedDocuments: number;
  rejectedAttachments: number;
  retryableError: boolean;
};

type OrganizationRow = {
  id: string;
  name: string;
  slug: string | null;
  inbound_email_alias: string | null;
};

type EventRow = {
  id: string;
  processing_status: string;
  processing_started_at: string | null;
  processing_attempts: number;
};

function normalizeReceivedAt(value: string | null): string {
  if (!value) return new Date().toISOString();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function errorCode(error: { code?: string } | null | undefined): string {
  return error?.code || "unknown";
}

type ShipmentMatchSource = "explicit_reference" | "reply_thread" | "none" | "ambiguous";

type ShipmentMatchRow = { id?: unknown };
type PriorInboundMatchRow = {
  matched_shipment_id?: unknown;
  match_status?: unknown;
};
type InboundProcessingEventRow = {
  id: string;
  processing_status: string;
  processing_started_at: string | null;
  processing_attempts: number | null;
};
type ResolvedShipmentMatch = {
  shipmentId: string | null;
  status: InboundMatchStatus;
  source: ShipmentMatchSource;
};

function normalizeInternetMessageId(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = value.trim().replace(/^<|>$/g, "").toLowerCase();
  if (!normalized || normalized.length > 998 || /[\r\n<>]/.test(normalized)) return null;
  return normalized;
}

async function resolveMatchedShipment(
  admin: ReturnType<typeof createAdminClient>,
  organizationId: string,
  message: InboundMessage
): Promise<ResolvedShipmentMatch> {
  const references = parseExplicitShipmentReferences(message.subject, message.textBody)
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);

  if (references.length > 0) {
    const referenceFields = [
      "reference",
      "tracking_number",
      "bill_of_lading_number",
      "house_bill_of_lading_number",
      "booking_reference",
      "air_waybill_number"
    ];
    const results = await Promise.all(referenceFields.map((field) =>
      dynamicTable(admin, "shipments")
        .select("id")
        .eq("organization_id", organizationId)
        .in(field, references)
        .limit(20)
    ));

    if (results.some((result) => result.error)) {
      throw new Error("shipment_match_query_failed");
    }

    const shipmentIds = new Set<string>();
    for (const result of results) {
      const rows = Array.isArray(result.data) ? result.data as ShipmentMatchRow[] : [];
      for (const shipment of rows) {
        if (typeof shipment.id === "string") shipmentIds.add(shipment.id);
      }
    }

    if (shipmentIds.size === 1) {
      return { shipmentId: [...shipmentIds][0], status: "matched", source: "explicit_reference" };
    }
    if (shipmentIds.size > 1) {
      return { shipmentId: null, status: "ambiguous", source: "ambiguous" };
    }
  }

  const threadMessageIds = [...new Set([
    ...(message.references ?? []),
    message.inReplyTo ?? null
  ].map((value) => normalizeInternetMessageId(value)).filter((value): value is string => Boolean(value)))];

  if (threadMessageIds.length === 0) {
    return { shipmentId: null, status: "unmatched", source: "none" };
  }

  const priorEvents = await dynamicTable(admin, "inbound_email_events")
    .select("internet_message_id, matched_shipment_id, match_status")
    .eq("organization_id", organizationId)
    .in("internet_message_id", threadMessageIds)
    .limit(30);

  if (priorEvents.error) throw new Error("inbound_thread_lookup_failed");

  const matchedShipmentIds = new Set<string>();
  let priorAmbiguous = false;
  const priorRows = Array.isArray(priorEvents.data) ? priorEvents.data as PriorInboundMatchRow[] : [];
  for (const event of priorRows) {
    if (event.match_status === "ambiguous") priorAmbiguous = true;
    if (event.match_status === "matched" && typeof event.matched_shipment_id === "string") {
      matchedShipmentIds.add(event.matched_shipment_id);
    }
  }

  if (matchedShipmentIds.size === 1) {
    return { shipmentId: [...matchedShipmentIds][0], status: "matched", source: "reply_thread" };
  }
  if (matchedShipmentIds.size > 1 || priorAmbiguous) {
    return { shipmentId: null, status: "ambiguous", source: "ambiguous" };
  }

  return { shipmentId: null, status: "unmatched", source: "none" };
}

function inboundThreadMetadata(message: InboundMessage): {
  internet_message_id: string | null;
  in_reply_to: string | null;
  references_header: string[];
  thread_root_id: string | null;
} {
  const internetMessageId = normalizeInternetMessageId(message.internetMessageId);
  const inReplyTo = normalizeInternetMessageId(message.inReplyTo);
  const references = [...new Set((message.references ?? [])
    .map((value) => normalizeInternetMessageId(value))
    .filter((value): value is string => Boolean(value)))].slice(0, 50);
  const threadRootId = references[0] ?? inReplyTo ?? internetMessageId;

  return {
    internet_message_id: internetMessageId,
    in_reply_to: inReplyTo,
    references_header: references,
    thread_root_id: threadRootId
  };
}

function providerEventKey(providerMessageId: string, organizationId: string): string {
  return providerMessageId.slice(0, 220) + ":" + organizationId;
}

async function claimInboundEvent(
  admin: ReturnType<typeof createAdminClient>,
  message: InboundMessage,
  organization: OrganizationRow,
  match: ResolvedShipmentMatch
): Promise<{ event: EventRow | null; duplicateStatus: "duplicate" | "in_progress" | null }> {
  const providerMessageId = providerEventKey(message.providerMessageId, organization.id);
  const receivedAt = normalizeReceivedAt(message.receivedAt);
  const thread = inboundThreadMetadata(message);
  const eventTable = dynamicTable(admin, "inbound_email_events");

  const { data: existingData, error: readError } = await eventTable
    .select("id, processing_status, processing_started_at, processing_attempts")
    .eq("provider", message.provider)
    .eq("provider_message_id", providerMessageId)
    .maybeSingle();

  if (readError) throw new Error("inbound_event_lookup_failed");
  const existing = existingData && typeof existingData === "object"
    ? existingData as InboundProcessingEventRow
    : null;

  const eventMetadata = {
    matched_shipment_id: match.shipmentId,
    match_status: match.status,
    match_source: match.source,
    ...thread
  };

  if (existing) {
    if (existing.processing_status === "processed") {
      return { event: null, duplicateStatus: "duplicate" };
    }

    const staleBefore = Date.now() - 5 * 60 * 1000;
    const processingStartedAt = existing.processing_started_at
      ? new Date(existing.processing_started_at).getTime()
      : 0;
    if (existing.processing_status === "processing" && processingStartedAt > staleBefore) {
      return { event: null, duplicateStatus: "in_progress" };
    }

    let reclaimQuery = eventTable
      .update({
        processing_status: "processing",
        processing_started_at: new Date().toISOString(),
        processing_attempts: (existing.processing_attempts ?? 0) + 1,
        processing_error: null,
        processed_at: null,
        attachments_count: message.attachmentCount,
        sender: message.sender,
        subject: message.subject,
        received_at: receivedAt,
        ...eventMetadata
      })
      .eq("id", existing.id)
      .eq("processing_status", existing.processing_status);

    reclaimQuery = existing.processing_started_at
      ? reclaimQuery.eq("processing_started_at", existing.processing_started_at)
      : reclaimQuery.is("processing_started_at", null);

    const { data: reclaimedData, error: reclaimError } = await reclaimQuery
      .select("id, processing_status, processing_started_at, processing_attempts")
      .maybeSingle();

    if (reclaimError) throw new Error("inbound_event_reclaim_failed");
    if (!reclaimedData || typeof reclaimedData !== "object") {
      return { event: null, duplicateStatus: "in_progress" };
    }
    const reclaimed = reclaimedData as InboundProcessingEventRow;
    return { event: reclaimed as EventRow, duplicateStatus: null };
  }

  const { data: insertedData, error: insertError } = await eventTable
    .insert({
      organization_id: organization.id,
      provider: message.provider,
      provider_message_id: providerMessageId,
      sender: message.sender,
      subject: message.subject,
      attachments_count: message.attachmentCount,
      processing_status: "processing",
      processing_started_at: new Date().toISOString(),
      processing_attempts: 1,
      processing_error: null,
      received_at: receivedAt,
      ...eventMetadata
    })
    .select("id, processing_status, processing_started_at, processing_attempts")
    .single();

  const inserted = insertedData && typeof insertedData === "object"
    ? insertedData as InboundProcessingEventRow
    : null;

  if (insertError || !inserted) {
    if (errorCode(insertError) === "23505") {
      const { data: raceWinnerData } = await eventTable
        .select("id, processing_status, processing_started_at, processing_attempts")
        .eq("provider", message.provider)
        .eq("provider_message_id", providerMessageId)
        .maybeSingle();
      const raceWinner = raceWinnerData && typeof raceWinnerData === "object"
        ? raceWinnerData as InboundProcessingEventRow
        : null;
      if (raceWinner?.processing_status === "processed") {
        return { event: null, duplicateStatus: "duplicate" };
      }
      return { event: null, duplicateStatus: "in_progress" };
    }
    throw new Error("inbound_event_insert_failed");
  }

  return { event: inserted as EventRow, duplicateStatus: null };
}

type StoredInboundAttachment = {
  status: "stored" | "rejected" | "duplicate";
  documentId: string | null;
  warning: string | null;
};

function hasValue(value: unknown): boolean {
  return value !== null && value !== undefined && value !== ""
    && !(Array.isArray(value) && value.length === 0);
}

function inboundMissingFields(extraction: Record<string, unknown>): string[] {
  const documentType = String(extraction.document_type ?? "unknown");
  const specific = extraction.document_specific_fields && typeof extraction.document_specific_fields === "object"
    ? extraction.document_specific_fields as Record<string, unknown>
    : {};
  const reference = extraction.bill_of_lading_number
    ?? extraction.house_bill_of_lading_number
    ?? extraction.booking_reference
    ?? extraction.shipment_reference
    ?? extraction.tracking_number;
  const required: Record<string, string[]> = {
    bill_of_lading: ["shipper", "consignee", "origin_port", "destination_port"],
    consignment_note: ["shipper", "consignee", "origin_port", "destination_port"],
    delivery_order: ["shipper", "consignee", "origin_port", "destination_port"],
    air_waybill: ["shipper", "consignee", "origin_port", "destination_port"],
    commercial_invoice: ["shipper", "consignee", "declared_value", "declared_currency"],
    packing_list: ["package_count", "gross_weight", "weight_unit"],
    customs_declaration: ["shipper", "consignee", "hs_codes"]
  };
  const requiredSpecific: Record<string, string[]> = {
    credit_note: ["credit_note_number", "original_invoice_number", "credited_total"],
    purchase_order: ["purchase_order_number", "order_date", "supplier_name", "buyer_name"],
    proforma_invoice: ["invoice_number", "invoice_date", "invoice_total"],
    certificate_of_origin: ["certificate_number", "origin_country"],
    arrival_notice: ["arrival_notice_number", "estimated_arrival_date"],
    booking_confirmation: ["booking_confirmation_number"],
    shipping_instruction: ["shipping_instruction_reference"],
    proof_of_delivery: ["proof_of_delivery_reference", "delivery_date", "received_by"]
  };
  const missing: string[] = [];
  if (!hasValue(reference)) missing.push("shipment_reference_or_tracking_number");
  for (const key of required[documentType] ?? []) {
    if (!hasValue(extraction[key])) missing.push(key);
  }
  const subtype = String(specific.document_subtype ?? "");
  for (const key of requiredSpecific[subtype] ?? []) {
    if (!hasValue(specific[key])) missing.push("document_specific_fields." + key);
  }
  if ((documentType === "consignment_note" || documentType === "delivery_order")
    && extraction.package_count == null && extraction.gross_weight == null) {
    missing.push("package_count_or_gross_weight");
  }
  if (Array.isArray(extraction.scanned_page_numbers) && extraction.scanned_page_numbers.length > 0
    && extraction.ocr_status !== "completed") {
    missing.push("scanned_page_ocr_required");
  }
  if (documentType === "unknown") missing.push("document_type_unconfirmed");
  if (extraction.classification_source !== "document_heading") missing.push("document_type_heading_confirmation");
  if (["credit_note", "purchase_order", "proforma_invoice", "certificate_of_origin",
    "arrival_notice", "booking_confirmation", "shipping_instruction", "proof_of_delivery"].includes(subtype)) {
    missing.push("existing_shipment_association_required");
  }
  return [...new Set(missing)];
}

function compareInboundCandidateToShipment(
  extraction: Record<string, unknown>,
  evidence: Record<string, unknown>,
  shipment: Record<string, unknown> | null
): string[] {
  if (!shipment) return [];
  const fields: Array<[string, string, string]> = [
    ["bill_of_lading_number", "bill_of_lading_number", "Bill of Lading number"],
    ["house_bill_of_lading_number", "house_bill_of_lading_number", "House Bill of Lading number"],
    ["booking_reference", "booking_reference", "Booking reference"],
    ["origin_port", "origin_port", "Origin port"],
    ["destination_port", "destination_port", "Destination port"],
    ["gross_weight", "gross_weight", "Gross weight"],
    ["package_count", "package_count", "Package count"],
    ["container_numbers", "container_numbers", "Container numbers"],
    ["declared_value", "declared_value", "Declared value"],
    ["declared_currency", "declared_currency", "Declared currency"],
    ["incoterms", "incoterms", "Incoterms"],
    ["freight_payment_terms", "freight_payment_terms", "Freight payment terms"]
  ];
  const result: string[] = [];
  const normalize = (value: unknown) => Array.isArray(value)
    ? value.map((item) => String(item).replace(/[\s-]/g, "").toUpperCase()).sort().join("|")
    : typeof value === "number"
      ? String(Math.round(value * 10000) / 10000)
      : String(value).trim().replace(/\s+/g, " ").toUpperCase();
  for (const [draftField, shipmentField, label] of fields) {
    const candidate = extraction[draftField];
    const current = shipment[shipmentField];
    if (!hasValue(candidate) || !hasValue(current) || !evidence[draftField]) continue;
    if (normalize(candidate) !== normalize(current)) {
      result.push(label + " differs between the source document and the matched shipment. Inspect the source-line evidence before changing either record.");
    }
  }
  return result;
}

async function storeInboundAttachment(input: {
  admin: ReturnType<typeof createAdminClient>;
  organization: OrganizationRow;
  message: InboundMessage;
  eventId: string;
  matchedShipmentId: string | null;
  matchedShipment: Record<string, unknown> | null;
  attachment: NormalizedInboundAttachment;
}): Promise<StoredInboundAttachment> {
  const { admin, organization, message, eventId, matchedShipmentId, attachment } = input;
  const validation = validateInboundPdf(attachment.fileName, attachment.contentType, attachment.bytes);
  if (!validation.valid) return { status: "rejected", documentId: null, warning: validation.reason };

  const attachmentId = attachment.providerAttachmentId.slice(0, 255);
  const sha256 = createHash("sha256").update(attachment.bytes).digest("hex");
  const { data: previous, error: previousError } = await admin
    .from("inbound_email_attachments")
    .select("id, status, document_id")
    .eq("email_event_id", eventId)
    .eq("provider_attachment_id", attachmentId)
    .maybeSingle();
  if (previousError) throw new Error("inbound_attachment_lookup_failed");
  if (previous?.status === "stored") {
    return { status: "duplicate", documentId: previous.document_id ?? null, warning: null };
  }

  const storagePath = organization.id + "/inbound/" + eventId + "/" + sha256 + ".pdf";
  const { error: storageError } = await admin.storage
    .from("shipment-documents")
    .upload(storagePath, attachment.bytes, {
      contentType: "application/pdf",
      cacheControl: "3600",
      upsert: true
    });
  if (storageError) throw new Error("inbound_attachment_storage_failed");

  let documentId: string | null = null;
  const { data: existingDocument, error: documentReadError } = await admin
    .from("documents")
    .select("id, processing_status, extracted_data")
    .eq("storage_path", storagePath)
    .maybeSingle();
  if (documentReadError) throw new Error("inbound_document_lookup_failed");

  if (existingDocument) {
    documentId = existingDocument.id;
  } else {
    const sourceName = attachment.archivePath
      ? (attachment.archiveName ?? "email-archive.zip") + " :: " + attachment.archivePath
      : validation.fileName;
    const { data: insertedDocument, error: documentInsertError } = await admin
      .from("documents")
      .insert({
        organization_id: organization.id,
        shipment_id: matchedShipmentId,
        document_type: "unknown",
        processing_status: "processing",
        file_name: validation.fileName,
        content_type: "application/pdf",
        file_size: attachment.bytes.length,
        sha256,
        storage_path: storagePath,
        extracted_data: null,
        missing_fields: [],
        field_evidence: {},
        extraction_review_status: "pending",
        uploaded_by: null,
        source_email_message_id: message.messageIdHeader ?? message.providerMessageId,
        source_email_attachment_name: sourceName.slice(0, 250)
      })
      .select("id")
      .single();
    if (documentInsertError || !insertedDocument) throw new Error("inbound_document_insert_failed");
    documentId = insertedDocument.id;
  }

  if (!documentId) throw new Error("inbound_document_id_missing");
  if (existingDocument?.extracted_data) {
    const { error: ledgerError } = await admin.from("inbound_email_attachments").upsert({
      organization_id: organization.id, email_event_id: eventId,
      provider_attachment_id: attachmentId, file_name: validation.fileName,
      content_type: "application/pdf", file_size: attachment.bytes.length,
      storage_path: storagePath, sha256, document_id: documentId, status: "stored"
    }, { onConflict: "email_event_id,provider_attachment_id" });
    if (ledgerError) throw new Error("inbound_attachment_ledger_failed");
    return { status: "duplicate", documentId, warning: null };
  }

  let warning: string | null = null;
  try {
    const parsed = await parseFreightPdfDeterministically(new Uint8Array(attachment.bytes), validation.fileName);
    const extraction = {
      ...parsed.extraction,
      trade_terms: parsed.extraction.incoterms ?? null
    } as unknown as Record<string, unknown>;
    const fieldEvidence = Object.fromEntries(Object.entries(parsed.fieldEvidence).map(([field, evidence]) => [
      field, { ...evidence, source_document_id: documentId }
    ]));
    const missing = inboundMissingFields(extraction);
    if (parsed.invalidContainerNumbers.length > 0) missing.push("container_numbers_invalid_check_digit");
    if (extraction.gross_weight !== null && extraction.net_weight !== null
      && Number(extraction.net_weight) > Number(extraction.gross_weight)) {
      missing.push("net_weight_exceeds_gross_weight");
    }
    const discrepancies = compareInboundCandidateToShipment(extraction, fieldEvidence, input.matchedShipment);
    const allWarnings = [...parsed.warnings, ...discrepancies];
    const processingStatus = missing.length === 0 && allWarnings.length === 0 ? "processed" : "needs_review";
    warning = allWarnings.length ? allWarnings.join(" ").slice(0, 1000) : null;

    const { error: finalizeError } = await dynamicRpc(admin, "finalize_kyrqen_inbound_document", {
      p_document_id: documentId,
      p_organization_id: organization.id,
      p_document_type: String(extraction.document_type ?? "unknown"),
      p_processing_status: processingStatus,
      p_extracted_data: extraction,
      p_field_evidence: fieldEvidence,
      p_missing_fields: [...new Set(missing)],
      p_processing_error: warning
    });
    if (finalizeError) throw new Error("inbound_draft_finalization_failed:" + (finalizeError.code ?? "unknown"));
  } catch (error) {
    warning = error instanceof Error ? error.message : "deterministic_extraction_failed";
    const { error: failedStateError } = await admin.from("documents")
      .update({
        processing_status: "failed",
        processing_error: "Automatic deterministic extraction could not be completed. The private original source remains available for authorized manual review."
      })
      .eq("id", documentId)
      .eq("organization_id", organization.id)
      .eq("extraction_review_status", "pending");
    if (failedStateError) throw new Error("inbound_failure_state_write_failed");
  }

  const { error: ledgerError } = await admin.from("inbound_email_attachments").upsert({
    organization_id: organization.id, email_event_id: eventId,
    provider_attachment_id: attachmentId, file_name: validation.fileName,
    content_type: "application/pdf", file_size: attachment.bytes.length,
    storage_path: storagePath, sha256, document_id: documentId, status: "stored"
  }, { onConflict: "email_event_id,provider_attachment_id" });
  if (ledgerError) throw new Error("inbound_attachment_ledger_failed");

  return { status: "stored", documentId, warning };
}

async function processOrganizationMessage(
  admin: ReturnType<typeof createAdminClient>,
  organization: OrganizationRow,
  message: InboundMessage
): Promise<OrganizationIngestionResult> {
  const match = await resolveMatchedShipment(admin, organization.id, message);
  const claim = await claimInboundEvent(admin, message, organization, match);
  if (!claim.event) {
    return {
      organizationId: organization.id, eventId: null,
      status: claim.duplicateStatus ?? "in_progress",
      matchStatus: match.status, matchedShipmentId: match.shipmentId,
      acceptedDocuments: 0, rejectedAttachments: 0,
      retryableError: claim.duplicateStatus === "in_progress"
    };
  }

  const failures: string[] = [];
  const reviewNotes: string[] = [];
  const documentIds = new Set<string>();
  let acceptedDocuments = 0;
  let rejectedAttachments = 0;

  try {
    let matchedShipment: Record<string, unknown> | null = null;
    let recipientUserId: string | null = null;
    if (match.shipmentId) {
      const assignmentResult = await dynamicTable(admin, "shipment_operator_assignments")
        .select("assigned_user_id")
        .eq("organization_id", organization.id)
        .eq("shipment_id", match.shipmentId)
        .maybeSingle();
      if (assignmentResult.error) throw new Error("shipment_operator_assignment_lookup_failed");
      const assignment = assignmentResult.data && typeof assignmentResult.data === "object"
        ? assignmentResult.data as Record<string, unknown>
        : {};
      recipientUserId = typeof assignment.assigned_user_id === "string" ? assignment.assigned_user_id : null;

      const { data: shipment, error: shipmentError } = await admin
        .from("shipments")
        .select("id, bill_of_lading_number, house_bill_of_lading_number, booking_reference, origin_port, destination_port, gross_weight, package_count, container_numbers, declared_value, declared_currency, incoterms, freight_payment_terms")
        .eq("organization_id", organization.id)
        .eq("id", match.shipmentId)
        .maybeSingle();
      if (shipmentError) throw new Error("matched_shipment_snapshot_failed");
      matchedShipment = shipment as Record<string, unknown> | null;
    }

    const pdfAttachments: NormalizedInboundAttachment[] = [];
    for (const attachment of message.attachments) {
      const type = attachment.contentType.split(";")[0].trim().toLowerCase();
      const looksZip = /\.zip$/i.test(attachment.fileName)
        || type === "application/zip" || type === "application/x-zip-compressed";
      if (!looksZip) {
        pdfAttachments.push(attachment);
        continue;
      }
      const validation = validateInboundZip(attachment.fileName, attachment.contentType, attachment.bytes);
      if (!validation.valid) {
        rejectedAttachments += 1;
        continue;
      }
      try {
        const expanded = extractInboundPdfZip(attachment.bytes);
        rejectedAttachments += expanded.ignoredFiles;
        for (const entry of expanded.pdfs.slice(0, MAX_INBOUND_PACKET_PDFS)) {
          const digest = createHash("sha256").update(entry.bytes).digest("hex").slice(0, 12);
          pdfAttachments.push({
            providerAttachmentId: (attachment.providerAttachmentId.slice(0, 130) + ":zip:" + entry.entryIndex + ":" + digest).slice(0, 255),
            fileName: entry.fileName,
            contentType: "application/pdf",
            bytes: entry.bytes,
            archiveName: attachment.fileName.replace(/\\/g, "/").split("/").pop() ?? "packet.zip",
            archivePath: entry.archivePath
          });
        }
      } catch (error) {
        failures.push(error instanceof Error ? error.message : "zip_unpack_failed");
        rejectedAttachments += 1;
      }
    }

    for (const attachment of pdfAttachments) {
      try {
        const result = await storeInboundAttachment({
          admin, organization, message,
          eventId: claim.event.id,
          matchedShipmentId: match.shipmentId,
          matchedShipment,
          attachment
        });
        if (result.status === "stored" || result.status === "duplicate") {
          acceptedDocuments += 1;
          if (result.documentId) documentIds.add(result.documentId);
        } else {
          rejectedAttachments += 1;
        }
        if (result.warning && reviewNotes.length < 10) reviewNotes.push(result.warning);
      } catch (error) {
        failures.push(error instanceof Error ? error.message : "attachment_processing_failed");
        rejectedAttachments += 1;
      }
    }

    const status = failures.length > 0
      ? (acceptedDocuments > 0 ? "partial" : "failed")
      : (rejectedAttachments > 0 ? (acceptedDocuments > 0 ? "partial" : "failed") : "processed");
    const errorSummary = failures.length
      ? failures.slice(0, 5).join(", ").slice(0, 500)
      : rejectedAttachments > 0 ? "One or more attachments were not accepted as valid PDF or ZIP source documents." : null;

    const routeSummary = match.status === "matched"
      ? "The explicit shipment reference matched one existing shipment. Source documents remain pending review."
      : match.status === "ambiguous"
        ? "The supplied reference matched more than one shipment. No shipment was selected automatically."
        : "No unique shipment reference was confirmed. Source documents require operator matching.";
    const body = [
      "Received " + acceptedDocuments + " PDF draft(s) from " + (message.sender ?? "an external sender") + ".",
      routeSummary,
      "All extracted fields remain source candidates. No live shipment values were changed.",
      reviewNotes.some((note) => note.includes("required_not_configured") || note.includes("OCR"))
        ? "Scanned pages require browser-local OCR and visual inspection before approval."
        : null,
      errorSummary
    ].filter(Boolean).join(" ").slice(0, 2000);

    const notificationType = status === "processed" ? "inbound_packet_received" : "inbound_packet_partial";
    const { error: notificationError } = await dynamicTable(admin, "organization_notifications").upsert({
      organization_id: organization.id,
      inbound_email_event_id: claim.event.id,
      notification_type: notificationType,
      recipient_user_id: recipientUserId,
      title: status === "processed" ? "New inbound freight packet" : "Inbound packet needs attention",
      body,
      document_ids: [...documentIds]
    }, { onConflict: "organization_id,inbound_email_event_id,notification_type", ignoreDuplicates: true });
    if (notificationError) throw new Error("inbound_notification_write_failed");

    const { error: updateError } = await admin.from("inbound_email_events").update({
      processing_status: status,
      processing_started_at: null,
      processing_error: errorSummary,
      processed_at: new Date().toISOString()
    }).eq("id", claim.event.id);
    if (updateError) throw new Error("inbound_event_update_failed");

    return {
      organizationId: organization.id, eventId: claim.event.id, status,
      matchStatus: match.status, matchedShipmentId: match.shipmentId,
      acceptedDocuments, rejectedAttachments,
      retryableError: failures.length > 0
    };
  } catch (error) {
    await admin.from("inbound_email_events").update({
      processing_status: "failed",
      processing_started_at: null,
      processing_error: error instanceof Error ? error.message.slice(0, 500) : "inbound_processing_failed",
      processed_at: new Date().toISOString()
    }).eq("id", claim.event.id);
    throw error;
  }
}

export async function ingestInboundMessage(
  message: InboundMessage,
  additionalAliasCandidates: string[] = []
): Promise<OrganizationIngestionResult[]> {
  const admin = createAdminClient();
  const aliasCandidates = new Set<string>(additionalAliasCandidates.map((value) => value.toLowerCase()));
  const slugCandidates = new Set<string>();
  const inboundDomain = process.env.KYRQEN_INBOUND_DOMAIN ?? "";

  for (const recipient of message.recipients) {
    for (const alias of extractInboxAliasCandidates(recipient)) aliasCandidates.add(alias);
    for (const slug of extractTenantSlugCandidates(recipient, inboundDomain)) slugCandidates.add(slug);
  }

  const aliases = [...aliasCandidates].filter((value) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value));
  const slugs = [...slugCandidates].filter((value) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value));
  if (aliases.length === 0 && slugs.length === 0) return [];

  const [aliasResult, slugResult] = await Promise.all([
    aliases.length
      ? admin.from("organizations").select("id, name, slug, inbound_email_alias").in("inbound_email_alias", aliases)
      : Promise.resolve({ data: [], error: null }),
    slugs.length
      ? admin.from("organizations").select("id, name, slug, inbound_email_alias").in("slug", slugs)
      : Promise.resolve({ data: [], error: null })
  ]);
  if (aliasResult.error || slugResult.error) throw new Error("inbound_organization_lookup_failed");

  const uniqueOrganizations = new Map<string, OrganizationRow>();
  for (const organization of [...(aliasResult.data ?? []), ...(slugResult.data ?? [])] as OrganizationRow[]) {
    uniqueOrganizations.set(organization.id, organization);
  }

  const results: OrganizationIngestionResult[] = [];
  for (const organization of uniqueOrganizations.values()) {
    results.push(await processOrganizationMessage(admin, organization, message));
  }
  return results;
}

export function normalizeProviderAttachment(
  providerAttachmentId: string,
  fileName: string,
  contentType: string,
  bytes: Buffer
): NormalizedInboundAttachment {
  return { providerAttachmentId, fileName, contentType, bytes };
}

