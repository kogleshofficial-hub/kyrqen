import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AeroChat } from "./aero-chat";

export const metadata: Metadata = { title: "AERO AI" };
export const dynamic = "force-dynamic";

type Organization = { id: string; name: string; slug: string };

export default async function AeroPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: rows, error } = await supabase
    .from("organizations")
    .select("id, name, slug")
    .order("created_at", { ascending: true });

  const organizations = (rows ?? []) as Organization[];

  return (
    <main className="dashboard-shell aero-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/dashboard">
          <span className="brand-symbol">K</span><span>kyrqen</span>
        </Link>
        <div className="dashboard-user">
          <Link className="button button-secondary" href="/dashboard">← Operations</Link>
          <span>{authData.user.email}</span>
        </div>
      </header>

      <section className="aero-main">
        <div className="aero-page-heading">
          <div>
            <div className="eyebrow"><span className="aero-status-dot" /> KYRQEN INTELLIGENCE / PRIVATE WORKSPACE</div>
            <h1>AERO <span>AI</span></h1>
            <p>Your reasoning assistant for trade operations, engineering and business decisions.</p>
          </div>
          <div className="aero-model-label">AERO · FIRST RELEASE</div>
        </div>

        {error ? (
          <div className="aero-empty-panel">
            <strong>Workspace data could not be loaded.</strong>
            <p>Refresh the page. If this continues, check the Kyrqen database connection.</p>
          </div>
        ) : organizations.length === 0 ? (
          <div className="aero-empty-panel">
            <strong>Create a Kyrqen workspace first.</strong>
            <p>AERO conversations are stored privately inside your organization workspace.</p>
            <Link className="button button-primary" href="/dashboard">Open operations dashboard ↗</Link>
          </div>
        ) : (
          <AeroChat organizations={organizations} />
        )}

        <p className="aero-disclaimer">
          AERO uses an open-weight model hosted by Cloudflare Workers AI under a limited free daily allowance. Do not submit confidential client data without your organisation’s approval. AERO is not an operational authority; verify critical trade, customs, legal and financial decisions with qualified people and current authoritative sources.
        </p>
      </section>
    </main>
  );
}
