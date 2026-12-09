import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";
import type { SopRule } from "@/lib/compliance/sopRules";
import DraftReviewWorkbench, { type DraftEvidence, type DraftPacketDocument } from "@/components/DraftReviewWorkbench";

export const metadata: Metadata = { title: "Shipment draft review" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function sopRulesTableMissing(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42P01"
    || error.code === "PGRST205"
    || (/organization_sop_rules/i.test(error.message ?? "") && /(not find|does not exist|schema cache)/i.test(error.message ?? ""));
}

function normalizeReference(value: unknown): string {
  return typeof value === "string"
    ? value.trim().toUpperCase().replace(/[\s-]+/g, "")
    : "";
}

function packetReferences(extraction: Record<string, unknown>): Set<string> {
  const values = [
    extraction.primary_reference_number,
    extraction.bill_of_lading_number,
    extraction.house_bill_of_lading_number,
    extraction.shipment_reference,
    extraction.tracking_number,
    extraction.booking_reference
  ];
  return new Set(values.map(normalizeReference).filter(Boolean));
}

function packetContainers(extraction: Record<string, unknown>): Set<string> {
  const value = extraction.container_numbers;
  if (!Array.isArray(value)) return new Set();
  return new Set(value
    .filter((item): item is string => typeof item === "string")
    .map(normalizeReference)
    .filter(Boolean));
}

function sharesExplicitPacketIdentity(
  current: Record<string, unknown>,
  candidate: Record<string, unknown>
): boolean {
  const references = packetReferences(current);
  if (packetReferences(candidate).size
    && [...packetReferences(candidate)].some((reference) => references.has(reference))) {
    return true;
  }
  const containers = packetContainers(current);
  return [...packetContainers(candidate)].some((container) => containers.has(container));
}

function documentOrder(type: string): number {
  const order: Record<string, number> = {
    bill_of_lading: 0,
    commercial_invoice: 1,
    packing_list: 2,
    consignment_note: 3,
    air_waybill: 4,
    customs_declaration: 5
  };
  return order[type] ?? 10;
}

export default async function DraftReviewPage({
  params,
  searchParams
}: {
  params: Promise<{ draftId: string }>;
  searchParams: Promise<{ review?: string; review_error?: string; scan_review?: string }>;
}) {
  const { draftId } = await params;
  const query = await searchParams;
  if (!UUID.test(draftId)) notFound();

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: document, error } = await supabase
    .from("documents")
    .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, file_name, file_size, sha256, extracted_data, field_evidence, missing_fields, processing_error, scan_reviewed_at, scan_reviewed_by, scan_review_note, created_at")
    .eq("id", draftId)
    .maybeSingle();

  if (error || !document) notFound();
  if (document.shipment_id) redirect("/workspace/shipments/" + document.shipment_id + "/review");

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", document.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError || !membership) notFound();

  const extraction = asRecord(document.extracted_data);
  const references = [...packetReferences(extraction)];
  const containers = [...packetContainers(extraction)];
  const [pendingPacketResult, referenceMatch, trackingMatch, containerMatch] = await Promise.all([
    supabase.from("documents")
      .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, file_name, file_size, sha256, extracted_data, field_evidence, missing_fields, scan_reviewed_at, scan_reviewed_by, scan_review_note, created_at")
      .eq("organization_id", document.organization_id)
      .is("shipment_id", null)
      .eq("extraction_review_status", "pending")
      .order("created_at", { ascending: true })
      .limit(40),
    references.length
      ? supabase.from("shipments").select("id")
          .eq("organization_id", document.organization_id)
          .in("reference", references.slice(0, 10))
          .limit(3)
      : Promise.resolve({ data: [], error: null }),
    typeof extraction.tracking_number === "string" && extraction.tracking_number.trim()
      ? supabase.from("shipments").select("id")
          .eq("organization_id", document.organization_id)
          .eq("tracking_number", extraction.tracking_number.trim())
          .limit(3)
      : Promise.resolve({ data: [], error: null }),
    containers.length
      ? supabase.from("shipments").select("id")
          .eq("organization_id", document.organization_id)
          .overlaps("container_numbers", containers)
          .limit(3)
      : Promise.resolve({ data: [], error: null })
  ]);

  const packetRows = (pendingPacketResult.data ?? []).filter((candidate) => {
    if (candidate.id === document.id) return true;
    return sharesExplicitPacketIdentity(extraction, asRecord(candidate.extracted_data));
  });
  if (!packetRows.some((item) => item.id === document.id)) packetRows.push(document);

  packetRows.sort((left, right) =>
    documentOrder(left.document_type) - documentOrder(right.document_type)
    || left.created_at.localeCompare(right.created_at)
  );

  const documents: DraftPacketDocument[] = packetRows.map((item) => {
    const data = asRecord(item.extracted_data);
    const evidence = asRecord(item.field_evidence);
    const typedEvidence = Object.fromEntries(
      Object.entries(evidence).map(([key, value]) => [key, asRecord(value)])
    );
    return {
      id: item.id,
      fileName: item.file_name,
      fileSize: item.file_size,
      sha256: item.sha256,
      documentType: item.document_type,
      processingStatus: item.processing_status,
      reviewStatus: item.extraction_review_status,
      scanReviewedAt: item.scan_reviewed_at,
      scanReviewedBy: item.scan_reviewed_by,
      scanReviewNote: item.scan_review_note,
      createdAt: item.created_at,
      extractedData: data,
      fieldEvidence: typedEvidence as Record<string, DraftEvidence>,
      missingFields: Array.isArray(item.missing_fields)
        ? item.missing_fields.filter((value): value is string => typeof value === "string")
        : [],
      totalPages: typeof data.total_pages === "number" && Number.isInteger(data.total_pages) && data.total_pages > 0
        ? data.total_pages
        : null
    };
  });

  const candidateShipmentIds = new Set([
    ...(referenceMatch.data ?? []).map((row) => row.id),
    ...(trackingMatch.data ?? []).map((row) => row.id),
    ...(containerMatch.data ?? []).map((row) => row.id)
  ]);
  const associationLookupFailed = Boolean(
    pendingPacketResult.error || referenceMatch.error || trackingMatch.error || containerMatch.error
  );
  const associationAmbiguous = candidateShipmentIds.size > 1;
  const matchedShipmentId = candidateShipmentIds.size === 1 ? [...candidateShipmentIds][0] : null;

  const [linkedDocumentsResult, sopRulesResult] = await Promise.all([
    matchedShipmentId
      ? supabase.from("documents")
          .select("id, document_type, extracted_data")
          .eq("organization_id", document.organization_id)
          .eq("shipment_id", matchedShipmentId)
          .neq("id", document.id)
      : Promise.resolve({ data: [], error: null }),
    dynamicTable(supabase, "organization_sop_rules")
      .select("id, name, client_field, client_value, rule_type, target_document_type, target_field, expected_text, max_variance_pct, severity, active")
      .eq("organization_id", document.organization_id)
      .eq("active", true)
      .order("created_at", { ascending: false })
      .limit(150)
  ]);
  const sopRules = (sopRulesResult.data ?? []) as SopRule[];
  const sopRulesUnavailable = sopRulesTableMissing(sopRulesResult.error);
  const reconciliationUnavailable = associationLookupFailed
    || Boolean(linkedDocumentsResult.error)
    || (Boolean(sopRulesResult.error) && !sopRulesUnavailable);

  const statusMessage = query.scan_review === "recorded"
    ? "Scan-page inspection was recorded in the audit log. Shipment approval remains a separate decision."
    : query.review === "approved"
    ? "The document was approved. The shipment record is now available."
    : query.review === "rejected"
      ? "The draft was rejected and the reason was recorded in the audit log."
      : query.review === "saved"
        ? "Draft changes saved. Review the source again before committing."
        : null;
  const errorMessage = query.review_error === "not_ready"
    ? "Approval was blocked because required fields, association checks or critical validation issues remain unresolved."
    : query.review_error === "forbidden"
      ? "Your workspace role does not permit this review action."
      : query.review_error === "scan_review_invalid"
        ? "Enter an inspection note between 10 and 2,000 characters."
        : query.review_error === "scan_review_not_ready"
          ? "This document is not eligible for a scan-page inspection attestation."
          : query.review_error?.startsWith("scan_review_")
            ? "The scan-page inspection could not be recorded. Refresh the source and try again."
            : query.review_error === "rejection_reason"
              ? "A rejection reason of at least 10 characters is required."
              : query.review_error
          ? "The review action failed. Refresh the source packet and try again."
          : document.processing_error ?? null;

  return (
    <DraftReviewWorkbench
      draftId={document.id}
      documents={documents}
      initialDocumentId={document.id}
      role={String(membership.role)}
      canReview={["owner", "admin", "ops"].includes(String(membership.role))}
      canOverride={["owner", "admin"].includes(String(membership.role))}
      associationAmbiguous={associationAmbiguous}
      reconciliationUnavailable={reconciliationUnavailable}
      sopRules={sopRules}
      sopRulesUnavailable={sopRulesUnavailable}
      reviewMessage={statusMessage}
      errorMessage={errorMessage}
    />
  );
}
