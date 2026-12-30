import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import WebhookIntegrationWorkbench from "@/components/WebhookIntegrationWorkbench";

export const metadata: Metadata = { title: "Integrations" };
export const dynamic = "force-dynamic";

export default async function IntegrationsPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: organizations, error } = await supabase
    .from("organizations")
    .select("id, name, slug")
    .order("created_at", { ascending: true });
  if (error) {
    return (
      <main className="dashboard-shell">
        <header className="dashboard-header">
          <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
          <Link className="button button-secondary" href="/dashboard">Operations overview</Link>
        </header>
        <section className="dashboard-main"><div className="dashboard-alert" role="alert">Workspace integration settings could not be loaded.</div></section>
      </main>
    );
  }

  const orgs = (organizations ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    slug: item.slug
  }));
  const inboundDomain = process.env.KYRQEN_INBOUND_DOMAIN?.trim().toLowerCase() || null;
  const inboundProviderConfigured = Boolean(
    (process.env.POSTMARK_INBOUND_USERNAME?.trim() && process.env.POSTMARK_INBOUND_PASSWORD)
    || (process.env.RESEND_WEBHOOK_SECRET?.trim() && process.env.RESEND_API_KEY?.trim())
  );

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <nav className="ops-header-nav" aria-label="Workspace navigation">
          <Link href="/workspace/queue">Triage queue</Link>
          <Link href="/workspace/protection">Financial protection</Link>
          <Link href="/workspace/supplier-risk">Supplier signals</Link>
          <Link href="/workspace/invoice-audit">Invoice audit</Link>
          <Link href="/workspace/cost-recovery">Cost recovery</Link>
          <Link className="is-current" href="/workspace/integrations">Integrations</Link>
          <Link href="/dashboard">Operations overview</Link>
        </nav>
        <div className="dashboard-user"><span>{authData.user.email}</span></div>
      </header>
      <section className="dashboard-main protection-main">
        <WebhookIntegrationWorkbench organizations={orgs} inboundDomain={inboundDomain} inboundProviderConfigured={inboundProviderConfigured} />
      </section>
    </main>
  );
}
