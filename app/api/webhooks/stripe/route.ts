import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type StripeEvent = {
  id?: string;
  type?: string;
  data?: { object?: Record<string, unknown> };
};

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}

function verifyStripeSignature(raw: string, header: string, secret: string): boolean {
  const parts = header.split(",").map((part) => part.trim());
  const timestamp = parts.find((part) => part.startsWith("t="))?.slice(2);
  const signatures = parts.filter((part) => part.startsWith("v1=")).map((part) => part.slice(3));
  if (!timestamp || !/^\d+$/.test(timestamp) || !signatures.length) return false;

  const time = Number(timestamp);
  if (!Number.isSafeInteger(time) || Math.abs(Math.floor(Date.now() / 1000) - time) > 300) return false;

  const expected = createHmac("sha256", secret).update(timestamp + "." + raw).digest();
  return signatures.some((value) => {
    if (!/^[0-9a-f]{64}$/i.test(value)) return false;
    const supplied = Buffer.from(value, "hex");
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  });
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function metadataId(object: Record<string, unknown>): string | null {
  const metadata = asObject(object.metadata);
  return typeof metadata.organization_id === "string" ? metadata.organization_id : null;
}

function subscriptionPriceId(subscription: Record<string, unknown>): string | null {
  const items = asObject(subscription.items);
  const data = Array.isArray(items.data) ? items.data : [];
  const first = asObject(data[0]);
  const price = asObject(first.price);
  return typeof price.id === "string" ? price.id : null;
}

function planForPrice(priceId: string | null): "growth" | "enterprise" | null {
  if (priceId && priceId === process.env.STRIPE_PRICE_GROWTH?.trim()) return "growth";
  if (priceId && priceId === process.env.STRIPE_PRICE_ENTERPRISE?.trim()) return "enterprise";
  return null;
}

async function fetchStripeSubscription(id: string, secret: string): Promise<Record<string, unknown>> {
  const response = await fetch("https://api.stripe.com/v1/subscriptions/" + encodeURIComponent(id), {
    headers: { Authorization: "Bearer " + secret },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000)
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || typeof body !== "object") throw new Error("stripe_subscription_lookup_failed");
  return body as Record<string, unknown>;
}

async function findOrganizationId(
  admin: ReturnType<typeof createAdminClient>,
  subscription: Record<string, unknown>
): Promise<string | null> {
  const fromMetadata = metadataId(subscription);
  if (fromMetadata) return fromMetadata;

  const subscriptionId = typeof subscription.id === "string" ? subscription.id : null;
  const customerId = typeof subscription.customer === "string" ? subscription.customer : null;
  if (subscriptionId) {
    const bySubscription = await admin.from("organizations").select("id").eq("stripe_subscription_id", subscriptionId).maybeSingle();
    if (bySubscription.data?.id) return bySubscription.data.id;
  }
  if (customerId) {
    const byCustomer = await admin.from("organizations").select("id").eq("stripe_customer_id", customerId).maybeSingle();
    if (byCustomer.data?.id) return byCustomer.data.id;
  }
  return null;
}

async function applySubscription(
  admin: ReturnType<typeof createAdminClient>,
  subscription: Record<string, unknown>,
  deleted = false
): Promise<string | null> {
  const organizationId = await findOrganizationId(admin, subscription);
  if (!organizationId) return null;

  const status = deleted ? "canceled" : String(subscription.status ?? "unpaid");
  const active = status === "active" || status === "trialing";
  const priceId = subscriptionPriceId(subscription);
  const plan = active ? planForPrice(priceId) : null;
  const customerId = typeof subscription.customer === "string" ? subscription.customer : null;
  const subscriptionId = typeof subscription.id === "string" ? subscription.id : null;
  const periodEnd = typeof subscription.current_period_end === "number"
    ? new Date(subscription.current_period_end * 1000).toISOString()
    : null;

  const { error } = await admin.from("organizations").update({
    plan_tier: plan ?? "starter_free",
    billing_status: status === "active" ? "active"
      : status === "trialing" ? "trialing"
        : status === "past_due" ? "past_due"
          : status === "canceled" ? "canceled"
            : "unpaid",
    stripe_customer_id: customerId,
    stripe_subscription_id: subscriptionId,
    billing_period_end: periodEnd
  }).eq("id", organizationId);

  if (error) throw new Error("organization_billing_update_failed");
  return organizationId;
}

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secret || !stripeSecret) return json({ error: "Stripe webhook is not configured." }, 503);

  const raw = await request.text();
  if (raw.length > 1024 * 1024) return json({ error: "Webhook payload is too large." }, 413);
  const signature = request.headers.get("stripe-signature") ?? "";
  if (!verifyStripeSignature(raw, signature, secret)) return json({ error: "Invalid Stripe signature." }, 400);

  let event: StripeEvent;
  try {
    event = JSON.parse(raw) as StripeEvent;
  } catch {
    return json({ error: "Invalid JSON webhook payload." }, 400);
  }

  if (typeof event.id !== "string" || typeof event.type !== "string") {
    return json({ error: "Stripe event identifier and type are required." }, 400);
  }

  const admin = createAdminClient();
  const { error: insertError } = await admin.from("billing_webhook_events").insert({
    provider_event_id: event.id,
    event_type: event.type,
    processing_status: "processing"
  });

  if (insertError?.code === "23505") {
    const { data: existing } = await admin.from("billing_webhook_events")
      .select("processing_status,received_at")
      .eq("provider_event_id", event.id)
      .maybeSingle();
    if (existing?.processing_status === "processed") {
      return json({ received: true, duplicate: true });
    }
    if (existing?.processing_status === "processing"
        && Date.now() - new Date(existing.received_at).getTime() < 5 * 60 * 1000) {
      return json({ received: true, duplicate: true, processing: true });
    }
    // Recover events left in processing after a worker crash. The unique event
    // ID remains the idempotency key; only the stale lease is reclaimed.
    await admin.from("billing_webhook_events")
      .update({ processing_status: "processing", received_at: new Date().toISOString(), error_code: null })
      .eq("provider_event_id", event.id);
  } else if (insertError) {
    console.error("[Kyrqen billing] Event ledger insert failed:", insertError.code);
    return json({ error: "The billing event could not be recorded." }, 500);
  }

  try {
    const object = asObject(event.data?.object);
    let organizationId: string | null = null;

    if (event.type === "checkout.session.completed") {
      const subscriptionId = typeof object.subscription === "string" ? object.subscription : null;
      if (subscriptionId) {
        const subscription = await fetchStripeSubscription(subscriptionId, stripeSecret);
        organizationId = await applySubscription(admin, subscription);
      } else {
        organizationId = metadataId(object);
      }
    } else if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated") {
      organizationId = await applySubscription(admin, object);
    } else if (event.type === "customer.subscription.deleted") {
      organizationId = await applySubscription(admin, object, true);
    } else if (event.type === "invoice.payment_failed") {
      const customerId = typeof object.customer === "string" ? object.customer : null;
      if (customerId) {
        const { data: organization } = await admin.from("organizations").select("id")
          .eq("stripe_customer_id", customerId).maybeSingle();
        organizationId = organization?.id ?? null;
        if (organizationId) {
          await admin.from("organizations").update({ billing_status: "past_due" }).eq("id", organizationId);
        }
      }
    }

    await admin.from("billing_webhook_events")
      .update({
        organization_id: organizationId,
        processing_status: "processed",
        processed_at: new Date().toISOString(),
        error_code: null
      })
      .eq("provider_event_id", event.id);

    return json({ received: true, processed: true });
  } catch (error) {
    const code = error instanceof Error ? error.message : "billing_event_processing_failed";
    await admin.from("billing_webhook_events")
      .update({ processing_status: "failed", error_code: code.slice(0,120) })
      .eq("provider_event_id", event.id);
    console.error("[Kyrqen billing] Verified Stripe event processing failed:", code);
    return json({ error: "The verified billing event could not be processed." }, 500);
  }
}
