import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  vesselEta: z.string().datetime().nullable(),
  freeTimeDays: z.number().int().min(0).max(90),
  demurrageDeadline: z.string().datetime().nullable()
}).strict();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function validUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function sameOrigin(request: Request): boolean {
  if (request.headers.get("x-kyrqen-request") !== "1") return false;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ shipmentId: string }> }
) {
  const { shipmentId } = await params;
  if (!validUuid(shipmentId)) return json({ error: "A valid shipment ID is required." }, 400);
  if (!sameOrigin(request)) return json({ error: "Request verification failed." }, 403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "A valid JSON request body is required." }, 400);
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: "Enter a valid ETA, a free-time allowance from 0 to 90 days, and an optional deadline." }, 400);
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const { error } = await supabase.rpc("kyrqen_update_shipment_free_time", {
    p_shipment_id: shipmentId,
    p_vessel_eta: parsed.data.vesselEta,
    p_free_time_days: parsed.data.freeTimeDays,
    p_demurrage_deadline: parsed.data.demurrageDeadline
  });

  if (error) {
    if (error.code === "P0002") return json({ error: "Shipment not found in an accessible workspace." }, 404);
    if (error.code === "42501") return json({ error: "Your workspace role cannot edit free-time dates." }, 403);
    if (error.code === "22023") return json({ error: error.message }, 400);
    console.error("[Kyrqen] Shipment free-time update failed:", error.code);
    return json({ error: "The free-time details could not be saved." }, 500);
  }

  return json({ success: true, shipmentId });
}
