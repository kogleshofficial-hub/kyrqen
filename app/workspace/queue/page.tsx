import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";
import { QueueTable, type QueueRow } from "./queue-table";

export const metadata: Metadata = { title: "Operational triage queue" };
export const dynamic = "force-dynamic";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function searchableText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(searchableText).join(" ");
  if (typeof value === "object") return Object.values(value as Record<string, unknown>).map(searchableText).join(" ");
  return String(value);
}

function documentLabel(value: string): string {
  const labels: Record<string, string> = {
    bill_of_lading: "B/L",
    commercial_invoice: "CI",
    packing_list: "PL",
    consignment_note: "CN",
    customs_declaration: "Customs",
    air_waybill: "AWB",
    delivery_order: "D/O"
  };
  return labels[value] ?? value.replaceAll("_", " ");
}

function localMidnightISO(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "00";
  return new Date(part("year") + "-" + part("month") + "-" + part("day") + "T00:00:00+08:00").toISOString();
}

function averageReviewSeconds(rows: Array<{ created_at: string; approved_at: string | null }>): number | null {
  const durations = rows
    .filter((row) => row.approved_at)
    .map((row) => (new Date(row.approved_at as string).getTime() - new Date(row.created_at).getTime()) / 1000)
    .filter((value) => Number.isFinite(value) && value >= 0);
  if (!durations.length) return null;
  return durations.reduce((sum, value) => sum + value, 0) / durations.length;
}

