"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { runShipmentDiscrepancyAudit } from "@/lib/compliance/discrepancyEngine";
import { compareShipmentPacket, type ExtractedDoc } from "@/src/lib/freight-validation";
import { validateIso6346Container } from "@/src/lib/freight-validation";
import type { Json } from "@/types/database.types";
import { dynamicTable } from "@/lib/supabase/dynamic";
import { evaluateSopRules, sopWarningsAcknowledgementFingerprint, type SopRule } from "@/lib/compliance/sopRules";

function makeSlug(name: string) {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);

  const suffix = randomUUID().replace(/-/g, "").slice(0, 6);
  return (base || "workspace") + "-" + suffix;
}

export async function createOrganizationAction(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 150) {
    redirect("/dashboard?error=organization-name");
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { error } = await supabase.from("organizations").insert({
    name,
    slug: makeSlug(name),
    created_by: authData.user.id
  });

  if (error) {
    console.error("Organization creation failed:", error.code);
    redirect("/dashboard?error=organization-create");
  }

  // The database trigger assigns the creator the owner role atomically.
  revalidatePath("/dashboard");
  redirect("/dashboard");
}



const DOCUMENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function refreshShipmentDiscrepancies(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  shipmentId: string,
  userId: string
): Promise<boolean> {
  const { data: linkedDocuments, error: documentsError } = await supabase
    .from("documents")
    .select("id, document_type, extracted_data")
    .eq("organization_id", organizationId)
    .eq("shipment_id", shipmentId);

  if (documentsError) {
    console.error("[Kyrqen] Discrepancy source query failed:", documentsError.code);
    return false;
  }

  const findings = runShipmentDiscrepancyAudit(
    (linkedDocuments ?? []).map((document) => ({
      id: document.id,
      document_type: document.document_type,
      extracted_data: document.extracted_data && typeof document.extracted_data === "object"
        ? document.extracted_data as Record<string, unknown>
        : null
    }))
  );

  const desiredKeys = new Set(findings.map((finding) => finding.rule_code + ":" + finding.field_key));
  const { data: openFindings, error: openError } = await supabase
    .from("shipment_discrepancies")
    .select("id, rule_code, field_key")
    .eq("organization_id", organizationId)
    .eq("shipment_id", shipmentId)
    .eq("status", "open");

  if (openError) {
    console.error("[Kyrqen] Existing discrepancy query failed:", openError.code);
    return false;
  }

  const staleIds = (openFindings ?? [])
    .filter((finding) => !desiredKeys.has(finding.rule_code + ":" + finding.field_key))
    .map((finding) => finding.id);

  if (staleIds.length > 0) {
    const now = new Date().toISOString();
    const { error: resolveError } = await supabase
      .from("shipment_discrepancies")
      .update({
        status: "resolved",
        resolved_by: userId,
        resolved_at: now,
        updated_at: now
      })
      .eq("organization_id", organizationId)
      .eq("shipment_id", shipmentId)
      .in("id", staleIds);

    if (resolveError) {
      console.error("[Kyrqen] Stale discrepancy update failed:", resolveError.code);
      return false;
    }
  }

  if (findings.length > 0) {
    const now = new Date().toISOString();
    const rows = findings.map((finding) => ({
      organization_id: organizationId,
      shipment_id: shipmentId,
      rule_code: finding.rule_code,
      field_key: finding.field_key,
      severity: finding.severity,
      status: "open",
      title: finding.title,
      description: finding.description,
      observed_values: finding.observed_values as Json,
      source_document_ids: finding.source_document_ids,
      created_by: userId,
      resolved_by: null,
      resolved_at: null,
      updated_at: now
    }));

    const { error: upsertError } = await supabase
      .from("shipment_discrepancies")
      .upsert(rows, {
        onConflict: "organization_id,shipment_id,rule_code,field_key"
      });

    if (upsertError) {
      console.error("[Kyrqen] Discrepancy upsert failed:", upsertError.code);
      return false;
    }
  }

  return true;
}

