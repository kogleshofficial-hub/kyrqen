import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Schema = z.object({
  organization_id: z.string().uuid(),
  shipment_id: z.string().uuid(),
  vessel_eta: z.string().datetime({ offset: true }).nullable(),
  free_time_days: z.number().int().min(0).max(60)
}).strict();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

export async function POST(request: Request) {
  if (request.headers.get("x-kyrqen-request") !== "1") {
    return json({ error: "Request verification failed." }, 403);
  }
  const origin = request.headers.get("origin");
  const appOrigin = process.env.NEXT_PUBLIC_APP_URL;
  if (origin && appOrigin) {
    try {
      if (new URL(origin).origin !== new URL(appOrigin).origin) {
        return json({ error: "Cross-origin requests are not accepted." }, 403);
      }
    } catch {
      return json({ error: "Invalid request origin." }, 403);
    }
  }
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 16 * 1024) return json({ error: "Free-time request is too large." }, 413);

  let body: unknown;
  try { body = await request.json(); }
  catch { return json({ error: "Expected a JSON request." }, 400); }

  const parsed = Schema.safeParse(body);
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid free-time values." }, 400);

  const input = parsed.data;
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", input.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError) return json({ error: "Unable to verify workspace permissions." }, 500);
  if (!membership || !["owner", "admin", "ops"].includes(membership.role)) {
    return json({ error: "Only workspace owners, admins or operations members can update shipment free time." }, 403);
  }

  const { data, error } = await supabase
    .from("shipments")
    .update({
      vessel_eta: input.vessel_eta,
      free_time_days: input.free_time_days,
      updated_by: authData.user.id,
      updated_at: new Date().toISOString()
    })
    .eq("organization_id", input.organization_id)
    .eq("id", input.shipment_id)
    .select("id, vessel_eta, free_time_days, demurrage_deadline")
    .maybeSingle();

  if (error) {
    console.error("[Kyrqen] Free-time update failed:", error.code);
    return json({ error: "The shipment free-time values could not be saved." }, 500);
  }
  if (!data) return json({ error: "The shipment was not found in this workspace." }, 404);

  return json({ success: true, shipment: data });
}
