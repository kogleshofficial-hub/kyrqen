"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { runShipmentDiscrepancyAudit } from "@/lib/compliance/discrepancyEngine";
import type { Json } from "@/types/database.types";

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

export async function reviewDocumentAction(formData: FormData) {
  const documentId = String(formData.get("documentId") ?? "");
  const decision = String(formData.get("decision") ?? "");

  if (!DOCUMENT_ID_PATTERN.test(documentId) || !["approve", "reject"].includes(decision)) {
    redirect("/dashboard?review_error=invalid");
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data, error } = await supabase.rpc("review_kyrqen_document", {
    p_document_id: documentId,
    p_decision: decision
  });

  if (error) {
    console.error("[Kyrqen] Document review failed:", error.code);
    const reason = error.code === "42501" ? "forbidden"
      : error.code === "55000" ? "not_ready"
        : "failed";
    redirect("/dashboard?review_error=" + reason);
  }

  const result = data as unknown as {
    decision?: string;
    shipment_id?: string | null;
  };
  if (decision === "approve") {
    if (!result.shipment_id) redirect("/dashboard?review_error=failed");
    const { data: documentScope, error: scopeError } = await supabase
      .from("documents")
      .select("organization_id")
      .eq("id", documentId)
      .maybeSingle();

    if (scopeError || !documentScope) {
      revalidatePath("/dashboard");
      redirect("/dashboard?review=approved_audit_warning");
    }

    const auditUpdated = await refreshShipmentDiscrepancies(
      supabase,
      documentScope.organization_id,
      result.shipment_id,
      authData.user.id
    );
    revalidatePath("/dashboard");
    redirect("/dashboard?review=" + (auditUpdated ? "approved" : "approved_audit_warning"));
  }

  revalidatePath("/dashboard");
  redirect("/dashboard?review=rejected");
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

  const { error: draftError } = await supabase.rpc("update_kyrqen_document_draft", {
    p_document_id: documentId,
    p_document_type: document.document_type,
    p_extracted_data: extraction as Json,
    p_field_evidence: (document.field_evidence ?? {}) as Json,
    p_missing_fields: []
  });

  if (draftError) {
    console.error("[Kyrqen] Supporting document draft update failed:", draftError.code);
    redirect("/dashboard?link_error=failed");
  }

  const { data: linkedDocument, error: linkError } = await supabase
    .from("documents")
    .update({ shipment_id: shipment.id })
    .eq("id", documentId)
    .eq("organization_id", document.organization_id)
    .is("shipment_id", null)
    .eq("extraction_review_status", "pending")
    .select("id")
    .maybeSingle();

  if (linkError || !linkedDocument) {
    // Restore the guard marker so a partial failure cannot make this document eligible
    // for the new-shipment approval path.
    const { error: restoreError } = await supabase.rpc("update_kyrqen_document_draft", {
      p_document_id: documentId,
      p_document_type: document.document_type,
      p_extracted_data: extraction as Json,
      p_field_evidence: (document.field_evidence ?? {}) as Json,
      p_missing_fields: ["existing_shipment_association_required"]
    });
    if (restoreError) console.error("[Kyrqen] Supporting document safety marker restore failed:", restoreError.code);
    console.error("[Kyrqen] Supporting document link failed:", linkError?.code ?? "no row updated");
    redirect("/dashboard?link_error=failed");
  }

  const { error: auditError } = await supabase.from("audit_logs").insert({
    organization_id: document.organization_id,
    actor_id: authData.user.id,
    action: "document.linked_to_existing_shipment",
    entity_type: "document",
    entity_id: documentId,
    metadata: {
      shipment_id: shipment.id,
      document_subtype: subtype
    }
  });

  revalidatePath("/dashboard");
  redirect("/dashboard?link=" + (auditError ? "audit_warning" : "success"));
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
