import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({
  active: z.literal(false),
  reviewNote: z.string().trim().min(10).max(1000)
}).strict();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ ruleId: string }> }
) {
  const { ruleId } = await context.params;
  if (!z.string().uuid().safeParse(ruleId).success) {
    return NextResponse.json({ error: "Invalid trade-risk rule identifier." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A deactivation reason of 10–1,000 characters is required." }, { status: 400 });

  const current = await dynamicTable(supabase, "organization_trade_risk_rules")
    .select("id, organization_id, active")
    .eq("id", ruleId)
    .maybeSingle();
  if (current.error || !current.data) return NextResponse.json({ error: "Trade-risk rule not found." }, { status: 404 });

  const rule = current.data as Record<string, unknown>;
  const { data: membership, error: membershipError } = await supabase
    .from("organization_members").select("role")
    .eq("organization_id", String(rule.organization_id))
    .eq("user_id", user.id)
    .maybeSingle();
  if (membershipError || !membership || !["owner", "admin", "org_admin", "ops", "senior_operator"].includes(String(membership.role))) {
    return NextResponse.json({ error: "Your workspace role cannot deactivate trade-risk references." }, { status: 403 });
  }

  const updated = await dynamicTable(supabase, "organization_trade_risk_rules")
    .update({
      active: false,
      review_note: parsed.data.reviewNote,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
      rights_confirmed_by: user.id,
      rights_confirmed_at: new Date().toISOString()
    })
    .eq("id", ruleId)
    .select("id, active, review_note, updated_at")
    .maybeSingle();

  if (updated.error || !updated.data) {
    return NextResponse.json({ error: "The source rule could not be deactivated.", detail: updated.error?.message }, { status: 409 });
  }

  return NextResponse.json({ rule: updated.data }, { headers: { "Cache-Control": "no-store" } });
}
