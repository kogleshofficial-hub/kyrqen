import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions";
import PassThroughRecoveryWorkbench from "@/components/PassThroughRecoveryWorkbench";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";
import type { PassThroughChargeRecord } from "@/lib/intelligence/pass-through-recovery";

export const metadata: Metadata = { title: "Pass-through cost recovery" };
export const dynamic = "force-dynamic";

function rows<T = Record<string, unknown>>(value: unknown): T[] {
  return Array.isArray(value)
    ? value.filter((item) => Boolean(item) && typeof item === "object" && !Array.isArray(item)) as T[]
    : [];
}

export default async function CostRecoveryPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: organizations, error: organizationError } = await supabase
    .from("organizations")
    .select("id, name, slug")
    .order("created_at", { ascending: true });

  if (organizationError) {
    return (
      <main className="dashboard-shell">
        <header className="dashboard-header">
          <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
          <Link className="button button-secondary" href="/dashboard">Operations overview</Link>
        </header>
        <section className="dashboard-main"><div className="dashboard-alert" role="alert">Workspace access could not be loaded. Refresh the page or check workspace membership.</div></section>
      </main>
    );
  }

  const orgs = organizations ?? [];
  const organizationIds = orgs.map((organization) => organization.id);
  if (!organizationIds.length) redirect("/dashboard");

  const [shipmentResult, documentResult, chargeResult] = await Promise.all([
    supabase.from("shipments")
      .select("id, organization_id, reference", { count: "exact" })
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(1500),
    supabase.from("documents")
      .select("id, organization_id, file_name", { count: "exact" })
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(2500),
    dynamicTable(supabase, "shipment_financial_charge_items")
      .select("id, organization_id, shipment_id, direction, description, amount, currency, customer_billed, customer_invoice_reference, reference_number, source_document_id, evidence_note, created_at", { count: "exact" })
      .in("organization_id", organizationIds)
      .eq("direction", "pass_through")
      .order("created_at", { ascending: false })
      .limit(2500)
  ]);

  const queryError = shipmentResult.error || documentResult.error || chargeResult.error;
  const historyLimitReached = (shipmentResult.count ?? 0) > 1500
    || (documentResult.count ?? 0) > 2500
    || (chargeResult.count ?? 0) > 2500;

  const complete = !queryError && !historyLimitReached;
  const charges = complete ? rows<PassThroughChargeRecord>(chargeResult.data) : [];

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <nav className="ops-header-nav" aria-label="Workspace navigation">
          <Link href="/workspace/queue">Triage queue</Link>
          <Link href="/workspace/protection">Financial protection</Link>
          <Link className="is-current" href="/workspace/cost-recovery">Cost recovery</Link>
          <Link href="/workspace/invoice-audit">Invoice audit</Link>
          <Link href="/workspace/supplier-risk">Supplier signals</Link>
          <Link href="/workspace/integrations">Integrations</Link>
          <Link href="/dashboard">Operations overview</Link>
        </nav>
        <div className="dashboard-user">
          <span>{authData.user.email}</span>
          <form action={signOutAction}><button className="button button-secondary" type="submit">Sign out</button></form>
        </div>
      </header>
      <section className="dashboard-main protection-main">
        {queryError ? (
          <div className="dashboard-alert" role="alert">The shipment, document or charge ledger could not be read completely. No recovery totals have been calculated.</div>
        ) : null}
        <PassThroughRecoveryWorkbench
          organizations={orgs as unknown as Record<string, unknown>[]}
          shipments={rows(shipmentResult.data)}
          documents={rows(documentResult.data)}
          charges={charges}
          historyLimitReached={historyLimitReached}
          dataUnavailable={Boolean(queryError)}
        />
      </section>
    </main>
  );
}
