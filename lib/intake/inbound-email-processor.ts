import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  classifyShipmentMatch,
  extractInboxAliasCandidates,
  parseExplicitShipmentReference,
  validateInboundPdf,
  type InboundMatchStatus,
  type NormalizedInboundAttachment
} from "./inbound-email";

export type InboundProvider = "postmark" | "resend";

export type InboundMessage = {
  provider: InboundProvider;
  providerMessageId: string;
  messageIdHeader: string | null;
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
  inbound_email_alias: string;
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

async function resolveMatchedShipment(
  admin: ReturnType<typeof createAdminClient>,
  organizationId: string,
  subject: string | null
): Promise<{ shipmentId: string | null; status: InboundMatchStatus }> {
  const reference = parseExplicitShipmentReference(subject);
  if (!reference) return { shipmentId: null, status: "unmatched" };

  const [byReference, byTracking, byBillOfLading, byHouseBill, byBooking, byAirWaybill] = await Promise.all([
    admin.from("shipments").select("id").eq("organization_id", organizationId).eq("reference", reference).limit(5),
    admin.from("shipments").select("id").eq("organization_id", organizationId).eq("tracking_number", reference).limit(5),
    admin.from("shipments").select("id").eq("organization_id", organizationId).eq("bill_of_lading_number", reference).limit(5),
    admin.from("shipments").select("id").eq("organization_id", organizationId).eq("house_bill_of_lading_number", reference).limit(5),
    admin.from("shipments").select("id").eq("organization_id", organizationId).eq("booking_reference", reference).limit(5),
    admin.from("shipments").select("id").eq("organization_id", organizationId).eq("air_waybill_number", reference).limit(5)
  ]);

  const results = [byReference, byTracking, byBillOfLading, byHouseBill, byBooking, byAirWaybill];
  if (results.some((result) => result.error)) {
    throw new Error("shipment_match_query_failed");
  }

  const shipmentIds = new Set<string>();
  for (const result of results) {
    for (const shipment of result.data ?? []) shipmentIds.add(shipment.id);
  }

  const status = classifyShipmentMatch(shipmentIds.size);
  return {
    shipmentId: status === "matched" ? [...shipmentIds][0] : null,
    status
  };
}

function providerEventKey(providerMessageId: string, organizationId: string): string {
  return providerMessageId.slice(0, 220) + ":" + organizationId;
}

async function claimInboundEvent(
  admin: ReturnType<typeof createAdminClient>,
  message: InboundMessage,
  organization: OrganizationRow,
  matchedShipmentId: string | null,
  matchStatus: InboundMatchStatus
): Promise<{ event: EventRow | null; duplicateStatus: "duplicate" | "in_progress" | null }> {
  const providerMessageId = providerEventKey(message.providerMessageId, organization.id);
  const receivedAt = normalizeReceivedAt(message.receivedAt);

  const { data: existing, error: readError } = await admin
    .from("inbound_email_events")
    .select("id, processing_status, processing_started_at, processing_attempts")
    .eq("provider", message.provider)
    .eq("provider_message_id", providerMessageId)
    .maybeSingle();

  if (readError) throw new Error("inbound_event_lookup_failed");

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

    let reclaimQuery = admin
      .from("inbound_email_events")
      .update({
        processing_status: "processing",
        processing_started_at: new Date().toISOString(),
        processing_attempts: (existing.processing_attempts ?? 0) + 1,
        processing_error: null,
        processed_at: null,
        matched_shipment_id: matchedShipmentId,
        match_status: matchStatus,
        attachments_count: message.attachmentCount,
        sender: message.sender,
        subject: message.subject,
        received_at: receivedAt
      })
      .eq("id", existing.id)
      .eq("processing_status", existing.processing_status);

    reclaimQuery = existing.processing_started_at
      ? reclaimQuery.eq("processing_started_at", existing.processing_started_at)
      : reclaimQuery.is("processing_started_at", null);

    const { data: reclaimed, error: reclaimError } = await reclaimQuery
      .select("id, processing_status, processing_started_at, processing_attempts")
      .maybeSingle();

    if (reclaimError) throw new Error("inbound_event_reclaim_failed");
    if (!reclaimed) return { event: null, duplicateStatus: "in_progress" };
    return { event: reclaimed as EventRow, duplicateStatus: null };
  }

  const { data: inserted, error: insertError } = await admin
    .from("inbound_email_events")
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
      match_status: matchStatus,
      matched_shipment_id: matchedShipmentId
    })
    .select("id, processing_status, processing_started_at, processing_attempts")
    .single();

  if (insertError || !inserted) {
    if (errorCode(insertError) === "23505") {
      const { data: raceWinner } = await admin
        .from("inbound_email_events")
        .select("id, processing_status, processing_started_at, processing_attempts")
        .eq("provider", message.provider)
        .eq("provider_message_id", providerMessageId)
        .maybeSingle();
      if (raceWinner?.processing_status === "processed") {
        return { event: null, duplicateStatus: "duplicate" };
      }
      return { event: null, duplicateStatus: "in_progress" };
    }
    throw new Error("inbound_event_insert_failed");
  }

  return { event: inserted as EventRow, duplicateStatus: null };
}

