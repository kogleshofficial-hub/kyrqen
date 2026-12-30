import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";

export const metadata: Metadata = { title: "Intake inbox" };
export const dynamic = "force-dynamic";

type Notice = { id: string; title: string; body: string; created_at: string; read_at: string | null; document_ids: string[] };

export default async function IntakeInboxPage() {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");
  const { data: organizations, error } = await supabase.from("organizations").select("id, name").order("created_at", { ascending: true });
  if (error) return <main className="dashboard-shell"><section className="dashboard-main"><div className="dashboard-alert" role="alert">Workspace access could not be checked. Refresh before reviewing intake.</div></section></main>;
  const ids = (organizations ?? []).map((item) => item.id);
  if (!ids.length) redirect("/dashboard");
  const [noticeResult, pendingResult] = await Promise.all([
    dynamicTable(supabase, "organization_notifications").select("id, title, body, document_ids, created_at, read_at").in("organization_id", ids).order("created_at", { ascending: false }).limit(100),
    supabase.from("documents").select("id", { count: "exact", head: true }).in("organization_id", ids).eq("extraction_review_status", "pending")
  ]);
  const notices: Notice[] = (Array.isArray(noticeResult.data) ? noticeResult.data : []).map((item) => {
    const row = item as Record<string, unknown>;
    return { id: String(row.id ?? ""), title: String(row.title ?? "Inbound packet"), body: String(row.body ?? ""), created_at: String(row.created_at ?? ""), read_at: typeof row.read_at === "string" ? row.read_at : null, document_ids: Array.isArray(row.document_ids) ? row.document_ids.filter((value): value is string => typeof value === "string") : [] };
  });
  return <main className="dashboard-shell">
    <header className="dashboard-header"><Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link><div className="dashboard-user"><span>{auth.user.email}</span><Link className="button button-secondary" href="/workspace/queue">Open triage queue</Link></div></header>
    <section className="dashboard-main">
      <div className="eyebrow">TRADE OPERATIONS / INTAKE</div><div className="dashboard-title-row"><div><h1>Intake inbox</h1><p className="dashboard-subtitle">Review inbound packet notices and open the source document before taking action.</p></div><Link className="button button-primary" href="/workspace/queue">Review pending documents</Link></div>
      {noticeResult.error ? <div className="dashboard-alert" role="alert">The notification ledger could not be loaded. The pending document count may still be available.</div> : null}
      <div className="dashboard-metrics"><div className="metric-card"><span>Pending documents</span><strong>{pendingResult.count ?? "—"}</strong><small>Across accessible workspaces</small></div><div className="metric-card"><span>Intake notices</span><strong>{notices.length}</strong><small>Latest 100 notices</small></div><div className="metric-card"><span>Unread notices</span><strong>{notices.filter((item) => !item.read_at).length}</strong><small>Read state from the notification ledger</small></div><div className="metric-card"><span>Workspace count</span><strong>{ids.length}</strong><small>Accessible organizations</small></div></div>
      <section className="panel"><div className="panel-header"><h2>Inbound activity</h2><span>NEWEST FIRST</span></div>
      {notices.length ? <div className="protection-list">{notices.map((notice) => <article className="protection-list-item" key={notice.id}><div><strong>{notice.title}</strong><p>{notice.body || "No additional intake details were supplied."}</p><small>{new Date(notice.created_at).toLocaleString("en-GB", { timeZone: "Asia/Kuala_Lumpur" })} MYT · {notice.read_at ? "Read" : "Unread"}</small></div>{notice.document_ids[0] ? <Link className="button button-quiet" href={"/workspace/review/" + notice.document_ids[0]}>Open source draft</Link> : null}</article>)}</div> : <div className="queue-empty"><strong>No intake notices</strong><p>New inbound events will appear here when an intake provider is configured and sends a notice.</p><Link className="button button-secondary" href="/workspace/integrations">Check intake configuration</Link></div>}
      </section>
      <p className="upload-note">This inbox displays recorded workspace notices. It does not claim live email or WhatsApp connectivity unless an intake provider is configured.</p>
    </section>
  </main>;
}
