import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const InviteSchema = z.object({
  organizationId: z.string().uuid(),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  role: z.enum([
    "org_admin",
    "senior_operator",
    "junior_clerk",
    "auditor",
    "finance",
    "viewer"
  ])
}).strict();

const PRIVILEGED_INVITERS = new Set(["owner", "admin", "org_admin"]);

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const raw = await request.json().catch(() => null);
  const parsed = InviteSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "Check the organization, email address and selected role." }, 400);

  const { organizationId, email, role } = parsed.data;
  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError) {
    console.error("[Kyrqen] Team invitation membership check failed:", membershipError.code);
    return json({ error: "Workspace access could not be verified." }, 500);
  }
  if (!membership || !PRIVILEGED_INVITERS.has(String(membership.role))) {
    return json({ error: "Only the workspace owner or an organization administrator can invite teammates." }, 403);
  }

  const { data: organization, error: organizationError } = await supabase
    .from("organizations")
    .select("id, name")
    .eq("id", organizationId)
    .maybeSingle();

  if (organizationError || !organization) {
    return json({ error: "Workspace not found." }, 404);
  }

  const admin = createAdminClient();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const redirectTo = appUrl ? new URL("/auth/callback?next=%2Fdashboard", appUrl).toString() : undefined;
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: {
      kyrqen_organization_id: organizationId,
      kyrqen_organization_role: role,
      kyrqen_invited_by: authData.user.id
    }
  });

  if (inviteError || !invited.user) {
    const code = inviteError?.code ?? "invite_failed";
    console.error("[Kyrqen] Auth invitation failed:", code);
    return json({
      error: code === "email_exists"
        ? "This email address already has a Kyrqen account. Ask the user to sign in and request an administrator to add their existing account."
        : "The invitation email could not be created. Check the Supabase Auth email configuration and try again."
    }, 502);
  }

  const { error: membershipInsertError } = await supabase
    .from("organization_members")
    .insert({
      organization_id: organizationId,
      user_id: invited.user.id,
      role
    });

  if (membershipInsertError) {
    console.error("[Kyrqen] Membership assignment after invitation failed:", membershipInsertError.code);
    return json({
      error: "The invitation email was created, but the workspace role could not be assigned. Do not send another invite; ask an administrator to reconcile this invitation.",
      invite_created: true,
      invited_user_id: invited.user.id
    }, 500);
  }

  const { error: auditError } = await supabase.from("audit_logs").insert({
    organization_id: organizationId,
    actor_id: authData.user.id,
    action: "organization.member_invited",
    entity_type: "organization_member",
    entity_id: invited.user.id,
    metadata: {
      email,
      role,
      organization_name: organization.name,
      invitation_created: true
    }
  });

  if (auditError) console.error("[Kyrqen] Team invitation audit insert failed:", auditError.code);

  return json({
    success: true,
    invited: { email, role, user_id: invited.user.id },
    audit_logged: !auditError
  }, 201);
}


const RoleChangeSchema = z.object({
  organizationId: z.string().uuid(),
  userId: z.string().uuid(),
  role: z.enum(["org_admin", "senior_operator", "junior_clerk", "auditor", "finance", "viewer"])
}).strict();

const MemberSchema = z.object({
  organizationId: z.string().uuid(),
  userId: z.string().uuid()
}).strict();

async function requireWorkspaceAdministrator() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return { error: json({ error: "Authentication required." }, 401) } as const;
  }
  return { supabase, user: authData.user } as const;
}

export async function PATCH(request: Request) {
  const context = await requireWorkspaceAdministrator();
  if ("error" in context) return context.error;

  const raw = await request.json().catch(() => null);
  const parsed = RoleChangeSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "The organization, member or role is invalid." }, 400);

  const { data, error } = await context.supabase.rpc("change_kyrqen_member_role", {
    p_organization_id: parsed.data.organizationId,
    p_user_id: parsed.data.userId,
    p_role: parsed.data.role
  });

  if (error) {
    if (error.code === "42501") return json({ error: "Only workspace owners and administrators may change roles. The owner role cannot be edited." }, 403);
    if (error.code === "55000") return json({ error: error.message }, 409);
    if (error.code === "P0002") return json({ error: "Workspace member not found." }, 404);
    console.error("[Kyrqen] Member role update failed:", error.code);
    return json({ error: "The member role could not be updated." }, 500);
  }

  return json({ success: true, result: data });
}

export async function DELETE(request: Request) {
  const context = await requireWorkspaceAdministrator();
  if ("error" in context) return context.error;

  const raw = await request.json().catch(() => null);
  const parsed = MemberSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "The organization or member identifier is invalid." }, 400);

  const { data, error } = await context.supabase.rpc("remove_kyrqen_member", {
    p_organization_id: parsed.data.organizationId,
    p_user_id: parsed.data.userId
  });

  if (error) {
    if (error.code === "42501") return json({ error: "Only workspace owners and administrators may remove members. The owner cannot be removed." }, 403);
    if (error.code === "55000") return json({ error: error.message }, 409);
    if (error.code === "P0002") return json({ error: "Workspace member not found." }, 404);
    console.error("[Kyrqen] Member removal failed:", error.code);
    return json({ error: "The workspace member could not be removed." }, 500);
  }

  return json({ success: true, result: data });
}