async function storeInboundAttachment(input: {
  admin: ReturnType<typeof createAdminClient>;
  organization: OrganizationRow;
  message: InboundMessage;
  eventId: string;
  matchedShipmentId: string | null;
  attachment: NormalizedInboundAttachment;
}): Promise<"stored" | "rejected" | "duplicate"> {
  const { admin, organization, message, eventId, matchedShipmentId, attachment } = input;

  const validation = validateInboundPdf(
    attachment.fileName,
    attachment.contentType,
    attachment.bytes
  );
  if (!validation.valid) return "rejected";

  const attachmentId = attachment.providerAttachmentId.slice(0, 255);
  const sha256 = createHash("sha256").update(attachment.bytes).digest("hex");

  const { data: previous, error: previousError } = await admin
    .from("inbound_email_attachments")
    .select("id, status")
    .eq("email_event_id", eventId)
    .eq("provider_attachment_id", attachmentId)
    .maybeSingle();

  if (previousError) throw new Error("inbound_attachment_lookup_failed");
  if (previous?.status === "stored") return "duplicate";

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
    .select("id")
    .eq("storage_path", storagePath)
    .maybeSingle();

  if (documentReadError) throw new Error("inbound_document_lookup_failed");

  if (existingDocument) {
    documentId = existingDocument.id;
  } else {
    const { data: insertedDocument, error: documentInsertError } = await admin
      .from("documents")
      .insert({
        organization_id: organization.id,
        shipment_id: matchedShipmentId,
        document_type: "unknown",
        processing_status: "uploaded",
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
        source_email_attachment_name: validation.fileName
      })
      .select("id")
      .single();

    if (documentInsertError || !insertedDocument) {
      throw new Error("inbound_document_insert_failed");
    }
    documentId = insertedDocument.id;
  }

  const { error: ledgerError } = await admin
    .from("inbound_email_attachments")
    .upsert({
      organization_id: organization.id,
      email_event_id: eventId,
      provider_attachment_id: attachmentId,
      file_name: validation.fileName,
      content_type: "application/pdf",
      file_size: attachment.bytes.length,
      storage_path: storagePath,
      sha256,
      document_id: documentId,
      status: "stored"
    }, { onConflict: "email_event_id,provider_attachment_id" });

  if (ledgerError) throw new Error("inbound_attachment_ledger_failed");
  return "stored";
}

