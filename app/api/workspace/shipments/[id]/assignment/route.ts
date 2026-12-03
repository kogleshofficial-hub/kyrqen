import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dynamicTable, dynamicRpc } from "@/lib/supabase/dynamic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ManageRoles = new Set(["owner", "admin", "org_admin", "ops", "senior_operator"]);
const AssignmentSchema = z.object({
  assignedUserId: z.string().uuid().nullable()
}).strict();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

function validId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!origin || !appUrl) return true;
  try {
    return new URL(origin).origin === new URL(appUrl).origin;
  } catch {
    return false;
  }
}

async function authorize(shipmentId: string) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return { error: json({ error: "Authentication required." }, 401) };

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments").select("id, organization_id")
    .eq("id", shipmentId).maybeSingle();
  if (shipmentError || !shipment) return { error: json({ error: "Shipment not found or unavailable." }, 404) };

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members").select("role")
    .eq("organization_id", shipment.organization_id)
    .eq("user_id", authData.user.id).maybeSingle();
  if (membershipError || !membership || !ManageRoles.has(String(membership.role))) {
    return { error: json({ error: "Your workspace role cannot manage shipment assignments." }, 403) };
  }
  return { supabase, user: authData.user, shipment };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!validId(id)) return json({ error: "Invalid shipment identifier." }, 400);
  if (!sameOrigin(request)) return json({ error: "Cross-origin requests are not accepted." }, 403);
  const access = await authorize(id);
  if ("error" in access) return access.error;

  const admin = createAdminClient();
  const [assignmentResult, membershipResult] = await Promise.all([
    dynamicTable(admin, "shipment_operator_assignments")
      .select("organization_id, shipment_id, assigned_user_id, assigned_by, assigned_at")
      .eq("organization_id", access.shipment.organization_id)
      .eq("shipment_id", id).maybeSingle(),
    admin.from("organization_members").select("user_id, role")
      .eq("organization_id", access.shipment.organization_id)
      .order("role", { ascending: true }).limit(100)
  ]);
  if (assignmentResult.error || membershipResult.error) return json({ error: "Assignment data could not be loaded." }, 500);

  const eligibleRoles = new Set(["owner", "admin", "org_admin", "ops", "senior_operator", "junior_clerk"]);
  const eligibleMembers = (membershipResult.data ?? []).filter((member) => eligibleRoles.has(String(member.role)));
  const members = await Promise.all(eligibleMembers.map(async (member) => {
    const result = await admin.auth.admin.getUserById(member.user_id);
    const user = result.data.user;
    return {
      user_id: member.user_id,
      role: member.role,
      email: user?.email ?? null,
      display_name: typeof user?.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name : null
    };
  }));

  return json({
    assignment: assignmentResult.data ?? null,
    members
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!sameOrigin(request)) return json({ error: "Cross-origin requests are not accepted." }, 403);
  const { id } = await context.params;
  if (!validId(id)) return json({ error: "Invalid shipment identifier." }, 400);
  const access = await authorize(request, id);
  if ("error" in access) return access.error;

  const parsed = AssignmentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Choose a valid workspace member or clear the assignment." }, 400);

  const result = await dynamicRpc(access.supabase, "assign_kyrqen_shipment_operator", {
    p_organization_id: access.shipment.organization_id,
    p_shipment_id: id,
    p_assigned_user_id: parsed.data.assignedUserId
  });
  if (result.error) {
    const status = result.error.code === "42501" ? 403
      : result.error.code === "P0002" ? 404
        : 409;
    return json({ error: result.error.message }, status);
  }
  return json({ assignment: result.data });
}
