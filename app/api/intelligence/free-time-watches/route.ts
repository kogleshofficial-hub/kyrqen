import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ManageRoles = new Set(["owner", "admin", "org_admin", "ops", "senior_operator", "finance"]);
const TierSchema = z.object({
  fromDay: z.number().int().min(0).max(365),
  dailyRate: z.number().finite().nonnegative().max(10_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/)
}).strict();

const WatchSchema = z.object({
  organizationId: z.string().uuid(),
  shipmentId: z.string().uuid(),
  sourceDocumentId: z.string().uuid().nullable().optional(),
  containerNumber: z.string().trim().max(32).nullable().optional(),
  chargeType: z.enum(["demurrage", "detention", "combined"]),
  startEventType: z.enum(["eta", "ata", "discharge", "availability", "operator_confirmed"]),
  startAt: z.string().datetime({ offset: true }),
  freeTimeExpiresAt: z.string().datetime({ offset: true }),
  freeDays: z.number().int().min(0).max(90).nullable().optional(),
  timezone: z.string().min(1).max(100),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
  dailyRateTiers: z.array(TierSchema).max(12).default([]),
  termsReference: z.string().trim().max(1000).nullable().optional(),
  note: z.string().trim().max(2000).nullable().optional()
}).strict();

function validTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { data: orgs, error: orgError } = await supabase.from("organizations").select("id, name");
  if (orgError) return NextResponse.json({ error: "Workspace access could not be loaded." }, { status: 500 });
  const ids = (orgs ?? []).map((org) => org.id);
  if (!ids.length) return NextResponse.json({ watches: [], alerts: [], organizations: [] });

  const [watchResult, alertResult] = await Promise.all([
    dynamicTable(supabase, "shipment_free_time_watches")
      .select("id, organization_id, shipment_id, source_document_id, container_number, charge_type, start_event_type, start_at, free_time_expires_at, free_days, timezone, currency, daily_rate_tiers, terms_reference, note, status, created_at")
      .in("organization_id", ids).order("free_time_expires_at", { ascending: true }).limit(300),
    dynamicTable(supabase, "shipment_free_time_alerts")
      .select("id, organization_id, shipment_id, watch_id, stage, due_at, created_at, acknowledged_at, acknowledged_by")
      .in("organization_id", ids).order("created_at", { ascending: false }).limit(300)
  ]);

  if (watchResult.error || alertResult.error) {
    return NextResponse.json({ error: "Free-time protection data could not be loaded." }, { status: 500 });
  }

  const shipmentIds = [...new Set((Array.isArray(watchResult.data) ? watchResult.data : [])
    .map((watch) => String((watch as Record<string, unknown>).shipment_id)))];
  const shipmentResult = shipmentIds.length
    ? await supabase.from("shipments").select("id, reference, carrier, vessel_or_flight_number, destination_port, container_numbers").in("id", shipmentIds)
    : { data: [], error: null };

  if (shipmentResult.error) return NextResponse.json({ error: "Shipment labels could not be loaded." }, { status: 500 });

  return NextResponse.json({
    watches: Array.isArray(watchResult.data) ? watchResult.data : [],
    alerts: Array.isArray(alertResult.data) ? alertResult.data : [],
    shipments: shipmentResult.data ?? [],
    organizations: orgs ?? []
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const parsed = WatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "The free-time watch is invalid.", details: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;

  if (!validTimeZone(input.timezone)) return NextResponse.json({ error: "Choose a valid IANA time zone." }, { status: 400 });
  const startAt = new Date(input.startAt);
  const expiresAt = new Date(input.freeTimeExpiresAt);
  if (expiresAt.getTime() < startAt.getTime()) {
    return NextResponse.json({ error: "Free-time expiry cannot precede the selected milestone." }, { status: 400 });
  }
  if (input.containerNumber && !input.containerNumber.trim()) {
    return NextResponse.json({ error: "Container number cannot be blank." }, { status: 400 });
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members").select("role")
    .eq("organization_id", input.organizationId).eq("user_id", user.id).maybeSingle();
  if (membershipError || !membership || !ManageRoles.has(String(membership.role))) {
    return NextResponse.json({ error: "Your workspace role cannot create free-time watches." }, { status: 403 });
  }

  const [shipmentResult, documentResult] = await Promise.all([
    supabase.from("shipments").select("id").eq("id", input.shipmentId).eq("organization_id", input.organizationId).maybeSingle(),
    input.sourceDocumentId
      ? supabase.from("documents").select("id").eq("id", input.sourceDocumentId).eq("organization_id", input.organizationId).maybeSingle()
      : Promise.resolve({ data: null, error: null })
  ]);
  if (shipmentResult.error || !shipmentResult.data) return NextResponse.json({ error: "Shipment is unavailable in this workspace." }, { status: 404 });
  if (input.sourceDocumentId && (documentResult.error || !documentResult.data)) {
    return NextResponse.json({ error: "The source document is unavailable in this workspace." }, { status: 404 });
  }

  const tiers = [...input.dailyRateTiers].sort((a, b) => a.fromDay - b.fromDay);
  if (tiers.some((tier, index) => index > 0 && tiers[index - 1].fromDay === tier.fromDay)) {
    return NextResponse.json({ error: "Rate tiers must use unique day numbers." }, { status: 400 });
  }

  const result = await dynamicTable(supabase, "shipment_free_time_watches").insert({
    organization_id: input.organizationId,
    shipment_id: input.shipmentId,
    source_document_id: input.sourceDocumentId || null,
    container_number: input.containerNumber?.trim().toUpperCase() || null,
    charge_type: input.chargeType,
    start_event_type: input.startEventType,
    start_at: startAt.toISOString(),
    free_time_expires_at: expiresAt.toISOString(),
    free_days: input.freeDays ?? null,
    timezone: input.timezone,
    currency: input.currency ?? null,
    daily_rate_tiers: tiers,
    terms_reference: input.termsReference || null,
    note: input.note || null,
    status: "active",
    created_by: user.id,
    updated_by: user.id
  }).select("id, organization_id, shipment_id, container_number, charge_type, free_time_expires_at, status").single();

  if (result.error) return NextResponse.json({ error: "Free-time watch could not be saved.", detail: result.error.message }, { status: 500 });
  return NextResponse.json({ watch: result.data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
