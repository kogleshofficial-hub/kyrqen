import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Workspace settings" };
export const dynamic = "force-dynamic";

export default async function WorkspaceSettingsPage() {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");
  const { data: organizations, error } = await supabase.from("organizations").select("id, name, slug, created_at").order("created_at", { ascending: true });
  if (error) return <main className="dashboard-shell"><section className="dashboard-main"><div className="dashboard-alert" role="alert">Workspace settings could not be loaded.</div></section></main>;
  const ids = (organizations ?? []).map((item) => item.id);
  if (!ids.length) redirect("/dashboard");
  const { data: memberships, error: membershipError } = await supabase.from("organization_members").select("organization_id, role, created_at").in("organization_id", ids);
  const memberRows = memberships ?? [];
  const roleCounts = memberRows.reduce<Record<string, number>>((counts, row) => { counts[row.role] = (counts[row.role] ?? 0) + 1; return counts; }, {});
  return <main className="dashboard-shell">
    <header className="dashboard-header"><Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link><div className="dashboard-user"><span>{auth.user.email}</span><Link className="button button-secondary" href="/workspace/queue">Triage queue</Link></div></header>
    <section className="dashboard-main">
      <div className="eyebrow">WORKSPACE / CONFIGURATION</div><div className="dashboard-title-row"><div><h1>Workspace settings</h1><p className="dashboard-subtitle">Organization access and account information currently available to this session.</p></div></div>
      {membershipError ? <div className="dashboard-alert" role="alert">Membership details could not be loaded. Ask a workspace owner to check access.</div> : null}
      <section className="panel"><div className="panel-header"><h2>Organizations</h2><span>{organizations?.length ?? 0} ACCESSIBLE</span></div><div className="protection-list">{(organizations ?? []).map((organization) => <article className="protection-list-item" key={organization.id}><div><strong>{organization.name}</strong><p>Workspace slug: {organization.slug}</p><small>Created {new Date(organization.created_at).toLocaleDateString("en-GB", { timeZone: "Asia/Kuala_Lumpur" })}</small></div><span className="status-tag">Available</span></article>)}</div></section>
      <section className="panel" style={{ marginTop: 18 }}><div className="panel-header"><h2>Member role summary</h2><span>{memberRows.length} MEMBERSHIPS</span></div><div className="dashboard-metrics" style={{ padding: 16, margin: 0 }}>{["owner", "admin", "ops", "finance", "viewer"].map((role) => <div className="metric-card" key={role}><span>{role.toUpperCase()}</span><strong>{roleCounts[role] ?? 0}</strong><small>Across accessible organizations</small></div>)}</div></section>
      <section className="panel" style={{ marginTop: 18 }}><div className="panel-header"><h2>Current account</h2><span>AUTHENTICATED SESSION</span></div><div className="upload-panel-body"><p><strong>{auth.user.email}</strong></p><p className="dashboard-subtitle">User ID: {auth.user.id}</p><p className="upload-note">Role changes, billing changes, API credentials and organization ownership are not exposed as editable controls on this page. Use an authorized administrative workflow before changing access or credentials.</p></div></section>
      <p className="upload-note">Workspace settings are currently an access overview. No settings have been changed by opening this page.</p>
    </section>
  </main>;
}
