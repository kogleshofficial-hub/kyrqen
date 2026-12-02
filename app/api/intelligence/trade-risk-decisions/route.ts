import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dynamicRpc } from "@/lib/supabase/dynamic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  preflightRunId: z.string().uuid(),
  decision: z.enum(["false_positive_cleared", "escalated", "confirmed_match"]),
  decisionNote: z.string().trim().min(20).max(2000)
}).strict();

const DecisionRoles = new Set(["owner", "admin", "org_admin", "senior_operator"]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const parsed = RequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "The trade-risk decision is invalid.", details: parsed.error.flatten() }, { status: 400 });

  const result = await dynamicRpc(supabase, "record_kyrqen_trade_risk_decision", {
    p_preflight_run_id: parsed.data.preflightRunId,
    p_decision: parsed.data.decision,
    p_decision_note: parsed.data.decisionNote
  });
  if (result.error) {
    const status = result.error.code === "42501" ? 403
      : result.error.code === "P0002" ? 404
        : 409;
    return NextResponse.json({ error: result.error.message }, { status });
  }

  const decision = result.data;
  return NextResponse.json({ decision }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
