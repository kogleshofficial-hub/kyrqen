import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Supplier reliability ledger" };
export const dynamic = "force-dynamic";

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length ? text : null;
}

export default async function SupplierLedgerPage() {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");
  const { data: organizations, error } = await supabase.from("organizations").select("id, name").order("created_at", { ascending: true });
  if (error) return <main className="dashboard-shell"><section className="dashboard-main"><div className="dashboard-alert" role="alert">Workspace access could not be checked.</div></section></main>;
  const ids = (organizations ?? []).map((item) => item.id);
  if (!ids.length) redirect("/dashboard");
  const [shipmentsResult, documentsResult, findingsResult] = await Promise.all([
    supabase.from("shipments").select("id, organization_id, shipper, consignee, reference, created_at").in("organization_id", ids).order("created_at", { ascending: false }).limit(1000),
    supabase.from("documents").select("id, organization_id, shipment_id, extracted_data, document_type, extraction_review_status, created_at").in("organization_id", ids).order("created_at", { ascending: false }).limit(2000),
    supabase.from("shipment_discrepancies").select("id, organization_id, shipment_id, severity, status, discrepancy_type").in("organization_id", ids).eq("status", "open").limit(2000)
  ]);
  const supplierMap = new Map<string, { shipments: Set<string>; documents: number; openFindings: number; reviewed: number }>();
  const add = (name: string | null) => {
    if (!name) return null;
    const key = name.toLocaleLowerCase();
    if (!supplierMap.has(key)) supplierMap.set(key, { shipments: new Set(), documents: 0, openFindings: 0, reviewed: 0 });
    return supplierMap.get(key)!;
  };
  const supplierByShipment = new Map<string, string>();
  for (const shipment of shipmentsResult.data ?? []) {
    const name = clean(shipment.shipper);
    const record = add(name);
    if (record) { record.shipments.add(shipment.id); supplierByShipment.set(shipment.id, name!.toLocaleLowerCase()); }
  }
  for (const document of documentsResult.data ?? []) {
    const data = document.extracted_data && typeof document.extracted_data === "object" ? document.extracted_data as Record<string, unknown> : {};
    const name = clean(data.shipper) ?? clean(data.exporter) ?? clean(data.supplier_name);
    const key = (name ?? (document.shipment_id ? supplierByShipment.get(document.shipment_id) : null));
    if (!key) continue;
    const record = add(name ?? key);
    if (record) { record.documents += 1; if (document.extraction_review_status === "approved") record.reviewed += 1; }
  }
  for (const finding of findingsResult.data ?? []) {
    const key = supplierByShipment.get(finding.shipment_id);
    if (key && supplierMap.has(key)) supplierMap.get(key)!.openFindings += 1;
  }
  const suppliers = [...supplierMap.entries()].map(([key, value]) => ({ key, ...value })).sort((a, b) => b.openFindings - a.openFindings || b.shipments.size - a.shipments.size);
  const errorCount = [shipmentsResult.error, documentsResult.error, findingsResult.error].filter(Boolean).length;
  return <main className="dashboard-shell">
    <header className="dashboard-header"><Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link><div className="dashboard-user"><span>{auth.user.email}</span><Link className="button button-secondary" href="/workspace/queue">Triage queue</Link></div></header>
    <section className="dashboard-main">
      <div className="eyebrow">TRADE OPERATIONS / COUNTERPARTIES</div><div className="dashboard-title-row"><div><h1>Supplier ledger</h1><p className="dashboard-subtitle">A source-derived view of shipper names, linked packets and unresolved findings.</p></div></div>
      {errorCount ? <div className="dashboard-alert" role="alert">Some supplier source data could not be loaded. This ledger is incomplete until all three queries succeed.</div> : null}
      <div className="dashboard-metrics"><div className="metric-card"><span>Identified shippers</span><strong>{suppliers.length}</strong><small>Names found in shipment and document records</small></div><div className="metric-card"><span>Shipment records</span><strong>{shipmentsResult.data?.length ?? 0}</strong><small>Latest 1,000 records</small></div><div className="metric-card"><span>Open findings</span><strong>{findingsResult.data?.length ?? 0}</strong><small>Unresolved discrepancy records</small></div><div className="metric-card"><span>Approved source documents</span><strong>{(documentsResult.data ?? []).filter((item) => item.extraction_review_status === "approved").length}</strong><small>Latest 2,000 documents</small></div></div>
      <section className="panel"><div className="panel-header"><h2>Counterparty activity</h2><span>OBSERVED RECORDS, NOT A RATING</span></div><div className="shipment-table-wrap"><table className="shipment-table"><thead><tr><th>SHIPPER / EXPORTER</th><th>SHIPMENTS</th><th>DOCUMENTS</th><th>APPROVED DOCS</th><th>OPEN FINDINGS</th><th>RECORD SIGNAL</th></tr></thead><tbody>{suppliers.length ? suppliers.map((supplier) => <tr key={supplier.key}><td>{supplier.key}</td><td>{supplier.shipments.size}</td><td>{supplier.documents}</td><td>{supplier.reviewed}</td><td>{supplier.openFindings}</td><td>{supplier.openFindings ? "Review required" : "No open findings in loaded records"}</td></tr>) : <tr><td className="table-empty" colSpan={6}>No shipper names have been extracted from accessible records yet.</td></tr>}</tbody></table></div></section>
      <p className="upload-note">This is not a supplier score or ranking of reliability. It uses only the records loaded above, and does not infer fault, error rate or late-document performance without adjudicated history and verified cut-off data.</p>
    </section>
  </main>;
}