export default async function OperationalQueuePage({
  searchParams
}: {
  searchParams: Promise<{ review?: string; review_error?: string }>;
}) {
  const query = await searchParams;
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: organizations, error: organizationError } = await supabase
    .from("organizations")
    .select("id, name")
    .order("created_at", { ascending: true });

  if (organizationError) {
    return (
      <main className="dashboard-shell">
        <section className="dashboard-main">
          <div className="dashboard-alert" role="alert">Your organization workspaces could not be loaded. Refresh the page or check workspace membership.</div>
          <Link className="button button-secondary" href="/dashboard">Return to operations</Link>
        </section>
      </main>
    );
  }

  const organizationIds = (organizations ?? []).map((item) => item.id);
  if (!organizationIds.length) redirect("/dashboard");

  const dayStart = localMidnightISO();
  const [documentsResult, pendingResult, criticalResult, approvedResult, recentApprovedResult, notificationsResult] = await Promise.all([
    supabase
      .from("documents")
      .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, approved_at, file_name, file_size, missing_fields, extracted_data, created_at")
      .in("organization_id", organizationIds)
      .eq("extraction_review_status", "pending")
      .order("created_at", { ascending: false })
      .limit(80),
    supabase
      .from("documents")
      .select("id", { count: "exact", head: true })
      .in("organization_id", organizationIds)
      .eq("extraction_review_status", "pending"),
    supabase
      .from("shipment_discrepancies")
      .select("id", { count: "exact", head: true })
      .in("organization_id", organizationIds)
      .eq("status", "open")
      .in("severity", ["critical_review", "CRITICAL"]),
    supabase
      .from("documents")
      .select("id", { count: "exact", head: true })
      .in("organization_id", organizationIds)
      .eq("extraction_review_status", "approved")
      .gte("approved_at", dayStart),
    supabase
      .from("documents")
      .select("created_at, approved_at")
      .in("organization_id", organizationIds)
      .eq("extraction_review_status", "approved")
      .not("approved_at", "is", null)
      .order("approved_at", { ascending: false })
      .limit(100),
    dynamicTable(supabase, "organization_notifications")
      .select("id, title, body, notification_type, document_ids, created_at, read_at")
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(25)
  ]);

  const documents = documentsResult.data ?? [];
  const shipmentIds = [...new Set(documents.map((document) => document.shipment_id).filter((id): id is string => Boolean(id)))];
  const [shipmentsResult, findingsResult] = await Promise.all([
    shipmentIds.length
      ? supabase.from("shipments")
          .select("id, reference, tracking_number, origin_port, destination_port, container_numbers")
          .in("id", shipmentIds)
      : Promise.resolve({ data: [], error: null }),
    shipmentIds.length
      ? supabase.from("shipment_discrepancies")
          .select("shipment_id, severity, status")
          .in("organization_id", organizationIds)
          .in("shipment_id", shipmentIds)
          .eq("status", "open")
      : Promise.resolve({ data: [], error: null })
  ]);

  const shipmentById = new Map((shipmentsResult.data ?? []).map((shipment) => [shipment.id, shipment]));
  const docsByShipment = new Map<string, Set<string>>();
  for (const document of documents) {
    if (!document.shipment_id) continue;
    const types = docsByShipment.get(document.shipment_id) ?? new Set<string>();
    types.add(documentLabel(document.document_type));
    docsByShipment.set(document.shipment_id, types);
  }
  const criticalByShipment = new Map<string, number>();
  for (const finding of findingsResult.data ?? []) {
    if (finding.severity !== "critical_review" && finding.severity !== "CRITICAL") continue;
    criticalByShipment.set(finding.shipment_id, (criticalByShipment.get(finding.shipment_id) ?? 0) + 1);
  }

  const rows: QueueRow[] = documents.map((document) => {
    const extraction = asRecord(document.extracted_data);
    const shipment = document.shipment_id ? shipmentById.get(document.shipment_id) : undefined;
    const routeOrigin = shipment?.origin_port ?? String(extraction.origin_port ?? extraction.origin_unlocode ?? "—");
    const routeDestination = shipment?.destination_port ?? String(extraction.destination_port ?? extraction.destination_unlocode ?? "—");
    const containers = shipment?.container_numbers?.length ?? strings(extraction.container_numbers).length;
    const reference = shipment?.reference
      ?? shipment?.tracking_number
      ?? String(extraction.bill_of_lading_number ?? extraction.house_bill_of_lading_number ?? extraction.shipment_reference ?? "Not identified");
    const criticalCount = document.shipment_id ? criticalByShipment.get(document.shipment_id) ?? 0 : 0;
    const flags = [
      ...(document.missing_fields?.length ? [String(document.missing_fields.length) + " missing / review field(s)"] : []),
      ...(criticalCount ? [String(criticalCount) + " critical finding(s)"] : [])
    ];
    const status = document.extraction_review_status === "approved"
      ? "approved"
      : document.extraction_review_status === "rejected"
        ? "rejected"
        : document.processing_status === "failed"
          ? "failed"
          : document.processing_status === "processing"
            ? "processing"
            : document.processing_status === "processed" && !document.missing_fields.length
              ? "ready"
              : "needs_review";

    return {
      id: document.id,
      fileName: document.file_name,
      documentType: documentLabel(document.document_type),
      reference,
      route: routeOrigin + " → " + routeDestination,
      containers,
      packet: document.shipment_id
        ? [...(docsByShipment.get(document.shipment_id) ?? new Set([documentLabel(document.document_type)]))].join(" · ")
        : documentLabel(document.document_type),
      flags,
      confidence: "Not scored",
      searchText: searchableText(extraction),
      uploadedAt: document.created_at,
      status,
      href: document.shipment_id
        ? "/workspace/shipments/" + document.shipment_id + "/review"
        : "/workspace/review/" + document.id
    };
  });

  const average = averageReviewSeconds((recentApprovedResult.data ?? []) as Array<{ created_at: string; approved_at: string | null }>);
  const notifications = Array.isArray(notificationsResult.data)
    ? notificationsResult.data.map((item) => {
        const notification = asRecord(item);
        return {
          id: String(notification.id ?? ""),
          title: String(notification.title ?? "Inbound freight notification"),
          body: String(notification.body ?? ""),
          document_ids: strings(notification.document_ids),
          created_at: String(notification.created_at ?? ""),
          read_at: typeof notification.read_at === "string" ? notification.read_at : null
        };
      })
    : [];
  const errorCount = [documentsResult.error, shipmentsResult.error, findingsResult.error, notificationsResult.error].filter(Boolean).length;

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <nav className="ops-header-nav" aria-label="Workspace navigation">
          <Link className="is-current" href="/workspace/queue">Triage queue</Link>
          <Link href="/workspace/protection">Financial protection</Link>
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

      <section className="dashboard-main queue-main">
        <div className="dashboard-title-row">
          <div>
            <div className="eyebrow">TRADE OPERATIONS / LIVE INTAKE</div>
            <h1>Operational triage</h1>
            <p className="dashboard-subtitle">Review source packets, resolve exceptions and approve only verified drafts.</p>
          </div>
          <div className="queue-top-actions">
            <span className="workspace-select">{organizations?.length ?? 0} workspace(s)</span>
            <Link className="button button-primary" href="/dashboard#document-intake">+ Upload packet</Link>
          </div>
        </div>

        {errorCount ? (
          <div className="dashboard-alert" role="alert">Some queue data could not be loaded. Displayed records may be incomplete; refresh before making a review decision.</div>
        ) : null}
        {query.review === "rejected" ? <div className="review-banner review-banner-success" role="status">The document draft was rejected. No shipment was created.</div> : null}
        {query.review_error === "not_ready" ? <div className="review-banner review-banner-error" role="alert">Approval was blocked by unresolved required fields or deterministic validation checks.</div> : null}
        {query.review_error === "forbidden" ? <div className="review-banner review-banner-error" role="alert">Your workspace role does not permit that review action.</div> : null}
        {query.review_error && !["not_ready", "forbidden"].includes(query.review_error) ? <div className="review-banner review-banner-error" role="alert">The review action failed. Refresh and inspect the document before retrying.</div> : null}

        <div className="dashboard-metrics queue-metrics">
          <div className="metric-card"><span>Awaiting review</span><strong>{(pendingResult.count ?? 0).toLocaleString("en-US")}</strong><small>All visible workspace documents</small></div>
          <div className="metric-card"><span>Critical mismatches</span><strong>{(criticalResult.count ?? 0).toLocaleString("en-US")}</strong><small>Open critical findings on linked shipments</small></div>
          <div className="metric-card"><span>Approved today</span><strong>{(approvedResult.count ?? 0).toLocaleString("en-US")}</strong><small>Today, Malaysia time</small></div>
          <div className="metric-card"><span>Avg. time to approval</span><strong>{average === null ? "—" : average < 60 ? Math.round(average) + "s" : Math.floor(average / 60) + "m " + Math.round(average % 60) + "s"}</strong><small>Upload → approval duration · latest 100 approvals</small></div>
        </div>

        <section className="panel queue-panel">
          <div className="panel-header">
            <h2>Inbound packet notifications</h2>
            <span>{notifications.filter((item) => !item.read_at).length} UNREAD / {notifications.length} LATEST</span>
          </div>
          {notifications.length ? (
            <div className="protection-list">
              {notifications.map((item) => {
                const documentId = Array.isArray(item.document_ids) ? item.document_ids[0] : null;
                return (
                  <article className="protection-list-item" key={item.id}>
                    <div>
                      <strong>{item.title}</strong>
                      <p>{item.body}</p>
                      <small>{new Date(item.created_at).toLocaleString()}</small>
                    </div>
                    {typeof documentId === "string" ? (
                      <Link className="button button-quiet" href={"/workspace/review/" + documentId}>Review source draft</Link>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="protection-empty">No inbound packet notifications yet. New email packets and external contributions will appear here.</p>
          )}
        </section>

        <section className="panel queue-panel">
          <div className="panel-header">
            <h2>Document triage queue</h2>
            <span>{rows.length} PENDING DOCUMENTS / 80 MAX</span>
          </div>
          <QueueTable rows={rows} />
        </section>
      </section>
    </main>
  );
}