function reviewReturnPath(formData: FormData): string {
  const candidate = String(formData.get("returnTo") ?? "");
  if (candidate === "/workspace/queue" || candidate === "/dashboard") return candidate;
  if (/^\/workspace\/review\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate)) {
    return candidate;
  }
  if (/^\/workspace\/shipments\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate)) {
    return candidate;
  }
  return "/dashboard";
}

type DraftPreflightResult = "ready" | "blocked" | "unavailable";

function extractionObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

async function preflightDraftApproval(
  supabase: Awaited<ReturnType<typeof createClient>>,
  documentId: string
): Promise<DraftPreflightResult> {
  const { data: document, error: documentError } = await supabase
    .from("documents")
    .select("id, organization_id, shipment_id, document_type, extraction_review_status, extracted_data")
    .eq("id", documentId)
    .maybeSingle();

  if (documentError || !document) return "unavailable";
  if (document.extraction_review_status === "approved") return "ready";

  const extraction = extractionObject(document.extracted_data);
  const reference = [
    extraction.primary_reference_number,
    extraction.bill_of_lading_number,
    extraction.house_bill_of_lading_number,
    extraction.booking_reference,
    extraction.shipment_reference
  ].find((value) => typeof value === "string" && value.trim().length > 0);
  const tracking = typeof extraction.tracking_number === "string" && extraction.tracking_number.trim()
    ? extraction.tracking_number.trim()
    : null;
  const containerNumbers = Array.isArray(extraction.container_numbers)
    ? extraction.container_numbers.filter((value): value is string => typeof value === "string")
    : [];

  const [referenceMatch, trackingMatch, containerMatch] = await Promise.all([
    typeof reference === "string"
      ? supabase.from("shipments").select("id")
          .eq("organization_id", document.organization_id)
          .eq("reference", reference.trim()).limit(3)
      : Promise.resolve({ data: [], error: null }),
    tracking
      ? supabase.from("shipments").select("id")
          .eq("organization_id", document.organization_id)
          .eq("tracking_number", tracking).limit(3)
      : Promise.resolve({ data: [], error: null }),
    containerNumbers.length
      ? supabase.from("shipments").select("id")
          .eq("organization_id", document.organization_id)
          .overlaps("container_numbers", containerNumbers).limit(3)
      : Promise.resolve({ data: [], error: null })
  ]);

  if (referenceMatch.error || trackingMatch.error || containerMatch.error) return "unavailable";

  const candidates = new Set([
    ...(document.shipment_id ? [document.shipment_id] : []),
    ...(referenceMatch.data ?? []).map((row) => row.id),
    ...(trackingMatch.data ?? []).map((row) => row.id),
    ...(containerMatch.data ?? []).map((row) => row.id)
  ]);
  if (candidates.size > 1) return "blocked";

  const matchedShipmentId = candidates.size === 1 ? [...candidates][0] : null;
  const [linkedDocumentsResult, pendingDocumentsResult] = await Promise.all([
    matchedShipmentId
      ? supabase.from("documents")
          .select("id, document_type, extracted_data")
          .eq("organization_id", document.organization_id)
          .eq("shipment_id", matchedShipmentId)
          .neq("id", document.id)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("documents")
      .select("id, document_type, extracted_data")
      .eq("organization_id", document.organization_id)
      .is("shipment_id", null)
      .eq("extraction_review_status", "pending")
      .neq("id", document.id)
      .limit(40)
  ]);

  if (linkedDocumentsResult.error || pendingDocumentsResult.error) return "unavailable";

  const normalized = (value: unknown) => typeof value === "string"
    ? value.trim().toUpperCase().replace(/[\\s-]+/g, "")
    : "";
  const referenceKeys = new Set([
    extraction.primary_reference_number,
    extraction.bill_of_lading_number,
    extraction.house_bill_of_lading_number,
    extraction.shipment_reference,
    extraction.tracking_number,
    extraction.booking_reference
  ].map(normalized).filter(Boolean));
  const containerKeys = new Set(
    (Array.isArray(extraction.container_numbers) ? extraction.container_numbers : [])
      .map(normalized)
      .filter(Boolean)
  );
  const samePacket = (value: unknown) => {
    const candidate = extractionObject(value);
    const refs = [
      candidate.primary_reference_number,
      candidate.bill_of_lading_number,
      candidate.house_bill_of_lading_number,
      candidate.shipment_reference,
      candidate.tracking_number,
      candidate.booking_reference
    ].map(normalized);
    if (refs.some((item) => item && referenceKeys.has(item))) return true;
    const candidateContainers = Array.isArray(candidate.container_numbers)
      ? candidate.container_numbers.map(normalized)
      : [];
    return candidateContainers.some((item) => item && containerKeys.has(item));
  };
  const samePacketDocuments = (pendingDocumentsResult.data ?? []).filter((item) => samePacket(item.extracted_data));
  const siblingHasInvalidContainer = samePacketDocuments.some((item) => {
    if (item.id === document.id) return false;
    const siblingExtraction = extractionObject(item.extracted_data);
    const identifiers = Array.isArray(siblingExtraction.container_numbers)
      ? siblingExtraction.container_numbers.filter((value): value is string => typeof value === "string")
      : [];
    return identifiers.some((value) => !validateIso6346Container(value).valid);
  });
  if (siblingHasInvalidContainer) return "blocked";

  const auditDocuments = [
    ...(linkedDocumentsResult.data ?? []).map((item) => ({
      id: item.id,
      document_type: item.document_type,
      extracted_data: extractionObject(item.extracted_data)
    })),
    ...samePacketDocuments.map((item) => ({
      id: item.id,
      document_type: item.document_type,
      extracted_data: extractionObject(item.extracted_data)
    })),
    {
      id: document.id,
      document_type: document.document_type,
      extracted_data: extraction
    }
  ];
  const findings = runShipmentDiscrepancyAudit(auditDocuments);
  const packetDocuments: ExtractedDoc[] = auditDocuments.map((item) => ({
    id: item.id,
    documentType: item.document_type,
    ...extractionObject(item.extracted_data)
  }));
  const billOfLading = packetDocuments.find((item) => item.documentType === "bill_of_lading");
  const invoice = packetDocuments.find((item) => item.documentType === "commercial_invoice");
  const packingList = packetDocuments.find((item) => item.documentType === "packing_list");
  const packetFindings = compareShipmentPacket(billOfLading ?? {}, invoice, packingList);

  return findings.some((finding) => finding.severity === "critical_review")
    || packetFindings.some((finding) => finding.severity === "critical")
    ? "blocked"
    : "ready";
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseJsonObjectInput(raw: FormDataEntryValue | null): Record<string, unknown> | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isJsonObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function persistDraftValues(
  supabase: Awaited<ReturnType<typeof createClient>>,
  documentId: string,
  nextExtraction: Record<string, unknown>,
  requestedMissingFields: string[] | null,
  actorId: string
): Promise<{ ok: true } | { ok: false; errorCode: string }> {
  const { data: document, error: fetchError } = await supabase
    .from("documents")
    .select("id, organization_id, document_type, shipment_id, extraction_review_status, extracted_data, field_evidence, missing_fields")
    .eq("id", documentId)
    .maybeSingle();

  if (fetchError || !document) return { ok: false, errorCode: fetchError?.code ?? "P0002" };
  if (document.shipment_id || document.extraction_review_status !== "pending") {
    return { ok: false, errorCode: "55000" };
  }

  const previousExtraction = isJsonObject(document.extracted_data) ? document.extracted_data : {};
  const previousEvidence = isJsonObject(document.field_evidence) ? document.field_evidence : {};
  const nextEvidence: Record<string, unknown> = { ...previousEvidence };

  for (const [fieldKey, nextValue] of Object.entries(nextExtraction)) {
    const previousValue = previousExtraction[fieldKey];
    if (JSON.stringify(previousValue) === JSON.stringify(nextValue)) continue;

    const fieldEvidence = isJsonObject(previousEvidence[fieldKey])
      ? { ...previousEvidence[fieldKey] as Record<string, unknown> }
      : {};
    const originalAiValue = Object.prototype.hasOwnProperty.call(fieldEvidence, "original_ai_value")
      ? fieldEvidence.original_ai_value
      : previousValue;

    if (JSON.stringify(originalAiValue) === JSON.stringify(nextValue)) {
      delete fieldEvidence.original_ai_value;
      delete fieldEvidence.human_corrected_value;
      delete fieldEvidence.edited_at;
      delete fieldEvidence.edited_by;
    } else {
      fieldEvidence.original_ai_value = originalAiValue ?? null;
      fieldEvidence.human_corrected_value = nextValue;
      fieldEvidence.edited_at = new Date().toISOString();
      fieldEvidence.edited_by = actorId;
    }

    nextEvidence[fieldKey] = fieldEvidence;
  }

  const existingMissing = Array.isArray(document.missing_fields)
    ? document.missing_fields.filter((value): value is string => typeof value === "string")
    : [];
  const missingFields = requestedMissingFields ?? existingMissing;
  const sameExtraction = JSON.stringify(previousExtraction) === JSON.stringify(nextExtraction);
  const sameMissingFields = JSON.stringify(existingMissing) === JSON.stringify(missingFields);
  if (sameExtraction && sameMissingFields) return { ok: true };

  const { error } = await supabase.rpc("update_kyrqen_document_draft", {
    p_document_id: documentId,
    p_document_type: document.document_type,
    p_extracted_data: nextExtraction as Json,
    p_field_evidence: nextEvidence as Json,
    p_missing_fields: missingFields
  });

  return error ? { ok: false, errorCode: error.code ?? "P0001" } : { ok: true };
}

type DraftPacketSaveInput = {
  documentId: string;
  draftValues: Record<string, unknown>;
  missingFields: string[];
};

function parseDraftPacketSaveInput(raw: FormDataEntryValue | null): DraftPacketSaveInput[] | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 40) return null;
    const seen = new Set<string>();
    const result: DraftPacketSaveInput[] = [];
    for (const entry of parsed) {
      if (!isJsonObject(entry)
        || typeof entry.documentId !== "string"
        || !DOCUMENT_ID_PATTERN.test(entry.documentId)
        || !isJsonObject(entry.draftValues)
        || !Array.isArray(entry.missingFields)
        || !entry.missingFields.every((value) => typeof value === "string")
        || seen.has(entry.documentId)) return null;
      seen.add(entry.documentId);
      result.push({
        documentId: entry.documentId,
        draftValues: entry.draftValues,
        missingFields: entry.missingFields
      });
    }
    return result;
  } catch {
    return null;
  }
}

