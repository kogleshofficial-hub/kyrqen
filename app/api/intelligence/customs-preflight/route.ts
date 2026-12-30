import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runCustomsPreflight } from "@/lib/intelligence/customs-preflight";
import { dynamicTable, dynamicRpc } from "@/lib/supabase/dynamic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  documentId: z.string().uuid()
}).strict();

const OPERATOR_ROLES = new Set([
  "owner", "admin", "org_admin", "ops", "senior_operator", "junior_clerk"
]);

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const parsed = RequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "A valid documentId is required." }, { status: 400 });
  }

  const { data: document, error: documentError } = await supabase
    .from("documents")
    .select("id, organization_id, shipment_id, extraction_review_status, extracted_data, field_evidence")
    .eq("id", parsed.data.documentId)
    .maybeSingle();

  if (documentError || !document) {
    return NextResponse.json({ error: "Document not found in an accessible workspace." }, { status: 404 });
  }

  if (document.extraction_review_status !== "pending" || document.shipment_id !== null) {
    return NextResponse.json({ error: "Customs preflight can only be recorded against a pending, uncommitted draft." }, { status: 409 });
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", document.organization_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (membershipError || !membership || !OPERATOR_ROLES.has(String(membership.role))) {
    return NextResponse.json({ error: "Your workspace role cannot run customs preflight." }, { status: 403 });
  }

  const extracted = record(document.extracted_data);
  const specific = record(extracted.document_specific_fields);
  const revisionBeforeResult = await dynamicTable(supabase, "organization_trade_risk_rule_versions")
    .select("revision")
    .eq("organization_id", document.organization_id)
    .maybeSingle();
  if (revisionBeforeResult.error || !revisionBeforeResult.data) {
    return NextResponse.json({ error: "The workspace trade-risk reference revision could not be read." }, { status: 500 });
  }
  const revisionBefore = Number(record(revisionBeforeResult.data).revision);
  if (!Number.isSafeInteger(revisionBefore) || revisionBefore < 0) {
    return NextResponse.json({ error: "The workspace trade-risk reference revision is invalid." }, { status: 500 });
  }

  const [shipmentResult, riskResult] = await Promise.all([
    document.shipment_id
      ? supabase.from("shipments")
          .select("shipper, consignee, notify_party, carrier, vessel_or_flight_number, origin_port, destination_port, cargo_description, gross_weight, package_count, declared_value, declared_currency, incoterms, freight_payment_terms, hs_codes")
          .eq("id", document.shipment_id)
          .eq("organization_id", document.organization_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    dynamicTable(supabase, "organization_trade_risk_rules")
      .select("id, subject_type, rule_kind, match_value, normalized_value, jurisdiction, source_name, source_url, source_version, source_updated_at, effective_from, effective_until, active", { count: "exact" })
      .eq("organization_id", document.organization_id)
      .eq("active", true)
      .limit(2500)
  ]);

  if (shipmentResult.error || riskResult.error) {
    return NextResponse.json({ error: "Trade preflight data could not be loaded completely." }, { status: 500 });
  }
  if ((riskResult.count ?? 0) > 2500) {
    return NextResponse.json({ error: "This workspace has more than 2,500 active risk rules. Narrow or archive the reference set before running preflight; Kyrqen will not silently screen a partial list." }, { status: 409 });
  }

  const revisionAfterResult = await dynamicTable(supabase, "organization_trade_risk_rule_versions")
    .select("revision")
    .eq("organization_id", document.organization_id)
    .maybeSingle();
  if (revisionAfterResult.error || !revisionAfterResult.data) {
    return NextResponse.json({ error: "The workspace trade-risk reference revision could not be rechecked." }, { status: 500 });
  }
  const riskReferenceRevision = Number(record(revisionAfterResult.data).revision);
  if (riskReferenceRevision !== revisionBefore) {
    return NextResponse.json({ error: "Trade-risk references changed while preflight was loading. Run the check again." }, { status: 409 });
  }

  const shipment = record(shipmentResult.data);
  const today = new Date().toISOString().slice(0, 10);
  const riskRules = Array.isArray(riskResult.data)
    ? riskResult.data.filter((row) => {
      const rule = row as Record<string, unknown>;
      return (!rule.effective_from || String(rule.effective_from) <= today)
        && (!rule.effective_until || String(rule.effective_until) >= today);
    }) as Array<{
      id: string;
      subject_type: "entity" | "vessel" | "port" | "country";
      rule_kind: "sanctions" | "restricted_port" | "restricted_country" | "internal_watchlist";
      match_value: string;
      normalized_value: string;
      jurisdiction: string | null;
      source_name: string;
      source_url: string | null;
      source_version: string;
      source_updated_at: string | null;
      effective_from: string | null;
      effective_until: string | null;
      active: boolean;
    }>
    : [];

  const result = runCustomsPreflight({
    sourceData: extracted,
    cargoDescription: extracted.cargo_description ?? shipment.cargo_description,
    countryOfOrigin: extracted.origin_country ?? specific.origin_country,
    destinationCountry: extracted.destination_country ?? null,
    incoterms: extracted.incoterms ?? extracted.trade_terms ?? shipment.incoterms,
    freightPaymentTerms: extracted.freight_payment_terms ?? shipment.freight_payment_terms,
    hsCodes: extracted.hs_codes ?? shipment.hs_codes,
    lineItems: extracted.line_items,
    declaredValue: extracted.declared_value ?? shipment.declared_value,
    declaredCurrency: extracted.declared_currency ?? shipment.declared_currency,
    shipper: extracted.shipper ?? shipment.shipper,
    consignee: extracted.consignee ?? shipment.consignee,
    originPort: extracted.origin_port ?? shipment.origin_port,
    destinationPort: extracted.destination_port ?? shipment.destination_port,
    vessel: extracted.vessel_or_flight_number ?? shipment.vessel_or_flight_number,
    grossWeight: extracted.gross_weight ?? shipment.gross_weight,
    packageCount: extracted.package_count ?? shipment.package_count,
    riskRules: riskRules.map((rule) => ({
      id: rule.id,
      subject_type: rule.subject_type,
      rule_kind: rule.rule_kind,
      match_value: rule.match_value,
      normalized_value: rule.normalized_value,
      jurisdiction: rule.jurisdiction,
      source_name: rule.source_name,
      source_url: rule.source_url,
      source_version: rule.source_version,
      source_updated_at: rule.source_updated_at,
      active: rule.active
    }))
  });

  const { data: preflightRun, error: auditError } = await dynamicRpc(createAdminClient(), "record_kyrqen_customs_preflight", {
    p_actor_id: user.id,
    p_document_id: document.id,
    p_engine: result.engine,
    p_engine_version: result.engineVersion,
    p_score: result.score,
    p_status: result.status,
    p_findings: result.findings,
    p_risk_reference_revision: riskReferenceRevision,
    p_extracted_snapshot: document.extracted_data,
    p_evidence_snapshot: document.field_evidence
  });

  if (auditError || !preflightRun) {
    const status = auditError?.code === "40001" ? 409
      : auditError?.code === "42501" ? 403
        : auditError?.code === "55000" ? 409
          : 500;
    return NextResponse.json({ error: auditError?.message ?? "The preflight result could not be recorded." }, { status });
  }

  return NextResponse.json({ ...result, preflightRunId: (preflightRun as Record<string, unknown>).id, riskReferenceRevision }, {
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}


export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const documentId = new URL(request.url).searchParams.get("documentId") ?? "";
  const parsed = z.string().uuid().safeParse(documentId);
  if (!parsed.success) return NextResponse.json({ error: "A valid documentId is required." }, { status: 400 });

  const state = await dynamicRpc(supabase, "get_kyrqen_customs_preflight_state", {
    p_document_id: parsed.data
  });
  if (state.error) {
    const status = state.error.code === "42501" ? 403 : state.error.code === "P0002" ? 404 : 500;
    return NextResponse.json({ error: state.error.message }, { status });
  }
  return NextResponse.json({ state: state.data }, {
    headers: { "Cache-Control": "private, no-store" }
  });
}
