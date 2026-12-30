import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";
import { buildSupplierRiskIndex, type SupplierRiskDiscrepancy, type SupplierRiskDocument, type SupplierRiskShipment } from "@/lib/intelligence/supplier-risk";

export const metadata: Metadata = { title: "Supplier intelligence" };
export const dynamic = "force-dynamic";

function rows<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}
function scoreLabel(score: number | null): string {
  if (score === null) return "Insufficient history";
  if (score >= 85) return "Few recorded signals";
  if (score >= 65) return "Monitor";
  return "Attention";
}
function scoreStyle(score: number | null): CSSProperties {
  if (score === null) return { color: "#a7b0bb", background: "rgba(148,163,184,.09)", borderColor: "rgba(148,163,184,.22)" };
  if (score >= 85) return { color: "#9bd7b5", background: "rgba(62,150,104,.10)", borderColor: "rgba(62,150,104,.28)" };
  if (score >= 65) return { color: "#f0c17a", background: "rgba(192,137,52,.10)", borderColor: "rgba(192,137,52,.28)" };
  return { color: "#f0a29b", background: "rgba(189,83,76,.10)", borderColor: "rgba(189,83,76,.28)" };
}
const panelStyle: CSSProperties = {
  border: "1px solid rgba(148,163,184,.18)",
  borderRadius: 14,
  background: "rgba(255,255,255,.025)",
  padding: 22
};