async function persistDraftPacket(
  supabase: Awaited<ReturnType<typeof createClient>>,
  drafts: DraftPacketSaveInput[],
  actorId: string
): Promise<{ ok: true } | { ok: false; errorCode: string }> {
  for (const draft of drafts) {
    const saved = await persistDraftValues(
      supabase,
      draft.documentId,
      draft.draftValues,
      draft.missingFields,
      actorId
    );
    if (!saved.ok) return saved;
  }
  return { ok: true };
}

function normalizeSopPacketReference(value: unknown): string {
  return typeof value === "string"
    ? value.trim().toUpperCase().replace(/[\\s-]+/g, "")
    : "";
}

function sopPacketReferences(extraction: Record<string, unknown>): Set<string> {
  const values = [
    extraction.primary_reference_number,
    extraction.bill_of_lading_number,
    extraction.house_bill_of_lading_number,
    extraction.shipment_reference,
    extraction.tracking_number,
    extraction.booking_reference
  ];
  return new Set(values.map(normalizeSopPacketReference).filter(Boolean));
}

function sopPacketContainers(extraction: Record<string, unknown>): Set<string> {
  const value = extraction.container_numbers;
  if (!Array.isArray(value)) return new Set();
  return new Set(value
    .filter((entry): entry is string => typeof entry === "string")
    .map(normalizeSopPacketReference)
    .filter(Boolean));
}

