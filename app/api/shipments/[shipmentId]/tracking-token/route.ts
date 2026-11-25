import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ shipmentId: string }> }
) {
  if (request.headers.get("x-kyrqen-request") !== "1") {
    return json({ error: "Request verification failed." }, 403);
  }

  const origin = request.headers.get("origin");
  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL;
  let appOrigin = new URL(request.url).origin;
  if (configuredOrigin) {
    try {
      appOrigin = new URL(configuredOrigin).origin;
    } catch {
      return json({ error: "The application URL is not configured correctly." }, 500);
    }
  }
  if (origin) {
    try {
      if (new URL(origin).origin !== appOrigin) return json({ error: "Cross-origin requests are not accepted." }, 403);
    } catch {
      return json({ error: "Invalid request origin." }, 403);
    }
  }

  const { shipmentId } = await context.params;
  if (!UUID_PATTERN.test(shipmentId)) return json({ error: "Shipment not found." }, 404);

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return json({ error: "Authentication required." }, 401);

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select("id, organization_id")
    .eq("id", shipmentId)
    .maybeSingle();

  if (shipmentError || !shipment) return json({ error: "Shipment not found in an accessible workspace." }, 404);

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", shipment.organization_id)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (membershipError) return json({ error: "Unable to verify workspace access." }, 500);
  if (!membership || !["owner", "admin", "ops"].includes(membership.role)) {
    return json({ error: "Only workspace owners, admins and operations members can issue client tracking links." }, 403);
  }

  const { data: approvedDocument, error: approvedError } = await supabase
    .from("documents")
    .select("id")
    .eq("organization_id", shipment.organization_id)
    .eq("shipment_id", shipment.id)
    .eq("extraction_review_status", "approved")
    .not("approved_at", "is", null)
    .limit(1)
    .maybeSingle();

  if (approvedError) return json({ error: "Unable to verify an approved source document." }, 500);
  if (!approvedDocument) return json({ error: "Client tracking becomes available after an authorized source document is approved." }, 409);

  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const { error: registerError } = await supabase.rpc("register_kyrqen_tracking_token", {
    p_shipment_id: shipment.id,
    p_token_hash: tokenHash
  });

  if (registerError) {
    console.error("[Kyrqen] Tracking token registration failed:", registerError.code);
    return json({ error: "A client tracking link could not be issued." }, 500);
  }

  return json({ url: appOrigin + "/track/" + rawToken });
}
