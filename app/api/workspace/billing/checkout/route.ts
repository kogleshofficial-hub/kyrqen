import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Schema = z.object({
  organizationId: z.string().uuid(),
  plan: z.enum(["growth","enterprise"])
}).strict();

const MANAGER_ROLES = new Set(["owner","admin","org_admin"]);

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const priceGrowth = process.env.STRIPE_PRICE_GROWTH?.trim();
  const priceEnterprise = process.env.STRIPE_PRICE_ENTERPRISE?.trim();

  if (!stripeSecret || !appUrl || !priceGrowth || !priceEnterprise) {
    return json({ error: "Stripe billing is not configured for this deployment. No plan changes were made." }, 503);
  }

  const raw = await request.json().catch(() => null);
  const parsed = Schema.safeParse(raw);
  if (!parsed.success) return json({ error: "Choose a valid workspace and plan." }, 400);

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return json({ error: "Authentication required." }, 401);

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", parsed.data.organizationId)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (membershipError) return json({ error: "Workspace access could not be verified." }, 500);
  if (!membership || !MANAGER_ROLES.has(String(membership.role))) {
    return json({ error: "Only workspace owners and administrators can manage billing." }, 403);
  }

  const { data: organization, error: orgError } = await supabase
    .from("organizations")
    .select("id,name,stripe_customer_id,plan_tier")
    .eq("id", parsed.data.organizationId)
    .maybeSingle();

  if (orgError || !organization) return json({ error: "Workspace not found." }, 404);

  const priceId = parsed.data.plan === "growth" ? priceGrowth : priceEnterprise;
  const successUrl = new URL("/workspace/team?billing=success", appUrl).toString();
  const cancelUrl = new URL("/workspace/team?billing=cancelled", appUrl).toString();
  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("line_items[0][price]", priceId);
  form.set("line_items[0][quantity]", "1");
  form.set("success_url", successUrl);
  form.set("cancel_url", cancelUrl);
  form.set("client_reference_id", organization.id);
  form.set("metadata[organization_id]", organization.id);
  form.set("metadata[requested_plan]", parsed.data.plan);
  form.set("subscription_data[metadata][organization_id]", organization.id);
  form.set("subscription_data[metadata][requested_plan]", parsed.data.plan);
  if (organization.stripe_customer_id) form.set("customer", organization.stripe_customer_id);
  else form.set("customer_email", auth.user.email ?? "");

  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + stripeSecret,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: form,
    cache: "no-store",
    signal: AbortSignal.timeout(12_000)
  }).catch(() => null);

  if (!response) return json({ error: "Stripe Checkout could not be reached. Try again." }, 502);
  const payload = await response.json().catch(() => null);
  if (!response.ok || typeof payload?.url !== "string") {
    console.error("[Kyrqen billing] Checkout session creation failed:", response.status);
    return json({ error: "Stripe could not create a checkout session. No plan change was made." }, 502);
  }

  return json({ success: true, checkout_url: payload.url }, 200);
}
