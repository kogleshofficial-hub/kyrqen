import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  organizationId: z.string().uuid(),
  chargeId: z.string().uuid(),
  customerInvoiceReference: z.string().trim().min(2).max(160)
}).strict();

const WRITE_ROLES = new Set([
  "owner", "admin", "org_admin", "ops", "senior_operator", "finance"
]);
const MAX_REQUEST_BYTES = 8_000;

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin requests are not accepted." }, { status: 403 });
  }
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return NextResponse.json({ error: "The request must use application/json." }, { status: 415 });
  }
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "The request is larger than the permitted billing-reference size." }, { status: 413 });
  }
  const bodyText = await request.text().catch(() => "");
  if (new TextEncoder().encode(bodyText).byteLength > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "The request is larger than the permitted billing-reference size." }, { status: 413 });
  }
  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return NextResponse.json({ error: "The request body must contain valid JSON." }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({
      error: "A workspace, pass-through charge and customer invoice reference are required.",
      details: parsed.error.flatten()
    }, { status: 400 });
  }
  const input = parsed.data;
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", input.organizationId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (membershipError || !membership || !WRITE_ROLES.has(String(membership.role))) {
    return NextResponse.json({ error: "Your workspace role cannot record customer billing references." }, { status: 403 });
  }

  const updated = await dynamicTable(supabase, "shipment_financial_charge_items")
    .update({
      customer_billed: true,
      customer_invoice_reference: input.customerInvoiceReference
    })
    .eq("id", input.chargeId)
    .eq("organization_id", input.organizationId)
    .eq("direction", "pass_through")
    .eq("customer_billed", false)
    .select("id, organization_id, shipment_id, description, amount, currency, customer_billed, customer_invoice_reference, updated_at")
    .maybeSingle();

  if (updated.error) {
    return NextResponse.json({ error: "The billing reference could not be recorded." }, { status: 500 });
  }
  if (!updated.data) {
    return NextResponse.json({
      error: "This charge is unavailable, belongs to another workspace, or already has a customer billing reference."
    }, { status: 409 });
  }

  return NextResponse.json({
    charge: updated.data,
    note: "Customer invoice reference recorded. Kyrqen has not issued an invoice, confirmed payment, moved money or changed shipment release status."
  }, { status: 200, headers: { "Cache-Control": "no-store" } });
}
