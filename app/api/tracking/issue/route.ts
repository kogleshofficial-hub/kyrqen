import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  shipmentId: z.string().uuid()
});

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function sameOrigin(request: Request): boolean {
  if (request.headers.get("x-kyrqen-request") !== "1") return false;

  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    // Compare with the host receiving this request. A fixed canonical app URL
    // incorrectly rejects legitimate requests from Vercel preview deployments.
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function publicAppOrigin(request: Request): string {
  // Preview links must point back to the same preview deployment being tested.
  if (process.env.VERCEL_ENV === "preview") {
    return new URL(request.url).origin;
  }

  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (configured) {
    try {
      const url = new URL(configured);
      const isLoopback = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
      if ((url.protocol === "https:" || url.protocol === "http:") && !isLoopback) {
        return url.origin;
      }
    } catch {
      // Fall back to the origin that received the request.
    }
  }

  return new URL(request.url).origin;
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Request verification failed." }, 403);

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "A JSON request body is required." }, 400);
  }

  const parsed = RequestSchema.safeParse(payload);
  if (!parsed.success) return json({ error: "A valid shipmentId is required." }, 400);

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select("id, organization_id")
    .eq("id", parsed.data.shipmentId)
    .maybeSingle();

  if (shipmentError || !shipment) return json({ error: "Shipment not found in an accessible workspace." }, 404);

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", shipment.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError || !membership) return json({ error: "Workspace membership could not be verified." }, 403);
  if (!["owner", "admin", "ops"].includes(membership.role)) {
    return json({ error: "Your workspace role cannot enable public tracking." }, 403);
  }

  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");

  const { error: registrationError } = await supabase.rpc("register_kyrqen_tracking_token", {
    p_shipment_id: shipment.id,
    p_token_hash: tokenHash
  });

  if (registrationError) {
    console.error("[Kyrqen] Tracking token registration failed:", registrationError.code);
    return json({
      error: registrationError.code === "55000"
        ? "A source document must be approved before public tracking can be enabled."
        : "Public tracking could not be enabled."
    }, registrationError.code === "55000" ? 409 : 500);
  }

  const appUrl = publicAppOrigin(request);
  const trackingUrl = new URL("/track/" + token, appUrl).toString();
  return json({ success: true, trackingUrl }, 201);
}
