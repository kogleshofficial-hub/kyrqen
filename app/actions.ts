"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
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

export async function setActiveWorkspaceAction(organizationId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId)) {
    return { ok: false, error: "Choose a valid workspace." };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return { ok: false, error: "Authentication is required to select a workspace." };
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("member_status")
    .eq("organization_id", organizationId.toLowerCase())
    .eq("user_id", authData.user.id)
    .eq("member_status", "active")
    .maybeSingle();

  if (membershipError || !membership) {
    return { ok: false, error: "This workspace is not available to your account." };
  }

  const cookieStore = await cookies();
  cookieStore.set("kyrqen_active_workspace", organizationId.toLowerCase(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30
  });

  return { ok: true };
}

export async function createOrganizationAction(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 150) {
    redirect("/dashboard?error=organization-name");
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const slug = makeSlug(name);
  const { error } = await supabase.from("organizations").insert({
    name,
    slug,
    // The private BEFORE INSERT trigger fills the blank with a unique
    // unguessable inbound-email address alias.
    inbound_email_alias: "",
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

  let shipmentId: string | null = null;
  if (decision === "approve") {
    const { data, error } = await supabase.rpc("approve_document_to_shipment", {
      p_document_id: documentId
    });
    if (error) {
      console.error("[Kyrqen] Atomic document approval failed:", error.code);
      const reason = error.code === "42501" ? "forbidden"
        : error.code === "55000" || error.code === "54000" ? "not_ready"
          : "failed";
      redirect("/dashboard?review_error=" + reason);
    }
    shipmentId = typeof data === "string" ? data : null;
    if (!shipmentId) redirect("/dashboard?review_error=failed");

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
      shipmentId,
      authData.user.id
    );
    revalidatePath("/dashboard");
    redirect("/dashboard?review=" + (auditUpdated ? "approved" : "approved_audit_warning"));
  }

  const { error: rejectError } = await supabase.rpc("reject_kyrqen_document", {
    p_document_id: documentId
  });
  if (rejectError) {
    console.error("[Kyrqen] Document rejection failed:", rejectError.code);
    const reason = rejectError.code === "42501" ? "forbidden" : "failed";
    redirect("/dashboard?review_error=" + reason);
  }

  revalidatePath("/dashboard");
  redirect("/dashboard?review=rejected");
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