async function processOrganizationMessage(
  admin: ReturnType<typeof createAdminClient>,
  organization: OrganizationRow,
  message: InboundMessage
): Promise<OrganizationIngestionResult> {
  const match = await resolveMatchedShipment(admin, organization.id, message.subject);
  const claim = await claimInboundEvent(admin, message, organization, match.shipmentId, match.status);

  if (!claim.event) {
    return {
      organizationId: organization.id,
      eventId: null,
      status: claim.duplicateStatus ?? "in_progress",
      matchStatus: match.status,
      matchedShipmentId: match.shipmentId,
      acceptedDocuments: 0,
      rejectedAttachments: 0,
      retryableError: false
    };
  }

  const failures: string[] = [];
  let acceptedDocuments = 0;
  let rejectedAttachments = 0;

  try {
    for (const attachment of message.attachments) {
      try {
        const result = await storeInboundAttachment({
          admin,
          organization,
          message,
          eventId: claim.event.id,
          matchedShipmentId: match.shipmentId,
          attachment
        });
        if (result === "stored" || result === "duplicate") acceptedDocuments += 1;
        if (result === "rejected") rejectedAttachments += 1;
      } catch (error) {
        failures.push(error instanceof Error ? error.message : "attachment_processing_failed");
        rejectedAttachments += 1;
      }
    }

    const status = failures.length > 0
      ? (acceptedDocuments > 0 ? "partial" : "failed")
      : (rejectedAttachments > 0 ? (acceptedDocuments > 0 ? "partial" : "failed") : "processed");

    const errorSummary = failures.length > 0
      ? failures.slice(0, 5).join(", ").slice(0, 500)
      : (rejectedAttachments > 0 ? "One or more attachments were not accepted as PDF source documents." : null);

    const { error: updateError } = await admin
      .from("inbound_email_events")
      .update({
        processing_status: status,
        processing_started_at: null,
        processing_error: errorSummary,
        processed_at: new Date().toISOString()
      })
      .eq("id", claim.event.id);

    if (updateError) throw new Error("inbound_event_update_failed");

    // Notify workspace operators after source documents have been registered
    // as unverified drafts. The notification is idempotent per inbound event
    // and never approves or creates a live shipment.
    if (acceptedDocuments > 0) {
      const { data: attachmentRows, error: attachmentReadError } = await admin
        .from("inbound_email_attachments")
        .select("document_id")
        .eq("organization_id", organization.id)
        .eq("email_event_id", claim.event.id)
        .eq("status", "stored");

      if (attachmentReadError) {
        console.error("[Kyrqen] Inbound alert document lookup failed:", attachmentReadError.code);
      } else {
        const documentIds = [...new Set((attachmentRows ?? [])
          .map((row) => row.document_id)
          .filter((value): value is string => typeof value === "string"))];
        const notificationType = status === "processed"
          ? "inbound_packet_received"
          : "inbound_packet_partial";
        const subject = (message.subject ?? "No subject").replace(/[\\r\\n]+/g, " ").slice(0, 180);
        const sender = (message.sender ?? "Unknown sender").replace(/[\\r\\n]+/g, " ").slice(0, 180);
        const { error: notificationError } = await admin
          .from("organization_notifications")
          .upsert({
            organization_id: organization.id,
            inbound_email_event_id: claim.event.id,
            notification_type: notificationType,
            title: status === "processed" ? "New document packet received" : "Document packet received with issues",
            body: sender + " · " + subject + " · " + acceptedDocuments + " document(s) stored as unverified drafts.",
            document_ids: documentIds
          }, {
            onConflict: "organization_id,inbound_email_event_id,notification_type",
            ignoreDuplicates: true
          });

        if (notificationError) {
          console.error("[Kyrqen] Inbound operator notification failed:", notificationError.code);
        }
      }
    }

    return {
      organizationId: organization.id,
      eventId: claim.event.id,
      status,
      matchStatus: match.status,
      matchedShipmentId: match.shipmentId,
      acceptedDocuments,
      rejectedAttachments,
      retryableError: failures.length > 0
    };
  } catch (error) {
    await admin
      .from("inbound_email_events")
      .update({
        processing_status: "failed",
        processing_started_at: null,
        processing_error: error instanceof Error ? error.message.slice(0, 500) : "inbound_processing_failed",
        processed_at: new Date().toISOString()
      })
      .eq("id", claim.event.id);
    throw error;
  }
}

export async function ingestInboundMessage(
  message: InboundMessage,
  additionalAliasCandidates: string[] = []
): Promise<OrganizationIngestionResult[]> {
  const admin = createAdminClient();
  const aliasCandidates = new Set<string>(additionalAliasCandidates.map((value) => value.toLowerCase()));

  for (const recipient of message.recipients) {
    for (const alias of extractInboxAliasCandidates(recipient)) aliasCandidates.add(alias);
  }

  const aliases = [...aliasCandidates].filter((value) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value));
  if (aliases.length === 0) return [];

  const { data: organizations, error } = await admin
    .from("organizations")
    .select("id, name, inbound_email_alias")
    .in("inbound_email_alias", aliases);

  if (error) throw new Error("inbound_organization_lookup_failed");
  const uniqueOrganizations = new Map<string, OrganizationRow>();
  for (const organization of (organizations ?? []) as OrganizationRow[]) {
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