function sharesSopPacketIdentity(
  current: Record<string, unknown>,
  candidate: Record<string, unknown>
): boolean {
  const currentReferences = sopPacketReferences(current);
  const candidateReferences = sopPacketReferences(candidate);
  if ([...candidateReferences].some((reference) => currentReferences.has(reference))) return true;
  const currentContainers = sopPacketContainers(current);
  return [...sopPacketContainers(candidate)].some((container) => currentContainers.has(container));
}

async function preflightClientSopRules(
  supabase: Awaited<ReturnType<typeof createClient>>,
  documentId: string,
  packetDrafts: DraftPacketSaveInput[] | null,
  warningAcknowledgement: string
): Promise<"clear" | "blocked" | "unavailable"> {
  const { data: sourceDocument, error: sourceError } = await supabase
    .from("documents")
    .select("id, organization_id, extracted_data")
    .eq("id", documentId)
    .maybeSingle();

  if (sourceError || !sourceDocument) return "unavailable";

  const rulesResult = await dynamicTable(supabase, "organization_sop_rules")
    .select("id, name, client_field, client_value, rule_type, target_document_type, target_field, expected_text, max_variance_pct, severity, active")
    .eq("organization_id", sourceDocument.organization_id)
    .eq("active", true)
    .order("created_at", { ascending: false })
    .limit(150);

  if (rulesResult.error) {
    const code = String(rulesResult.error.code ?? "");
    const message = String(rulesResult.error.message ?? "");
    const ruleSchemaNotInstalled = code === "42P01"
      || code === "PGRST205"
      || (/organization_sop_rules/i.test(message) && /(not find|does not exist|schema cache)/i.test(message));
    // Existing workspaces without the optional SOP migration have no stored SOP rules to bypass.
    // Once the table exists, all database errors fail closed.
    return ruleSchemaNotInstalled ? "clear" : "unavailable";
  }

  let documentIds: string[];
  if (packetDrafts) {
    documentIds = [...new Set([documentId, ...packetDrafts.map((draft) => draft.documentId)])];
  } else {
    const { data: candidates, error: candidatesError } = await supabase
      .from("documents")
      .select("id, file_name, document_type, extracted_data")
      .eq("organization_id", sourceDocument.organization_id)
      .is("shipment_id", null)
      .eq("extraction_review_status", "pending")
      .order("created_at", { ascending: true })
      .limit(40);

    if (candidatesError || !candidates) return "unavailable";
    const sourceExtraction = isJsonObject(sourceDocument.extracted_data) ? sourceDocument.extracted_data : {};
    documentIds = candidates.filter((candidate) =>
      candidate.id === documentId
      || sharesSopPacketIdentity(
        sourceExtraction,
        isJsonObject(candidate.extracted_data) ? candidate.extracted_data : {}
      )
    ).map((candidate) => candidate.id);
    if (!documentIds.includes(documentId)) documentIds.push(documentId);
  }

  const { data: packetDocuments, error: packetError } = await supabase
    .from("documents")
    .select("id, file_name, document_type, extracted_data")
    .eq("organization_id", sourceDocument.organization_id)
    .in("id", documentIds);

  if (packetError || !packetDocuments || packetDocuments.length !== documentIds.length) {
    return "unavailable";
  }

  const sourceExtraction = isJsonObject(sourceDocument.extracted_data) ? sourceDocument.extracted_data : {};
  const matchingPacketDocuments = packetDocuments.filter((document) =>
    document.id === documentId
    || sharesSopPacketIdentity(
      sourceExtraction,
      isJsonObject(document.extracted_data) ? document.extracted_data : {}
    )
  );

  // Do not let a caller add unrelated same-tenant documents to satisfy a client rule.
  if (matchingPacketDocuments.length !== packetDocuments.length
    || !matchingPacketDocuments.some((document) => document.id === documentId)) {
    return "unavailable";
  }

  const findings = evaluateSopRules(
    (rulesResult.data ?? []) as SopRule[],
    matchingPacketDocuments.map((document) => ({
      id: document.id,
      fileName: document.file_name,
      documentType: document.document_type,
      extractedData: isJsonObject(document.extracted_data) ? document.extracted_data : {}
    }))
  );

  if (findings.some((finding) => finding.severity === "blocking")) return "blocked";

  const warnings = findings.filter((finding) => finding.severity === "warning");
  if (warnings.length > 0
    && warningAcknowledgement !== sopWarningsAcknowledgementFingerprint(warnings)) {
    return "blocked";
  }

  return "clear";
}

