import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { runShipmentDiscrepancyAudit } from "@/lib/compliance/discrepancyEngine";
import type { Json } from "@/types/database.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  shipmentId: z.string().uuid(),
  documentIds: z.array(z.string().uuid()).length(3)
});

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function requestIsSameOrigin(request: Request): boolean {
  if (request.headers.get("x-kyrqen-request") !== "1") return false;
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  const origin = request.headers.get("origin");
  if (!configured || !origin) return false;
  try {
    return new URL(configured).origin === new URL(origin).origin;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!requestIsSameOrigin(request)) return json({ error: "Request verification failed." }, 403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "A JSON request body is required." }, 400);
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success || new Set(parsed.data?.documentIds ?? []).size !== 3) {
    return json({ error: "Provide one unique Bill of Lading, Commercial Invoice and Packing List document." }, 400);
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select("id, organization_id")
    .eq("id", parsed.data.shipmentId)
    .maybeSingle();

  if (shipmentError || !shipment) return json({ error: "Shipment not found in an accessible workspace." }, 404);

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", shipment.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError || !membership) return json({ error: "Workspace membership could not be verified." }, 403);
  if (!["owner", "admin", "ops"].includes(membership.role)) {
    return json({ error: "Your workspace role cannot run reconciliation." }, 403);
  }

  const { data: docs, error: docsError } = await supabase
    .from("documents")
    .select("id, document_type, extracted_data, extraction_review_status, processing_status")
    .eq("organization_id", shipment.organization_id)
    .eq("shipment_id", shipment.id)
    .in("id", parsed.data.documentIds);

  if (docsError) return json({ error: "Reconciliation source documents could not be loaded." }, 500);
  if (!docs || docs.length !== 3) {
    return json({ error: "All three documents must already be approved and linked to this shipment." }, 409);
  }

  const expected = new Set(["bill_of_lading", "commercial_invoice", "packing_list"] as const);
  const actual = new Set(docs.map((doc) => doc.document_type));
  if (actual.size !== 3 || [...expected].some((type) => !actual.has(type))) {
    return json({ error: "Select exactly one Bill of Lading, Commercial Invoice and Packing List." }, 400);
  }

  if (docs.some((doc) =>
    doc.extraction_review_status !== "approved" ||
    doc.processing_status !== "processed" ||
    !doc.extracted_data
  )) {
    return json({ error: "Every source document must be fully processed and approved before reconciliation." }, 409);
  }

  const findings = runShipmentDiscrepancyAudit(
    docs.map((doc) => ({
      id: doc.id,
      document_type: doc.document_type,
      extracted_data: doc.extracted_data as Record<string, unknown>
    }))
  );

  const severityOrder = { critical_review: 0, warning: 1, advisory: 2 };
  findings.sort((left, right) => severityOrder[left.severity] - severityOrder[right.severity]);

  const now = new Date().toISOString();
  const desiredKeys = new Set(findings.map((item) => item.rule_code + ":" + item.field_key));
  const { data: openFindings, error: openError } = await supabase
    .from("shipment_discrepancies")
    .select("id, rule_code, field_key")
    .eq("organization_id", shipment.organization_id)
    .eq("shipment_id", shipment.id)
    .eq("status", "open");

  if (openError) return json({ error: "Existing review findings could not be loaded." }, 500);

  const staleIds = (openFindings ?? [])
    .filter((item) => !desiredKeys.has(item.rule_code + ":" + item.field_key))
    .map((item) => item.id);

  if (staleIds.length) {
    const { error } = await supabase
      .from("shipment_discrepancies")
      .update({
        status: "resolved",
        resolved_by: authData.user.id,
        resolved_at: now,
        updated_at: now
      })
      .eq("organization_id", shipment.organization_id)
      .eq("shipment_id", shipment.id)
      .in("id", staleIds);
    if (error) return json({ error: "Obsolete reconciliation findings could not be resolved." }, 500);
  }

  if (findings.length) {
    const rows = findings.map((item) => ({
      organization_id: shipment.organization_id,
      shipment_id: shipment.id,
      rule_code: item.rule_code,
      field_key: item.field_key,
      severity: item.severity,
      status: "open",
      title: item.title,
      description: item.description,
      observed_values: item.observed_values as Json,
      source_document_ids: item.source_document_ids,
      created_by: authData.user.id,
      resolved_by: null,
      resolved_at: null,
      updated_at: now
    }));

    const { error } = await supabase
      .from("shipment_discrepancies")
      .upsert(rows, { onConflict: "organization_id,shipment_id,rule_code,field_key" });

    if (error) return json({ error: "Reconciliation findings could not be saved." }, 500);
  }

  const byType = Object.fromEntries(docs.map((doc) => [doc.document_type, doc.id]));
  const { data: reconciliation, error: saveError } = await supabase
    .from("document_reconciliations")
    .upsert({
      organization_id: shipment.organization_id,
      shipment_id: shipment.id,
      bill_of_lading_document_id: byType.bill_of_lading,
      commercial_invoice_document_id: byType.commercial_invoice,
      packing_list_document_id: byType.packing_list,
      status: findings.length ? "review_required" : "aligned",
      findings: findings as unknown as Json,
      summary: findings.length
        ? findings.length + " cross-document finding(s) require operator review."
        : "All compared fields are aligned within the configured tolerance.",
      created_by: authData.user.id,
      updated_at: now
    }, {
      onConflict: "organization_id,shipment_id,bill_of_lading_document_id,commercial_invoice_document_id,packing_list_document_id"
    })
    .select("id")
    .single();

  if (saveError || !reconciliation) {
    return json({ error: "The reconciliation snapshot could not be saved." }, 500);
  }

  return json({
    success: true,
    reconciliationId: reconciliation.id,
    status: findings.length ? "review_required" : "aligned",
    findings
  });
}
