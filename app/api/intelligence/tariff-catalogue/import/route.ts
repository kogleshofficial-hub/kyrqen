import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";
import { parseCsv } from "@/lib/intelligence/financial-protection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ManageRoles = new Set(["owner", "admin", "org_admin", "ops", "senior_operator", "finance"]);
const MAX_CSV_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 1000;
const DUTY_TYPES = new Set(["ad_valorem", "specific", "compound", "unknown"]);

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T00:00:00Z"));
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "A multipart CSV upload is required." }, { status: 400 });

  const organizationId = String(form.get("organizationId") ?? "");
  const jurisdiction = String(form.get("jurisdiction") ?? "").trim().toUpperCase();
  const sourceName = String(form.get("sourceName") ?? "").trim();
  const sourceUrl = String(form.get("sourceUrl") ?? "").trim();
  const sourceVersion = String(form.get("sourceVersion") ?? "").trim();
  const licenseAttestation = String(form.get("licenseAttestation") ?? "").trim();
  const rightsConfirmed = String(form.get("rightsConfirmed") ?? "") === "true";
  const file = form.get("file");

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId)) {
    return NextResponse.json({ error: "Choose a valid workspace." }, { status: 400 });
  }
  if (!/^[A-Z]{2}$/.test(jurisdiction)) return NextResponse.json({ error: "Jurisdiction must be an ISO alpha-2 country code." }, { status: 400 });
  if (!sourceName || sourceName.length > 160 || !sourceVersion || sourceVersion.length > 100) {
    return NextResponse.json({ error: "Source name and version are required." }, { status: 400 });
  }
  try {
    const parsedUrl = new URL(sourceUrl);
    if (parsedUrl.protocol !== "https:") throw new Error("HTTPS required");
  } catch {
    return NextResponse.json({ error: "Source URL must be a valid HTTPS URL." }, { status: 400 });
  }
  if (!rightsConfirmed || licenseAttestation.length < 20 || licenseAttestation.length > 2000) {
    return NextResponse.json({ error: "Confirm that your organisation has rights to use this dataset and provide the licence or permission basis." }, { status: 400 });
  }
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_CSV_BYTES || !file.name.toLowerCase().endsWith(".csv")) {
    return NextResponse.json({ error: "Choose a CSV file no larger than 2 MiB." }, { status: 400 });
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members").select("role")
    .eq("organization_id", organizationId).eq("user_id", user.id).maybeSingle();
  if (membershipError || !membership || !ManageRoles.has(String(membership.role))) {
    return NextResponse.json({ error: "Your workspace role cannot import tariff data." }, { status: 403 });
  }

  let rows: string[][];
  try {
    rows = parseCsv(await file.text());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid CSV." }, { status: 400 });
  }
  if (rows.length < 2 || rows.length - 1 > MAX_ROWS) {
    return NextResponse.json({ error: "The CSV must contain a header and between 1 and 1,000 tariff rows." }, { status: 400 });
  }

  const headers = rows[0].map((value) => value.trim().toLowerCase());
  const required = ["tariff_code", "description", "duty_rate", "duty_type", "currency", "effective_from", "effective_until"];
  const index = new Map(headers.map((header, position) => [header, position]));
  const missing = required.filter((key) => !index.has(key));
  if (missing.length) return NextResponse.json({ error: "Missing CSV columns: " + missing.join(", ") }, { status: 400 });

  const payload: Array<Record<string, unknown>> = [];
  for (let rowNumber = 1; rowNumber < rows.length; rowNumber += 1) {
    const row = rows[rowNumber];
    const value = (key: string) => row[index.get(key) ?? -1]?.trim() ?? "";
    const tariffCode = value("tariff_code").replace(/[. -]/g, "");
    const description = value("description");
    const rateText = value("duty_rate");
    const dutyType = value("duty_type") || "unknown";
    const currency = value("currency").toUpperCase() || null;
    const effectiveFrom = value("effective_from");
    const effectiveUntil = value("effective_until") || null;
    const rate = rateText ? Number(rateText.replace(/,/g, "")) : null;

    if (!/^\d{6}(?:\d{2}){0,2}$/.test(tariffCode)) {
      return NextResponse.json({ error: "Row " + (rowNumber + 1) + " has an invalid 6, 8 or 10 digit tariff code." }, { status: 400 });
    }
    if (description.length < 5 || description.length > 1000) {
      return NextResponse.json({ error: "Row " + (rowNumber + 1) + " has a missing or overlong description." }, { status: 400 });
    }
    if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 1000)) {
      return NextResponse.json({ error: "Row " + (rowNumber + 1) + " has an invalid duty rate." }, { status: 400 });
    }
    if (!DUTY_TYPES.has(dutyType)) return NextResponse.json({ error: "Row " + (rowNumber + 1) + " has an invalid duty type." }, { status: 400 });
    if (currency && !/^[A-Z]{3}$/.test(currency)) return NextResponse.json({ error: "Row " + (rowNumber + 1) + " has an invalid currency." }, { status: 400 });
    if (!isDate(effectiveFrom) || (effectiveUntil && !isDate(effectiveUntil))) {
      return NextResponse.json({ error: "Row " + (rowNumber + 1) + " must use YYYY-MM-DD effective dates." }, { status: 400 });
    }
    if (effectiveUntil && effectiveUntil < effectiveFrom) return NextResponse.json({ error: "Row " + (rowNumber + 1) + " ends before it becomes effective." }, { status: 400 });

    payload.push({
      organization_id: organizationId,
      jurisdiction,
      tariff_code: tariffCode,
      description,
      duty_rate: rate,
      duty_type: dutyType,
      currency,
      effective_from: effectiveFrom,
      effective_until: effectiveUntil,
      source_name: sourceName,
      source_url: sourceUrl,
      source_version: sourceVersion,
      license_attestation: licenseAttestation,
      rights_confirmed_by: user.id,
      rights_confirmed_at: new Date().toISOString()
    });
  }

  const saved = await dynamicTable(supabase, "organization_tariff_entries").upsert(payload, {
    onConflict: "organization_id,jurisdiction,tariff_code,effective_from,source_version"
  }).select("id");
  if (saved.error) return NextResponse.json({ error: "Tariff rows could not be imported.", detail: saved.error.message }, { status: 409 });

  return NextResponse.json({
    imported: payload.length,
    jurisdiction,
    sourceName,
    sourceVersion,
    note: "Entries are tenant-provided reference data with the licence attestation recorded by the importing user. Verify the tariff version and validity before applying it to a declaration."
  }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