export default async function SupplierRiskPage() {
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
        <section className="dashboard-main"><div className="dashboard-alert" role="alert">Workspace access could not be loaded. Refresh the page or check workspace membership.</div></section>
      </main>
    );
  }

  const orgs = (organizations ?? []).map((organization) => ({ id: organization.id, name: organization.name }));
  const organizationIds = orgs.map((organization) => organization.id);
  if (!organizationIds.length) redirect("/dashboard");

  const [shipmentResult, documentResult, discrepancyResult] = await Promise.all([
    supabase.from("shipments")
      .select("id, organization_id, shipper, status", { count: "exact" })
      .in("organization_id", organizationIds).order("created_at", { ascending: false }).limit(1000),
    supabase.from("documents")
      .select("id, organization_id, shipment_id, extraction_review_status, missing_fields", { count: "exact" })
      .in("organization_id", organizationIds).order("created_at", { ascending: false }).limit(2000),
    dynamicTable(supabase, "shipment_discrepancies")
      .select("id, organization_id, shipment_id, severity, status, field_key, rule_code", { count: "exact" })
      .in("organization_id", organizationIds).order("created_at", { ascending: false }).limit(3000)
  ]);

  const queryError = shipmentResult.error || documentResult.error || discrepancyResult.error;
  const capped = (shipmentResult.count ?? 0) > 1000 || (documentResult.count ?? 0) > 2000 || (discrepancyResult.count ?? 0) > 3000;
  const index = !queryError && !capped ? buildSupplierRiskIndex({
    organizations: orgs,
    shipments: rows<SupplierRiskShipment>(shipmentResult.data),
    documents: rows<SupplierRiskDocument>(documentResult.data),
    discrepancies: rows<SupplierRiskDiscrepancy>(discrepancyResult.data)
  }) : null;

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <nav className="ops-header-nav" aria-label="Workspace navigation">
          <Link href="/workspace/queue">Triage queue</Link>
          <Link href="/workspace/protection">Financial protection</Link>
          <Link className="is-current" href="/workspace/supplier-risk">Supplier signals</Link>
          <Link href="/workspace/invoice-audit">Invoice audit</Link>
          <Link href="/workspace/cost-recovery">Cost recovery</Link>
          <Link href="/workspace/integrations">Integrations</Link>
          <Link href="/dashboard">Operations overview</Link>
        </nav>
        <div className="dashboard-user"><span>{authData.user.email}</span><form action={signOutAction}><button className="button button-secondary" type="submit">Sign out</button></form></div>
      </header>

      <section className="dashboard-main protection-main">
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 20, flexWrap: "wrap", marginBottom: 26 }}>
          <div>
            <div className="eyebrow">TRADE OPERATIONS / ENGINE 13</div>
            <h1 style={{ margin: "10px 0 8px", fontSize: "clamp(30px, 4vw, 46px)", letterSpacing: "-.045em" }}>Supplier &amp; factory signals</h1>
            <p style={{ margin: 0, maxWidth: 780, color: "#a1adba", lineHeight: 1.75 }}>Evidence from recorded shipment documents and unresolved review findings. This view surfaces patterns for operator investigation; it does not assign fault or certify a supplier.</p>
          </div>
          <Link className="button button-secondary" href="/dashboard">Back to operations ↗</Link>
        </div>

        {queryError ? <div className="dashboard-alert" role="alert">Supplier evidence could not be loaded completely. No index has been calculated. Refresh the page or check workspace access.</div> : null}
        {capped ? <div className="dashboard-alert" role="alert">The workspace history exceeds this view&apos;s safe read limit. No partial index has been calculated. A paginated enterprise report is required.</div> : null}

        {index ? (
          <>
            <div className="dashboard-metrics">
              <div className="metric-card"><span>Declared shippers</span><strong>{index.totals.supplierCount.toLocaleString("en-US")}</strong><small>Separate profiles per workspace</small></div>
              <div className="metric-card"><span>Profiles with enough evidence</span><strong>{index.totals.eligibleSupplierCount.toLocaleString("en-US")}</strong><small>At least 3 shipments and 5 reviewed documents</small></div>
              <div className="metric-card"><span>Documents reviewed</span><strong>{index.totals.reviewedDocumentCount.toLocaleString("en-US")}</strong><small>Approved or rejected by an operator</small></div>
              <div className="metric-card"><span>Open discrepancies</span><strong>{index.totals.openDiscrepancyCount.toLocaleString("en-US")}</strong><small>Recorded on linked shipment files</small></div>
            </div>

            <section style={{ ...panelStyle, marginTop: 22 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
                <div><div className="eyebrow">COUNTERPARTY EVIDENCE</div><h2 style={{ margin: "8px 0 0", fontSize: 22 }}>Observed document-handling index</h2></div>
                <span style={{ color: "#9ca8b7", fontSize: 12 }}>Read-only · {index.totals.shipmentCount.toLocaleString("en-US")} shipment records</span>
              </div>
              {index.profiles.length === 0 ? (
                <p style={{ color: "#a1adba", lineHeight: 1.7, margin: 0 }}>No shipment has a recorded shipper name yet. Profiles will appear when shipment records contain this source field.</p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table className="shipment-table" style={{ minWidth: 900 }}>
                    <thead><tr><th>WORKSPACE / DECLARED SHIPPER</th><th>SHIPMENTS</th><th>SHIPMENT EXCEPTIONS</th><th>REVIEWED DOCS</th><th>REJECTED</th><th>INCOMPLETE</th><th>OPEN EXCEPTIONS</th><th>WEIGHT / HS SIGNALS</th><th>INDEX</th></tr></thead>
                    <tbody>
                      {index.profiles.map((profile) => (
                        <tr key={profile.organizationId + ":" + profile.supplierName}>
                          <td><strong style={{ display: "block", color: "#e8edf3", fontWeight: 600 }}>{profile.supplierName}</strong><small style={{ color: "#8492a2" }}>{profile.organizationName} · {profile.evidenceLevel}</small></td>
                          <td>{profile.shipmentCount}</td>
                          <td>{profile.shipmentExceptionCount}</td>
                          <td>{profile.reviewedDocumentCount} <small style={{ color: "#8492a2" }}>({profile.pendingDocumentCount} pending)</small></td>
                          <td>{profile.rejectedDocumentCount}</td>
                          <td>{profile.incompleteDocumentCount}</td>
                          <td>{profile.openDiscrepancyCount}<small style={{ display: "block", color: "#8492a2" }}>{profile.openCriticalDiscrepancyCount} critical · {profile.openWarningDiscrepancyCount} warning</small></td>
                          <td>{profile.weightDiscrepancyCount} weight · {profile.classificationDiscrepancyCount} HS</td>
                          <td><span style={{ display: "inline-flex", alignItems: "center", padding: "5px 9px", border: "1px solid", borderRadius: 999, fontSize: 11, whiteSpace: "nowrap", ...scoreStyle(profile.indexScore) }}>{profile.indexScore === null ? "—" : profile.indexScore + " / 100"} · {scoreLabel(profile.indexScore)}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section style={{ ...panelStyle, marginTop: 18 }}>
              <div className="eyebrow">METHOD &amp; LIMITS</div>
              <h2 style={{ margin: "8px 0 12px", fontSize: 20 }}>How to interpret the signals</h2>
              <p style={{ color: "#a1adba", lineHeight: 1.75, margin: "0 0 12px" }}>The index is available only after at least {index.methodology.minimumShipments} linked shipments and {index.methodology.minimumReviewedDocuments} operator-reviewed documents for the same declared shipper in the same workspace. The calculation weights rejection rate (40%), open critical discrepancies per shipment (35%), open warnings per shipment (15%) and incomplete-document rate (10%).</p>
              <p style={{ color: "#a1adba", lineHeight: 1.75, margin: "0 0 12px" }}>{index.methodology.scoreMeaning}</p>
              <p style={{ color: "#a1adba", lineHeight: 1.75, margin: 0 }}>{index.methodology.identityMeaning}</p>
              <p style={{ color: "#a1adba", lineHeight: 1.75, margin: "12px 0 0" }}>Shipment-level exceptions are displayed separately and are not included in the score because the available data does not establish that the shipper caused them. Weight and tariff-classification discrepancy counts are retained in the profile data for further review.</p>
            </section>

            <section style={{ ...panelStyle, marginTop: 18 }}>
              <div className="eyebrow">DATA COVERAGE</div>
              <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginTop: 12 }}>
                <span style={{ color: "#cbd5df", fontSize: 13 }}>{index.totals.shipmentsWithoutShipper.toLocaleString("en-US")} shipments without a declared shipper</span>
                <span style={{ color: "#cbd5df", fontSize: 13 }}>{Math.max(0, index.totals.documentCount - index.totals.reviewedDocumentCount).toLocaleString("en-US")} linked documents not yet approved or rejected</span>
              </div>
              <p style={{ color: "#8492a2", fontSize: 12, lineHeight: 1.65, margin: "12px 0 0" }}>Profiles use recorded shipment shipper fields and linked documents only. They do not yet include external supplier master data, delivery punctuality, late-invoice frequency, factory audits or independent reference checks.</p>
            </section>
          </>
        ) : null}
      </section>
    </main>
  );
}