export async function saveDraftDocumentAction(formData: FormData) {
  const documentId = String(formData.get("documentId") ?? "");
  const returnTo = reviewReturnPath(formData);
  if (!DOCUMENT_ID_PATTERN.test(documentId)) redirect(returnTo + "?review_error=invalid");

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const packetDrafts = parseDraftPacketSaveInput(formData.get("packetDrafts"));
  let saved: { ok: true } | { ok: false; errorCode: string };

  if (packetDrafts) {
    if (!packetDrafts.some((draft) => draft.documentId === documentId)) {
      redirect(returnTo + "?review_error=invalid");
    }
    saved = await persistDraftPacket(supabase, packetDrafts, authData.user.id);
  } else {
    const nextExtraction = parseJsonObjectInput(formData.get("draftValues"));
    if (!nextExtraction) redirect(returnTo + "?review_error=invalid");

    let missingFields: string[] | null = null;
    const rawMissing = formData.get("missingFields");
    if (typeof rawMissing === "string" && rawMissing.trim()) {
      try {
        const parsed: unknown = JSON.parse(rawMissing);
        if (!Array.isArray(parsed) || !parsed.every((value) => typeof value === "string")) {
          redirect(returnTo + "?review_error=invalid");
        }
        missingFields = parsed;
      } catch {
        redirect(returnTo + "?review_error=invalid");
      }
    }
    saved = await persistDraftValues(supabase, documentId, nextExtraction, missingFields, authData.user.id);
  }
  if (!saved.ok) {
    const reason = saved.errorCode === "42501" ? "forbidden"
      : saved.errorCode === "55000" ? "not_ready"
        : "failed";
    redirect(returnTo + "?review_error=" + reason);
  }

  revalidatePath("/workspace/queue");
  revalidatePath(returnTo);
  redirect(returnTo + "?review=saved");
}

