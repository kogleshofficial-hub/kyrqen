import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sealed shipment archive" };
export const dynamic = "force-dynamic";

export default async function ShipmentVaultPage() {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");
  const { data: organizations, error } = await supabase.from("organizations").select("id, name").order("created_at", { ascending: true });
  if (error) return <main className="dashboard-shell"><section className="dashboard-main"><div className="dashboard-alert" role="alert">Workspace access could not be checked.</div></section></main>;
  const ids = (organizations ?? []).map((item) => item.id);
  if (!ids.length) redirect("/dashboard");
  const [shipmentsResult, documentsResult, auditResult] = await Promise.all([
    supabase.from("shipments").select("id, organization_id, reference, tracking_number, carrier, vessel_or_flight_number, origin_port, destination_port, container_numbers, gross_weight, weight_unit, status, created_at, updated_at").in("organization_id", ids).order("created_at", { ascending: false }).limit(200),
    supabase.from("documents").select("id, organization_id, shipment_id, file_name, document_type, extraction_review_status, approved_at, created_at").in("organization_id", ids).order("created_at", { ascending: false }).limit(500),
    supabase.from("audit_logs").select("id, organization_id, actor_id, action, entity_type, entity_id, created_at").in("organization_id", ids).order("created_at", { ascending: false }).limit(500)
  ]);
  const shipments = shipmentsResult.data ?? [];
  const docs = documentsResult.data ?? [];
  const audits = auditResult.data ?? [];
  const errors = [shipmentsResult.error, documentsResult.error, auditResult.error].filter(Boolean).length;
  return <main className="dashboard-shell">
    <header className="dashboard-header"><Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link><div className="dashboard-user"><span>{auth.user.email}</span><Link className="button button-secondary" href="/workspace/queue">Triage queue</Link></div></header>
    <section className="dashboard-main">
      <div className="eyebrow">TRADE OPERATIONS / RECORDS</div><div className="dashboard-title-row"><div><h1>Shipment archive</h1><p className="dashboard-subtitle">Approved shipment records, source documents and available audit events.</p></div></div>
      {errors ? <div className="dashboard-alert" role="alert">Some archive records could not be loaded. The table may be incomplete.</div> : null}
      <div className="dashboard-metrics"><div className="metric-card"><span>Shipment records</span><strong>{shipments.length}</strong><small>Latest 200 accessible records</small></div><div className="metric-card"><span>Approved documents</span><strong>{docs.filter((item) => item.extraction_review_status === "approved").length}</strong><small>Latest 500 source records</small></div><div className="metric-card"><span>Audit events</span><strong>{audits.length}</strong><small>Latest 500 workspace events</small></div><div className="metric-card"><span>Source coverage</span><strong>{shipments.length ? Math.round(new Set(docs.filter((item) => item.shipment_id).map((item) => item.shipment_id)).size / shipments.length * 100) + "%" : "—"}</strong><small>Records with at least one linked document</small></div></div>
      <section className="panel"><div className="panel-header"><h2>Shipment ledger</h2><span>{shipments.length} RECORDS</span></div><div className="shipment-table-wrap"><table className="shipment-table"><thead><tr><th>REFERENCE</th><th>ROUTE</th><th>CARRIER / VOYAGE</th><th>CONTAINERS</th><th>GROSS WEIGHT</th><th>STATUS</th><th>CREATED</th><th></th></tr></thead><tbody>{shipments.length ? shipments.map((shipment) => <tr key={shipment.id}><td>{shipment.reference ?? shipment.tracking_number ?? "Unreferenced"}</td><td>{shipment.origin_port ?? "—"} to {shipment.destination_port ?? "—"}</td><td>{[shipment.carrier, shipment.vessel_or_flight_number].filter(Boolean).join(" / ") || "—"}</td><td>{shipment.container_numbers?.length ?? 0}</td><td>{shipment.gross_weight ? Number(shipment.gross_weight).toLocaleString("en-US") + " " + (shipment.weight_unit ?? "") : "—"}</td><td><span className="status-tag">{String(shipment.status).replaceAll("_", " ")}</span></td><td>{new Date(shipment.created_at).toLocaleDateString("en-GB", { timeZone: "Asia/Kuala_Lumpur" })}</td><td><Link className="button button-quiet" href={"/workspace/shipments/" + shipment.id}>Open record</Link></td></tr>) : <tr><td className="table-empty" colSpan={8}>No shipment records are available in these workspaces.</td></tr>}</tbody></table></div></section>
      <section className="panel" style={{ marginTop: 18 }}><div className="panel-header"><h2>Recent audit activity</h2><span>{audits.length} EVENTS</span></div><div className="protection-list">{audits.slice(0, 30).map((event) => <article className="protection-list-item" key={event.id}><div><strong>{event.action.replaceAll("_", " ")}</strong><p>{event.entity_type.replaceAll("_", " ")}{event.entity_id ? " · " + event.entity_id : ""}</p><small>{new Date(event.created_at).toLocaleString("en-GB", { timeZone: "Asia/Kuala_Lumpur" })} MYT</small></div></article>)}{!audits.length ? <p className="protection-empty">No audit events are available.</p> : null}</div></section>
      <p className="upload-note">The archive is read-only. It shows records and audit events returned by the workspace database. Retention duration and immutability depend on the configured database and backup policy.</p>
    </section>
  </main>;
}
