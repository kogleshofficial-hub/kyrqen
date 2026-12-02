import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";
import { normalizeRiskValue, parseCsv } from "@/lib/intelligence/financial-protection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ManageRoles = new Set(["owner", "admin", "org_admin", "ops", "senior_operator"]);
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 2500;
const SUBJECTS = new Set(["entity", "vessel", "port", "country"]);
const RULES = new Set(["sanctions", "restricted_port", "restricted_country", "internal_watchlist"]);

function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T00:00:00Z"));
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "A multipart CSV upload is required." }, { status: 400 });
  const organizationId = String(form.get("organizationId") ?? "");
  const sourceName = String(form.get("sourceName") ?? "").trim();
  const sourceUrl = String(form.get("sourceUrl") ?? "").trim();
  const sourceVersion = String(form.get("sourceVersion") ?? "").trim();
  const jurisdictionDefault = String(form.get("jurisdiction") ?? "").trim();
  const sourceUpdatedAtInput = String(form.get("sourceUpdatedAt") ?? "").trim();
  const licenseAttestation = String(form.get("licenseAttestation") ?? "").trim();
  const rightsConfirmed = String(form.get("rightsConfirmed") ?? "") === "true";
  const file = form.get("file");

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId)) {
    return NextResponse.json({ error: "Choose a valid workspace." }, { status: 400 });
  }
  if (!sourceName || sourceName.length > 160 || !sourceVersion || sourceVersion.length > 100) {
    return NextResponse.json({ error: "Source name and version are required." }, { status: 400 });
  }
  if (sourceUrl) {
    try {
      if (new URL(sourceUrl).protocol !== "https:") throw new Error("HTTPS required.");
    } catch {
      return NextResponse.json({ error: "The source URL must be valid HTTPS or left blank for an internal policy reference." }, { status: 400 });
    }
  }
  if (licenseAttestation.length < 20 || licenseAttestation.length > 2000 || !rightsConfirmed) {
    return NextResponse.json({ error: "Confirm lawful use and record the permission basis for this dataset." }, { status: 400 });
  }
  if (jurisdictionDefault && !/^[A-Z]{2}$/i.test(jurisdictionDefault)) {
    return NextResponse.json({ error: "Default jurisdiction must use a two-letter country or programme code." }, { status: 400 });
  }
  const sourceUpdatedAt = sourceUpdatedAtInput ? new Date(sourceUpdatedAtInput) : null;
  if (sourceUpdatedAt && Number.isNaN(sourceUpdatedAt.getTime())) {
    return NextResponse.json({ error: "The source update timestamp is invalid." }, { status: 400 });
  }
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_BYTES || !file.name.toLowerCase().endsWith(".csv")) {
    return NextResponse.json({ error: "Choose a CSV file no larger than 2 MiB." }, { status: 400 });
  }

  const { data: membership, error: membershipError } = await supabase.from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (membershipError || !membership || !ManageRoles.has(String(membership.role))) {
    return NextResponse.json({ error: "Your workspace role cannot import trade-risk references." }, { status: 403 });
  }

  let rows: string[][];
  try {
    rows = parseCsv(await file.text());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The CSV is invalid." }, { status: 400 });
  }
  if (rows.length < 2 || rows.length - 1 > MAX_ROWS) {
    return NextResponse.json({ error: "The CSV must contain a header and 1–2,500 rows." }, { status: 400 });
  }

  const headers = rows[0].map((header) => header.trim().toLowerCase());
  const index = new Map(headers.map((header, position) => [header, position]));
  const required = ["subject_type", "rule_kind", "match_value"];
  const missing = required.filter((key) => !index.has(key));
  if (missing.length) return NextResponse.json({ error: "Missing CSV columns: " + missing.join(", ") }, { status: 400 });

  const payload: Array<Record<string, unknown>> = [];
  for (let rowNumber = 1; rowNumber < rows.length; rowNumber += 1) {
    const row = rows[rowNumber];
    const value = (key: string) => row[index.get(key) ?? -1]?.trim() ?? "";
    const subjectType = value("subject_type").toLowerCase();
    const ruleKind = value("rule_kind").toLowerCase();
    const matchValue = value("match_value");
    const normalized = normalizeRiskValue(matchValue);
    const jurisdiction = (value("jurisdiction") || jurisdictionDefault || "").toUpperCase() || null;
    const effectiveFrom = value("effective_from") || null;
    const effectiveUntil = value("effective_until") || null;

    if (!SUBJECTS.has(subjectType)) {
      return NextResponse.json({ error: "Row " + (rowNumber + 1) + " has an unsupported subject_type." }, { status: 400 });
    }
    if (!RULES.has(ruleKind)) {
      return NextResponse.json({ error: "Row " + (rowNumber + 1) + " has an unsupported rule_kind." }, { status: 400 });
    }
    if (normalized.length < 2 || matchValue.length > 250) {
      return NextResponse.json({ error: "Row " + (rowNumber + 1) + " has an empty or overlong match_value." }, { status: 400 });
    }
    if (jurisdiction && jurisdiction.length > 80) {
      return NextResponse.json({ error: "Row " + (rowNumber + 1) + " has an overlong jurisdiction." }, { status: 400 });
    }
    if ((effectiveFrom && !validDate(effectiveFrom)) || (effectiveUntil && !validDate(effectiveUntil))) {
      return NextResponse.json({ error: "Row " + (rowNumber + 1) + " must use YYYY-MM-DD effective dates." }, { status: 400 });
    }
    if (effectiveFrom && effectiveUntil && effectiveUntil < effectiveFrom) {
      return NextResponse.json({ error: "Row " + (rowNumber + 1) + " ends before its effective start." }, { status: 400 });
    }

    payload.push({
      organization_id: organizationId,
      subject_type: subjectType,
      rule_kind: ruleKind,
      match_value: matchValue,
      normalized_value: normalized,
      jurisdiction,
      source_name: sourceName,
      source_url: sourceUrl || null,
      source_version: sourceVersion,
      source_updated_at: sourceUpdatedAt?.toISOString() ?? null,
      license_attestation: licenseAttestation,
      rights_confirmed_by: user.id,
      rights_confirmed_at: new Date().toISOString(),
      effective_from: effectiveFrom,
      effective_until: effectiveUntil,
      active: true,
      created_by: user.id,
      updated_by: user.id
    });
  }

  const result = await dynamicTable(supabase, "organization_trade_risk_rules").upsert(payload, {
    onConflict: "organization_id,subject_type,rule_kind,normalized_value,source_name,source_version"
  }).select("id");
  if (result.error) {
    return NextResponse.json({ error: "Trade-risk references could not be imported.", detail: result.error.message }, { status: 409 });
  }

  return NextResponse.json({
    imported: payload.length,
    sourceName,
    sourceVersion,
    updatedAt: sourceUpdatedAt?.toISOString() ?? null,
    note: "Each row is an exact-match reference, not a legal designation. Review full identifiers, jurisdiction and effective dates. The stored permission attestation is attributable to this user."
  }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
