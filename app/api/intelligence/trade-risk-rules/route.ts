import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";
import { normalizeRiskValue } from "@/lib/intelligence/financial-protection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ManageRoles = new Set(["owner", "admin", "org_admin", "ops", "senior_operator"]);
const RuleSchema = z.object({
  subjectType: z.enum(["entity", "vessel", "port", "country"]),
  ruleKind: z.enum(["sanctions", "restricted_port", "restricted_country", "internal_watchlist"]),
  matchValue: z.string().trim().min(2).max(250),
  jurisdiction: z.string().trim().max(80).nullable().optional(),
  sourceName: z.string().trim().min(2).max(160),
  sourceUrl: z.string().url().refine((value) => value.startsWith("https://"), "Source URL must use HTTPS.").nullable().optional(),
  sourceVersion: z.string().trim().min(1).max(100),
  sourceUpdatedAt: z.string().datetime({ offset: true }).nullable().optional(),
  effectiveFrom: z.string().date().nullable().optional(),
  effectiveUntil: z.string().date().nullable().optional(),
  reviewNote: z.string().trim().max(1000).nullable().optional()
}).strict();

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { data: organizations, error: orgError } = await supabase
    .from("organizations").select("id, name").order("created_at", { ascending: true });
  if (orgError) return NextResponse.json({ error: "Workspace access could not be loaded." }, { status: 500 });

  const ids = (organizations ?? []).map((row) => row.id);
  if (!ids.length) return NextResponse.json({ rules: [], organizations: [] });

  const result = await dynamicTable(supabase, "organization_trade_risk_rules")
    .select("id, organization_id, subject_type, rule_kind, match_value, jurisdiction, source_name, source_url, source_version, source_updated_at, effective_from, effective_until, active, review_note, created_at")
    .in("organization_id", ids)
    .order("created_at", { ascending: false })
    .limit(500);
  if (result.error) return NextResponse.json({ error: "Trade-risk rules could not be loaded." }, { status: 500 });

  return NextResponse.json({ rules: Array.isArray(result.data) ? result.data : [], organizations: organizations ?? [] }, {
    headers: { "Cache-Control": "private, no-store" }
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const parsed = RuleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "The trade-risk rule is invalid.", details: parsed.error.flatten() }, { status: 400 });

  const value = parsed.data;
  const normalizedValue = normalizeRiskValue(value.matchValue);
  if (normalizedValue.length < 2) return NextResponse.json({ error: "The match value must contain at least two letters or digits." }, { status: 400 });
  if (value.effectiveFrom && value.effectiveUntil && value.effectiveUntil < value.effectiveFrom) {
    return NextResponse.json({ error: "The effective end date cannot precede the start date." }, { status: 400 });
  }

  const { data: organizations, error: orgError } = await supabase.from("organizations").select("id");
  if (orgError) return NextResponse.json({ error: "Workspace access could not be loaded." }, { status: 500 });
  const memberships = await supabase.from("organization_members").select("organization_id, role").eq("user_id", user.id);
  if (memberships.error) return NextResponse.json({ error: "Workspace permissions could not be loaded." }, { status: 500 });
  const allowedIds = new Set((memberships.data ?? [])
    .filter((row) => ManageRoles.has(String(row.role)))
    .map((row) => row.organization_id));
  const organizationId = (organizations ?? []).find((org) => allowedIds.has(org.id))?.id;
  if (!organizationId) return NextResponse.json({ error: "No workspace role permits editing trade-risk rules." }, { status: 403 });

  const insertResult = await dynamicTable(supabase, "organization_trade_risk_rules").insert({
    organization_id: organizationId,
    subject_type: value.subjectType,
    rule_kind: value.ruleKind,
    match_value: value.matchValue,
    normalized_value: normalizedValue,
    jurisdiction: value.jurisdiction || null,
    source_name: value.sourceName,
    source_url: value.sourceUrl || null,
    source_version: value.sourceVersion,
    source_updated_at: value.sourceUpdatedAt || null,
    effective_from: value.effectiveFrom || null,
    effective_until: value.effectiveUntil || null,
    review_note: value.reviewNote || null,
    active: true,
    created_by: user.id,
    updated_by: user.id
  }).select("id, subject_type, rule_kind, match_value, source_name, source_version").single();

  if (insertResult.error) return NextResponse.json({ error: "The rule could not be saved. Check for a duplicate source rule.", detail: insertResult.error.message }, { status: 409 });

  return NextResponse.json({ rule: insertResult.data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
