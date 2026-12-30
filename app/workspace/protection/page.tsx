import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import FinancialProtectionWorkbench from "@/components/FinancialProtectionWorkbench";
import { createClient } from "@/lib/supabase/server";
import { signOutAction } from "@/app/actions";
import { dynamicTable } from "@/lib/supabase/dynamic";

export const metadata: Metadata = { title: "Financial protection" };
export const dynamic = "force-dynamic";

function rows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    : [];
}

export default async function FinancialProtectionPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: organizations, error: organizationError } = await supabase
    .from("organizations").select("id, name, slug").order("created_at", { ascending: true });

  if (organizationError) {
    return (
      <main className="dashboard-shell">
        <header className="dashboard-header">
          <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
          <Link className="button button-secondary" href="/dashboard">Operations overview</Link>
        </header>
        <section className="dashboard-main">
          <div className="dashboard-alert" role="alert">Workspace data could not be loaded. Refresh the page or check workspace membership.</div>
        </section>
      </main>
    );
  }

  const orgs = organizations ?? [];
  const organizationIds = orgs.map((organization) => organization.id);
  if (!organizationIds.length) redirect("/dashboard");

  const [
    shipmentResult,
    documentResult,
    riskRulesResult,
    tariffEntriesResult,
    watchesResult,
    alertsResult,
    preflightRunsResult,
    decisionsResult
  ] = await Promise.all([
    supabase.from("shipments")
      .select("id, organization_id, reference, tracking_number, carrier, vessel_or_flight_number, destination_port, container_numbers, status")
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("documents")
      .select("id, organization_id, shipment_id, document_type, file_name, extracted_data, field_evidence, extraction_review_status, created_at")
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(200),
    dynamicTable(supabase, "organization_trade_risk_rules")
      .select("id, organization_id, subject_type, rule_kind, match_value, jurisdiction, source_name, source_url, source_version, source_updated_at, active, created_at")
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(500),
    dynamicTable(supabase, "organization_tariff_entries")
      .select("id, organization_id, jurisdiction, tariff_code, description, duty_rate, duty_type, currency, effective_from, effective_until, source_name, source_url, source_version")
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(100),
    dynamicTable(supabase, "shipment_free_time_watches")
      .select("id, organization_id, shipment_id, source_document_id, container_number, charge_type, start_event_type, start_at, free_time_expires_at, free_days, timezone, currency, daily_rate_tiers, terms_reference, note, status, created_at")
      .in("organization_id", organizationIds)
      .order("free_time_expires_at", { ascending: true })
      .limit(300),
    dynamicTable(supabase, "shipment_free_time_alerts")
      .select("id, organization_id, shipment_id, watch_id, stage, due_at, created_at, acknowledged_at, acknowledged_by")
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(300),
    dynamicTable(supabase, "document_customs_preflight_runs")
      .select("id, organization_id, document_id, engine, engine_version, score, status, findings, created_at")
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(150),
    dynamicTable(supabase, "document_trade_risk_decisions")
      .select("id, organization_id, document_id, preflight_run_id, decision, decision_note, decided_by, decided_at")
      .in("organization_id", organizationIds)
      .order("decided_at", { ascending: false })
      .limit(150)
  ]);

  const queryErrors = [
    shipmentResult.error, documentResult.error, riskRulesResult.error,
    tariffEntriesResult.error, watchesResult.error, alertsResult.error,
    preflightRunsResult.error, decisionsResult.error
  ].filter(Boolean);

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <nav className="ops-header-nav" aria-label="Workspace navigation">
          <Link href="/workspace/queue">Triage queue</Link>
          <Link className="is-current" href="/workspace/protection">Financial protection</Link>
          <Link href="/workspace/supplier-risk">Supplier signals</Link>
          <Link href="/workspace/invoice-audit">Invoice audit</Link>
          <Link href="/workspace/cost-recovery">Cost recovery</Link>
          <Link href="/workspace/integrations">Integrations</Link>
          <Link href="/dashboard">Operations overview</Link>
        </nav>
        <div className="dashboard-user">
          <span>{authData.user.email}</span>
          <form action={signOutAction}><button className="button button-secondary" type="submit">Sign out</button></form>
        </div>
      </header>
      <section className="dashboard-main protection-main">
        {queryErrors.length ? (
          <div className="dashboard-alert" role="alert">
            Some protection data could not be loaded completely. Refresh before making a trade-risk decision or changing free-time settings.
          </div>
        ) : null}
        <FinancialProtectionWorkbench
          organizations={orgs as unknown as Record<string, unknown>[]}
          shipments={(shipmentResult.data ?? []) as unknown as Record<string, unknown>[]}
          documents={(documentResult.data ?? []) as unknown as Record<string, unknown>[]}
          riskRules={rows(riskRulesResult.data)}
          tariffEntries={rows(tariffEntriesResult.data)}
          watches={rows(watchesResult.data)}
          alerts={rows(alertsResult.data)}
          preflightRuns={rows(preflightRunsResult.data)}
          decisions={rows(decisionsResult.data)}
        />
      </section>
    </main>
  );
}
