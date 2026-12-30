import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ChargeKinds = [
  "quoted_freight",
  "vendor_freight",
  "fuel_surcharge",
  "currency_adjustment",
  "peak_season_surcharge",
  "chassis",
  "port_storage",
  "customs_inspection",
  "fumigation",
  "demurrage",
  "detention",
  "handling",
  "other"
] as const;

const Directions = [
  "customer_quote",
  "vendor_invoice",
  "pass_through",
  "customer_invoice"
] as const;

const RequestSchema = z.object({
  organizationId: z.string().uuid(),
  shipmentId: z.string().uuid(),
  chargeKind: z.enum(ChargeKinds),
  direction: z.enum(Directions),
  description: z.string().trim().min(2).max(500),
  amount: z.number().finite().min(0).max(1_000_000_000_000_000),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  referenceNumber: z.string().trim().max(160).nullable().optional(),
  sourceDocumentId: z.string().uuid().nullable().optional(),
  evidenceNote: z.string().trim().max(2000).nullable().optional(),
  incurredAt: z.string().datetime({ offset: true }).nullable().optional()
}).strict();

const WRITE_ROLES = new Set([
  "owner", "admin", "org_admin", "ops", "senior_operator", "finance"
]);

const MAX_REQUEST_BYTES = 128_000;

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin requests are not accepted." }, { status: 403 });
  }

  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return NextResponse.json({ error: "The request must use application/json." }, { status: 415 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "The request is larger than the permitted charge size." }, { status: 413 });
  }

  const bodyText = await request.text().catch(() => "");
  if (new TextEncoder().encode(bodyText).byteLength > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "The request is larger than the permitted charge size." }, { status: 413 });
  }

  let body: unknown = null;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return NextResponse.json({ error: "The request body must contain valid JSON." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "The charge record is invalid.", details: parsed.error.flatten() }, { status: 400 });
  }
  const input = parsed.data;

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", input.organizationId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (membershipError || !membership || !WRITE_ROLES.has(String(membership.role))) {
    return NextResponse.json({ error: "Your workspace role cannot record financial charge evidence." }, { status: 403 });
  }

  const [shipmentResult, documentResult] = await Promise.all([
    supabase.from("shipments")
      .select("id")
      .eq("id", input.shipmentId)
      .eq("organization_id", input.organizationId)
      .maybeSingle(),
    input.sourceDocumentId
      ? supabase.from("documents")
          .select("id, extraction_review_status")
          .eq("id", input.sourceDocumentId)
          .eq("organization_id", input.organizationId)
          .eq("shipment_id", input.shipmentId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null })
  ]);

  if (shipmentResult.error || !shipmentResult.data) {
    return NextResponse.json({ error: "Shipment is unavailable in this workspace." }, { status: 404 });
  }
  if (input.sourceDocumentId && (documentResult.error || !documentResult.data)) {
    return NextResponse.json({ error: "Source document is unavailable in this workspace." }, { status: 404 });
  }

  const inserted = await dynamicTable(supabase, "shipment_financial_charge_items")
    .insert({
      organization_id: input.organizationId,
      shipment_id: input.shipmentId,
      charge_kind: input.chargeKind,
      direction: input.direction,
      description: input.description,
      amount: input.amount,
      currency: input.currency,
      reference_number: input.referenceNumber || null,
      source_document_id: input.sourceDocumentId || null,
      evidence_note: input.evidenceNote || null,
      incurred_at: input.incurredAt ? new Date(input.incurredAt).toISOString() : null,
      recorded_by: user.id
    })
    .select("id, organization_id, shipment_id, charge_kind, direction, description, amount, currency, reference_number, source_document_id, incurred_at, created_at")
    .single();

  if (inserted.error || !inserted.data) {
    return NextResponse.json({ error: "Financial charge evidence could not be saved." }, { status: 500 });
  }

  const sourceDocument = documentResult.data as { extraction_review_status?: string } | null;
  return NextResponse.json({
    charge: inserted.data,
    sourceDocumentReviewStatus: sourceDocument?.extraction_review_status ?? null,
    note: "Recorded as source evidence only. No payment was blocked, no customer invoice was issued and no approved shipment was changed."
  }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
