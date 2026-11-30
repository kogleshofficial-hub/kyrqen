import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Schema = z.object({
  organizationId: z.string().uuid(),
  retentionDays: z.union([z.literal(30), z.literal(90), z.literal(365)])
}).strict();

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const raw = await request.json().catch(() => null);
  const parsed = Schema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Retention must be 30, 90 or 365 days." }, { status: 400 });
  }

  const { organizationId, retentionDays } = parsed.data;
  const { data: membership, error: memberError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (memberError || !membership) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }
  if (!["owner", "admin", "org_admin"].includes(String(membership.role))) {
    return NextResponse.json({ error: "Only a workspace owner or administrator can change retention." }, { status: 403 });
  }

  const { data: organization, error: currentError } = await supabase
    .from("organizations")
    .select("retention_days")
    .eq("id", organizationId)
    .maybeSingle();

  if (currentError || !organization) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  const { error: updateError } = await supabase
    .from("organizations")
    .update({ retention_days: retentionDays })
    .eq("id", organizationId);

  if (updateError) {
    console.error("[Kyrqen] Retention policy update failed:", updateError.code);
    return NextResponse.json({ error: "The retention policy could not be updated." }, { status: 500 });
  }

  const { error: auditError } = await supabase.from("audit_logs").insert({
    organization_id: organizationId,
    actor_id: authData.user.id,
    action: "organization.retention_policy_changed",
    entity_type: "organization",
    entity_id: organizationId,
    metadata: {
      before_days: organization.retention_days,
      after_days: retentionDays
    }
  });

  if (auditError) {
    console.error("[Kyrqen] Retention policy audit insert failed:", auditError.code);
  }

  return NextResponse.json({
    success: true,
    retention_days: retentionDays,
    audit_logged: !auditError
  }, { headers: { "Cache-Control": "no-store" } });
}
