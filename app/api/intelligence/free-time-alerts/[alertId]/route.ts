import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ManageRoles = new Set(["owner", "admin", "org_admin", "ops", "senior_operator", "junior_clerk", "finance"]);
const BodySchema = z.object({ acknowledged: z.literal(true) }).strict();

export async function PATCH(request: Request, context: { params: Promise<{ alertId: string }> }) {
  const { alertId } = await context.params;
  if (!UUID.test(alertId)) return NextResponse.json({ error: "Invalid alert identifier." }, { status: 400 });

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid acknowledgement request." }, { status: 400 });

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const current = await dynamicTable(supabase, "shipment_free_time_alerts")
    .select("id, organization_id, acknowledged_at")
    .eq("id", alertId)
    .maybeSingle();
  if (current.error || !current.data) return NextResponse.json({ error: "Alert not found." }, { status: 404 });

  const alert = current.data as Record<string, unknown>;
  if (alert.acknowledged_at) return NextResponse.json({ acknowledged: true, alreadyAcknowledged: true });

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members").select("role")
    .eq("organization_id", String(alert.organization_id))
    .eq("user_id", user.id)
    .maybeSingle();
  if (membershipError || !membership || !ManageRoles.has(String(membership.role))) {
    return NextResponse.json({ error: "Your workspace role cannot acknowledge this alert." }, { status: 403 });
  }

  const updated = await dynamicTable(supabase, "shipment_free_time_alerts")
    .update({ acknowledged_at: new Date().toISOString(), acknowledged_by: user.id })
    .eq("id", alertId)
    .select("id, acknowledged_at, acknowledged_by")
    .maybeSingle();
  if (updated.error || !updated.data) return NextResponse.json({ error: "The alert acknowledgement could not be saved." }, { status: 409 });

  return NextResponse.json({ acknowledged: true, alert: updated.data }, { headers: { "Cache-Control": "no-store" } });
}
