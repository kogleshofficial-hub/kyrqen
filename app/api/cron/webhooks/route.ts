import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptWebhookSecret } from "@/lib/security/webhookSecrets";
import { postSignedWebhook, resolvePublicHttpsWebhook } from "@/lib/security/signedWebhookDelivery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type ClaimedDelivery = {
  id: string;
  organization_id: string;
  endpoint_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  attempt_count: number;
};

type Endpoint = {
  id: string;
  endpoint_url: string;
  encrypted_secret: string;
  secret_iv: string;
  secret_auth_tag: string;
  enabled: boolean;
};

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  const authorization = request.headers.get("authorization") ?? "";
  if (!secret || !authorization.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(secret);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET?.trim() || !process.env.KYRQEN_WEBHOOK_ENCRYPTION_KEY?.trim()) {
    return json({ error: "Webhook delivery worker is not configured." }, 503);
  }
  if (!authorized(request)) return json({ error: "Unauthorized." }, 401);

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("claim_kyrqen_webhook_outbox", { p_limit: 25 });
  if (error) {
    console.error("[Kyrqen webhooks] Outbox claim failed:", error.code);
    return json({ error: "Webhook outbox could not be claimed." }, 500);
  }

  const deliveries = (data ?? []) as ClaimedDelivery[];
  let delivered = 0;
  let retrying = 0;
  let failed = 0;

  for (const delivery of deliveries) {
    let success = false;
    let httpStatus: number | null = null;
    let errorCode = "delivery_failed";

    try {
      const { data: endpoint, error: endpointError } = await admin
        .from("organization_webhook_endpoints")
        .select("id,endpoint_url,encrypted_secret,secret_iv,secret_auth_tag,enabled")
        .eq("id", delivery.endpoint_id)
        .eq("organization_id", delivery.organization_id)
        .maybeSingle();

      if (endpointError || !endpoint) {
        errorCode = "ENDPOINT_NOT_FOUND";
      } else if (!(endpoint as Endpoint).enabled) {
        errorCode = "ENDPOINT_DISABLED";
      } else {
        const destination = await resolvePublicHttpsWebhook((endpoint as Endpoint).endpoint_url);
        const secret = decryptWebhookSecret({
          ciphertext: (endpoint as Endpoint).encrypted_secret,
          iv: (endpoint as Endpoint).secret_iv,
          authTag: (endpoint as Endpoint).secret_auth_tag
        });
        const response = await postSignedWebhook(destination, secret, delivery.payload);
        httpStatus = response.status;
        success = response.status >= 200 && response.status < 300;
        errorCode = success ? "" : "HTTP_" + response.status;
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "delivery_failed";
      errorCode = message.includes("private") || message.includes("not allowed") || message.includes("HTTPS")
        ? "DESTINATION_REJECTED"
        : message.includes("encryption") || message.includes("secret")
          ? "SIGNING_SECRET_UNAVAILABLE"
          : "NETWORK_OR_RESPONSE_ERROR";
      console.error("[Kyrqen webhooks] Delivery attempt failed:", delivery.id, errorCode);
    }

    const { data: finished, error: finishError } = await admin.rpc("finish_kyrqen_webhook_delivery", {
      p_outbox_id: delivery.id,
      p_success: success,
      p_http_status: httpStatus,
      p_error_code: success ? null : errorCode
    });

    if (finishError) {
      failed += 1;
      console.error("[Kyrqen webhooks] Delivery status update failed:", delivery.id, finishError.code);
      continue;
    }

    const status = (finished as { status?: string } | null)?.status;
    if (status === "delivered") delivered += 1;
    else if (status === "retry") retrying += 1;
    else failed += 1;
  }

  return json({
    success: failed === 0,
    scanned: deliveries.length,
    delivered,
    retrying,
    failed
  });
}
