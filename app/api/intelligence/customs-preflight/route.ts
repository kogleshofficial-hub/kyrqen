import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { runCustomsPreflight } from "@/lib/intelligence/customs-preflight";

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
    .select("id, organization_id, extracted_data")
    .eq("id", parsed.data.documentId)
    .maybeSingle();

  if (documentError || !document) {
    return NextResponse.json({ error: "Document not found in an accessible workspace." }, { status: 404 });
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
  const result = runCustomsPreflight({
    cargoDescription: extracted.cargo_description,
    countryOfOrigin: extracted.origin_country ?? specific.origin_country,
    incoterms: extracted.incoterms ?? extracted.trade_terms,
    freightPaymentTerms: extracted.freight_payment_terms,
    hsCodes: extracted.hs_codes,
    lineItems: extracted.line_items,
    declaredValue: extracted.declared_value,
    declaredCurrency: extracted.declared_currency
  });

  const auditTable = (supabase as unknown as {
    from: (table: string) => {
      insert: (values: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
    };
  }).from("document_customs_preflight_runs");

  const { error: auditError } = await auditTable.insert({
    organization_id: document.organization_id,
    document_id: document.id,
    executed_by: user.id,
    engine: result.engine,
    engine_version: result.engineVersion,
    score: result.score,
    status: result.status,
    findings: result.findings
  });

  if (auditError) {
    return NextResponse.json({ error: "The preflight result could not be recorded.", detail: auditError.message }, { status: 500 });
  }

  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}