export async function recordScannedPageReviewAction(formData: FormData) {
  const documentId = String(formData.get("documentId") ?? "");
  const note = String(formData.get("scanReviewNote") ?? "").trim();
  const returnTo = reviewReturnPath(formData);

  if (!DOCUMENT_ID_PATTERN.test(documentId) || note.length < 10 || note.length > 2000) {
    redirect(returnTo + "?review_error=scan_review_invalid");
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { error } = await supabase.rpc("record_kyrqen_scan_review", {
    p_document_id: documentId,
    p_note: note
  });

  if (error) {
    console.error("[Kyrqen] Scan-page review attestation failed:", error.code);
    const reason = error.code === "42501" ? "forbidden"
      : error.code === "55000" ? "not_ready"
        : "failed";
    redirect(returnTo + "?review_error=scan_review_" + reason);
  }

  revalidatePath("/dashboard");
  revalidatePath("/workspace/queue");
  revalidatePath(returnTo);
  redirect(returnTo + "?scan_review=recorded");
}

export async function reviewDocumentAction(formData: FormData) {
  const documentId = String(formData.get("documentId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const returnTo = reviewReturnPath(formData);

  if (!DOCUMENT_ID_PATTERN.test(documentId) || !["approve", "reject"].includes(decision)) {
    redirect(returnTo + "?review_error=invalid");
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  if (decision === "approve") {
    const packetDrafts = parseDraftPacketSaveInput(formData.get("packetDrafts"));
    const submittedExtraction = formData.get("draftValues");
    let saved: { ok: true } | { ok: false; errorCode: string } = { ok: true };

    if (packetDrafts) {
      if (!packetDrafts.some((draft) => draft.documentId === documentId)) {
        redirect(returnTo + "?review_error=invalid");
      }
      saved = await persistDraftPacket(supabase, packetDrafts, authData.user.id);
    } else if (typeof submittedExtraction === "string" && submittedExtraction.trim()) {
      const nextExtraction = parseJsonObjectInput(submittedExtraction);
      if (!nextExtraction) redirect(returnTo + "?review_error=invalid");

      let missingFields: string[] | null = null;
      const rawMissing = formData.get("missingFields");
      if (typeof rawMissing === "string" && rawMissing.trim()) {
        try {
          const parsed: unknown = JSON.parse(rawMissing);
          if (!Array.isArray(parsed) || !parsed.every((value) => typeof value === "string")) {
            redirect(returnTo + "?review_error=invalid");
          }
          missingFields = parsed;
        } catch {
          redirect(returnTo + "?review_error=invalid");
        }
      }
      saved = await persistDraftValues(supabase, documentId, nextExtraction, missingFields, authData.user.id);
    }

    if (!saved.ok) {
      const reason = saved.errorCode === "42501" ? "forbidden"
        : saved.errorCode === "55000" ? "not_ready"
          : "failed";
      redirect(returnTo + "?review_error=" + reason);
    }

    const preflight = await preflightDraftApproval(supabase, documentId);
    if (preflight === "blocked") redirect(returnTo + "?review_error=not_ready");
    if (preflight === "unavailable") redirect(returnTo + "?review_error=failed");

    const sopPreflight = await preflightClientSopRules(
      supabase,
      documentId,
      packetDrafts,
      String(formData.get("sopWarningAcknowledgement") ?? "")
    );
    if (sopPreflight === "blocked") redirect(returnTo + "?review_error=not_ready");
    if (sopPreflight === "unavailable") redirect(returnTo + "?review_error=failed");
  }

  const overrideReason = String(formData.get("overrideReason") ?? "").trim();
  const rejectionReason = String(formData.get("rejectionReason") ?? "").trim();

  if (decision === "reject" && rejectionReason.length < 10) {
    redirect(returnTo + "?review_error=rejection_reason");
  }

  const { data, error } = decision === "approve"
    ? await supabase.rpc("approve_shipment_draft", {
        p_document_id: documentId,
        p_override_reason: overrideReason || null
      })
    : await supabase.rpc("reject_kyrqen_document_with_reason", {
        p_document_id: documentId,
        p_reason: rejectionReason
      });

  if (error) {
    console.error("[Kyrqen] Document review failed:", error.code);
    const reason = error.code === "42501" ? "forbidden"
      : error.code === "55000" ? "not_ready"
        : error.code === "22023" ? "invalid"
          : "failed";
    redirect(returnTo + "?review_error=" + reason);
  }

  const result = data as unknown as {
    decision?: string;
    shipment_id?: string | null;
  };
  if (decision === "approve") {
    if (!result.shipment_id) redirect(returnTo + "?review_error=failed");

    const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
    const deploymentHost = process.env.VERCEL_URL?.trim() ?? "";
    const appOrigin = deploymentHost
      ? "https://" + deploymentHost
      : (process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://kyrqenpro.vercel.app");
    if (cronSecret) {
      try {
        const dispatchResponse = await fetch(new URL("/api/cron/webhook-outbox", appOrigin), {
          method: "POST",
          headers: { Authorization: "Bearer " + cronSecret },
          cache: "no-store",
          signal: AbortSignal.timeout(12000)
        });
        if (!dispatchResponse.ok) {
          console.warn("[Kyrqen] Webhook dispatch deferred to scheduled retry.");
        }
      } catch {
        console.warn("[Kyrqen] Webhook dispatch deferred to scheduled retry.");
      }
    }

    const destination = returnTo === "/workspace/queue" || returnTo.startsWith("/workspace/review/")
      ? "/workspace/shipments/" + result.shipment_id
      : returnTo;
    const { data: documentScope, error: scopeError } = await supabase
      .from("documents")
      .select("organization_id")
      .eq("id", documentId)
      .maybeSingle();

    if (scopeError || !documentScope) {
      revalidatePath("/dashboard");
      revalidatePath("/workspace/queue");
      redirect(destination + "?review=approved_audit_warning");
    }

    const auditUpdated = await refreshShipmentDiscrepancies(
      supabase,
      documentScope.organization_id,
      result.shipment_id,
      authData.user.id
    );
    revalidatePath("/dashboard");
    revalidatePath("/workspace/queue");
    revalidatePath("/workspace/shipments/" + result.shipment_id);
    redirect(destination + "?review=" + (auditUpdated ? "approved" : "approved_audit_warning"));
  }

  revalidatePath("/dashboard");
  revalidatePath("/workspace/queue");
  redirect(returnTo + "?review=rejected");
}

const SUPPORTING_DOCUMENT_SUBTYPES = new Set([
  "credit_note",
  "purchase_order",
  "proforma_invoice",
  "certificate_of_origin",
  "arrival_notice",
  "booking_confirmation",
  "shipping_instruction",
  "proof_of_delivery"
]);

export async function linkSupportingDocumentAction(formData: FormData) {
  const documentId = String(formData.get("documentId") ?? "");
  const shipmentId = String(formData.get("shipmentId") ?? "");

  if (!DOCUMENT_ID_PATTERN.test(documentId) || !DOCUMENT_ID_PATTERN.test(shipmentId)) {
    redirect("/dashboard?link_error=invalid");
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: document, error: documentError } = await supabase
    .from("documents")
    .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, extracted_data, field_evidence, missing_fields")
    .eq("id", documentId)
    .maybeSingle();

  if (documentError || !document) redirect("/dashboard?link_error=not_found");
  if (document.shipment_id || document.extraction_review_status !== "pending" || document.processing_status !== "needs_review") {
    redirect("/dashboard?link_error=state");
  }

  const extraction = document.extracted_data && typeof document.extracted_data === "object" && !Array.isArray(document.extracted_data)
    ? document.extracted_data as Record<string, unknown>
    : null;
  const specific = extraction?.document_specific_fields && typeof extraction.document_specific_fields === "object" && !Array.isArray(extraction.document_specific_fields)
    ? extraction.document_specific_fields as Record<string, unknown>
    : null;
  const subtype = specific?.document_subtype;

  if (document.document_type !== "other" || typeof subtype !== "string" || !SUPPORTING_DOCUMENT_SUBTYPES.has(subtype)) {
    redirect("/dashboard?link_error=type");
  }

  const missingFields = Array.isArray(document.missing_fields)
    ? document.missing_fields.filter((field): field is string => typeof field === "string")
    : [];
  if (missingFields.length !== 1 || missingFields[0] !== "existing_shipment_association_required") {
    redirect("/dashboard?link_error=fields");
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", document.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError || !membership || !["owner", "admin", "ops"].includes(membership.role)) {
    redirect("/dashboard?link_error=forbidden");
  }

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select("id, organization_id")
    .eq("id", shipmentId)
    .eq("organization_id", document.organization_id)
    .maybeSingle();

  if (shipmentError || !shipment) redirect("/dashboard?link_error=shipment");

  const { error: linkError } = await supabase.rpc("link_kyrqen_supporting_document", {
    p_document_id: documentId,
    p_shipment_id: shipment.id
  });

  if (linkError) {
    console.error("[Kyrqen] Supporting document association failed:", linkError.code);
    const reason = linkError.code === "42501" ? "forbidden"
      : linkError.code === "55000" ? "fields"
        : linkError.code === "P0002" ? "shipment"
          : "failed";
    redirect("/dashboard?link_error=" + reason);
  }

  revalidatePath("/dashboard");
  redirect("/dashboard?link=success");
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
