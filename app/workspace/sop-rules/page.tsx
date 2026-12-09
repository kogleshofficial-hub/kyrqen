import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";
import SopRulesWorkbench from "@/components/SopRulesWorkbench";

export const metadata: Metadata = { title: "Client SOP rules" };
export const dynamic = "force-dynamic";

export default async function SopRulesPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: organizations, error: organizationError } = await supabase
    .from("organizations")
    .select("id, name")
    .order("created_at", { ascending: true });

  if (organizationError || !organizations?.length) redirect("/dashboard");

  const organizationIds = organizations.map((organization) => organization.id);
  const { data: memberships, error: membershipError } = await supabase
    .from("organization_members")
    .select("organization_id, role")
    .eq("user_id", authData.user.id)
    .in("organization_id", organizationIds);

  const memberIds = new Set((memberships ?? []).map((membership) => membership.organization_id));
  const visibleOrganizations = organizations.filter((organization) => memberIds.has(organization.id));
  if (!visibleOrganizations.length) redirect("/dashboard");

  const visibleIds = visibleOrganizations.map((organization) => organization.id);
  const [rulesResult] = await Promise.all([
    dynamicTable(supabase, "organization_sop_rules")
      .select("id, organization_id, name, client_field, client_value, rule_type, target_document_type, target_field, expected_text, max_variance_pct, severity, active")
      .in("organization_id", visibleIds)
      .order("created_at", { ascending: false })
      .limit(250)
  ]);

  const canManage = (memberships ?? []).some((membership) =>
    ["owner", "admin", "ops"].includes(String(membership.role))
  );

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <div className="dashboard-user">
          <Link className="button button-secondary" href="/dashboard">Operations overview</Link>
          <Link className="button button-secondary" href="/workspace/queue">Triage queue</Link>
          <span>{authData.user.email}</span>
        </div>
      </header>
      <section className="dashboard-main">
        <div className="dashboard-title-row">
          <div>
            <div className="eyebrow">WORKSPACE CONTROLS / CUSTOMER OPERATING STANDARDS</div>
            <h1>Client SOP rules</h1>
            <p className="dashboard-subtitle">Turn client-specific document requirements into repeatable checks in the shipment review lane.</p>
          </div>
        </div>
        {membershipError || rulesResult.error ? (
          <div className="dashboard-alert" role="alert">SOP configuration data could not be loaded completely. Refresh before relying on existing rules.</div>
        ) : null}
        <SopRulesWorkbench
          organizations={visibleOrganizations as { id: string; name: string }[]}
          initialRules={(rulesResult.data ?? []) as never[]}
          canManage={canManage}
        />
      </section>
    </main>
  );
}
