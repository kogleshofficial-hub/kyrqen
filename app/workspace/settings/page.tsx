import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import WorkspaceSettingsForm from "@/components/WorkspaceSettingsForm";

export const metadata: Metadata = { title: "Settings and account" };
export const dynamic = "force-dynamic";

export default async function WorkspaceSettingsPage() {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");
  const { data: organizations, error } = await supabase.from("organizations").select("id, name, slug, created_at").order("created_at", { ascending: true });
  if (error) return <main className="dashboard-shell"><section className="dashboard-main"><div className="dashboard-alert" role="alert">Workspace settings could not be loaded. Refresh and try again.</div></section></main>;
  const organization = organizations?.[0];
  if (!organization) redirect("/dashboard");
  const { data: membership } = await supabase.from("organization_members").select("role").eq("organization_id", organization.id).maybeSingle();
  const metadata = auth.user.user_metadata ?? {};
  const preferences = metadata.kyrqen_preferences ?? {};
  return <main className="dashboard-shell"><section className="dashboard-main">
    <div className="eyebrow">WORKSPACE / SETTINGS</div>
    <div className="dashboard-title-row"><div><h1>Settings &amp; Account</h1><p className="dashboard-subtitle">Update your account, company details and file checks.</p></div></div>
    <WorkspaceSettingsForm userId={auth.user.id} email={auth.user.email ?? ""} emailVerified={Boolean(auth.user.email_confirmed_at)} fullName={typeof metadata.full_name === "string" ? metadata.full_name : "Koglesh Murugan"} organizationId={organization.id} organizationName={organization.name} role={membership?.role ?? "Member"} initialPreferences={preferences} />
    <p className="upload-note">Settings are saved to your signed-in account and workspace. Your document access rules stay in place.</p>
  </section></main>;
}
