import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import TeamManagement from "@/components/TeamManagement";

export const metadata: Metadata = { title: "Team & Access" };
export const dynamic = "force-dynamic";

type Organization = {
  id: string;
  name: string;
  slug: string;
  retention_days: number;
  plan_tier: string;
  billing_status: string;
  billing_period_end: string | null;
};
type Membership = {
  organization_id: string;
  user_id: string;
  role: string;
  created_at: string;
};

export default async function WorkspaceTeamPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: organizationsData, error: organizationsError } = await supabase
    .from("organizations")
    .select("id,name,slug,retention_days,plan_tier,billing_status,billing_period_end")
    .order("created_at", { ascending: true });

  if (organizationsError) {
    return (
      <main className="team-shell">
        <div className="dashboard-alert">Workspace access could not be loaded. Refresh and try again.</div>
      </main>
    );
  }

  const organizations = (organizationsData ?? []) as Organization[];
  const ids = organizations.map((organization) => organization.id);
  if (!ids.length) redirect("/dashboard");

  const { data: membershipData, error: membershipError } = await supabase
    .from("organization_members")
    .select("organization_id,user_id,role,created_at")
    .in("organization_id", ids)
    .order("created_at", { ascending: true })
    .limit(500);

  if (membershipError) {
    return (
      <main className="team-shell">
        <div className="dashboard-alert">Workspace membership could not be loaded.</div>
      </main>
    );
  }

  const allMemberships = (membershipData ?? []) as Membership[];
  const managerRoles = new Set(["owner", "admin", "org_admin"]);
  const managedIds = new Set(
    allMemberships
      .filter((membership) => membership.user_id === authData.user.id && managerRoles.has(membership.role))
      .map((membership) => membership.organization_id)
  );

  if (!managedIds.size) redirect("/dashboard");

  const members = allMemberships.filter((membership) => managedIds.has(membership.organization_id));
  const admin = createAdminClient();
  const directory = await Promise.all(members.map(async (membership) => {
    const { data, error } = await admin.auth.admin.getUserById(membership.user_id);
    const user = error ? null : data.user;
    return {
      ...membership,
      email: user?.email ?? null,
      email_confirmed: Boolean(user?.email_confirmed_at),
      is_owner: membership.role === "owner"
    };
  }));

  return (
    <TeamManagement
      organizations={organizations.filter((organization) => managedIds.has(organization.id))}
      members={directory}
      currentUserId={authData.user.id}
    />
  );
}
