import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyCronRequest } from "@/lib/integrations/cron-auth";
import { dynamicRpc, dynamicTable } from "@/lib/supabase/dynamic";
import { decryptWebhookSecret, signWebhookPayload, safeEqualText } from "@/lib/integrations/webhook-secrets";
import { resolvePublicHttpsEndpoint } from "@/lib/integrations/webhook-endpoint";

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
  organization_id: string;
  endpoint_url: string;
  encrypted_secret: string;
  secret_iv: string;
  secret_auth_tag: string;
  secret_key_version: number;
  enabled: boolean;
};

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function authorized(request: Request, rawBody: string): boolean {
  const configured = process.env.CRON_SECRET?.trim() ?? "";
  if (!configured) return false;

  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Bearer ") && safeEqualText(header.slice(7), configured)) return true;

  return verifyCronRequest(
    configured,
    request.headers.get("x-kyrqen-cron-timestamp"),
    request.headers.get("x-kyrqen-cron-signature"),
    rawBody
  );
}

function postPinned(
  url: URL,
  address: string,
  family: 4 | 6,
  body: string,
  headers: Record<string, string>
): Promise<{ status: number; responseBytes: number }> {
  return new Promise((resolve, reject) => {
    const literalHost = isIP(url.hostname) !== 0;
    const req = httpsRequest({
      hostname: address,
      family,
      port: 443,
      method: "POST",
      path: url.pathname + url.search,
      servername: literalHost ? undefined : url.hostname,
      headers: {
        Host: url.host,
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
        ...headers
      },
      rejectUnauthorized: true,
      timeout: 10000
    }, (response) => {
      let responseBytes = 0;
      response.on("data", (chunk: Buffer | string) => {
        responseBytes += Buffer.byteLength(chunk);
        if (responseBytes > 4096) response.destroy(new Error("response_body_too_large"));
      });
      response.on("end", () => {
        const status = response.statusCode ?? 0;
        if (status >= 200 && status < 300) resolve({ status, responseBytes });
        else reject(new Error("webhook_http_" + status));
      });
      response.on("error", (error) => reject(error));
    });

    req.on("timeout", () => req.destroy(new Error("webhook_timeout")));
    req.on("error", (error) => reject(error));
    req.end(body);
  });
}

async function deliver(admin: ReturnType<typeof createAdminClient>, item: ClaimedDelivery) {
  const endpointResult = await dynamicTable(admin, "organization_webhook_endpoints")
    .select("id, organization_id, endpoint_url, encrypted_secret, secret_iv, secret_auth_tag, secret_key_version, enabled")
    .eq("id", item.endpoint_id)
    .eq("organization_id", item.organization_id)
    .maybeSingle();

  let success = false;
  let status = 0;
  let errorCode = "ENDPOINT_UNAVAILABLE";

  try {
    if (endpointResult.error || !endpointResult.data) throw new Error("ENDPOINT_UNAVAILABLE");
    const endpoint = endpointResult.data as Endpoint;
    if (!endpoint.enabled) throw new Error("ENDPOINT_DISABLED");
    if (item.event_type !== "shipment.approved") throw new Error("EVENT_TYPE_NOT_ALLOWED");

    const destination = await resolvePublicHttpsEndpoint(endpoint.endpoint_url);
    const secret = decryptWebhookSecret(endpoint);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const rawBody = JSON.stringify({
      id: item.id,
      event: item.event_type,
      organization_id: item.organization_id,
      created_at: new Date().toISOString(),
      data: item.payload
    });
    const signature = signWebhookPayload(secret, timestamp, rawBody);
    const response = await postPinned(destination.url, destination.address, destination.family, rawBody, {
      "X-Kyrqen-Event": item.event_type,
      "X-Kyrqen-Delivery": item.id,
      "X-Kyrqen-Timestamp": timestamp,
      "X-Kyrqen-Signature": signature,
      "Idempotency-Key": item.id
    });
    success = true;
    status = response.status;
    errorCode = "";
  } catch (error) {
    const message = error instanceof Error ? error.message : "DELIVERY_FAILED";
    const match = message.match(/^webhook_http_(\d{3})$/);
    if (match) status = Number(match[1]);
    errorCode = message.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 100) || "DELIVERY_FAILED";
  }

  const finish = await dynamicRpc(admin, "finish_kyrqen_webhook_delivery", {
    p_outbox_id: item.id,
    p_success: success,
    p_http_status: status || null,
    p_error_code: errorCode || null
  });
  if (finish.error) throw new Error("WEBHOOK_OUTBOX_FINISH_FAILED");
  return { id: item.id, delivered: success, httpStatus: status || null, error: success ? null : errorCode };
}

async function handle(request: Request) {
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > 1024) return json({ error: "Request body too large." }, 413);
  if (!authorized(request, rawBody)) return json({ error: "Unauthorized." }, 401);
  const admin = createAdminClient();
  const claimed = await dynamicRpc(admin, "claim_kyrqen_webhook_outbox", { p_limit: 20 });
  if (claimed.error) return json({ error: "Webhook delivery queue could not be claimed." }, 500);

  const rows = Array.isArray(claimed.data) ? claimed.data as ClaimedDelivery[] : [];
  const results = await Promise.all(rows.map(async (item) => {
    try {
      return await deliver(admin, item);
    } catch {
      return { id: item.id, delivered: false, error: "DELIVERY_PROCESSING_FAILED" };
    }
  }));
  return json({
    claimed: rows.length,
    delivered: results.filter((item) => item.delivered).length,
    failed: results.filter((item) => !item.delivered).length,
    results
  });
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
