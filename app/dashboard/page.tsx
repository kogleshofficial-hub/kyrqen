import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction, createOrganizationAction } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import { DashboardClient } from "./dashboard-client";

export const metadata: Metadata = { title: "Operations" };
export const dynamic = "force-dynamic";

type Organization = { id: string; name: string; slug: string; plan_tier: string; retention_days: number };
type UsageRow = {
  organization_id: string;
  usage_month: string;
  packets_processed: number;
  ocr_pages_used: number;
  active_seats: number;
};
type Shipment = {
  id: string;
  organization_id: string;
  reference: string | null;
  tracking_number: string | null;
  carrier: string | null;
  origin_port: string | null;
  destination_port: string | null;
  status: string;
  created_at: string;
};
type DocumentRecord = {
  id: string;
  organization_id: string;
  shipment_id: string | null;
  document_type: string;
  processing_status: string;
  extraction_review_status: string;
  approved_at: string | null;
  file_name: string;
  file_size: number;
  missing_fields: string[];
  processing_error: string | null;
  extracted_data: Record<string, unknown> | null;
  field_evidence: Record<string, {
    source_line: string;
    matched_label: string;
    line_number: number;
    method: string;
  }> | null;
  created_at: string;
};

export default async function DashboardPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; review?: string; review_error?: string; link?: string; link_error?: string }>;
}) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: organizationRows, error: organizationError } = await supabase
    .from("organizations")
    .select("id, name, slug, plan_tier, retention_days")
    .order("created_at", { ascending: true });

  const organizations = (organizationRows ?? []) as Organization[];
  const organizationIds = organizations.map((organization) => organization.id);
  let unreadNotificationCount = 0;
  if (organizationIds.length > 0) {
    const notificationCount = await supabase
      .from("organization_notifications")
      .select("id", { count: "exact", head: true })
      .in("organization_id", organizationIds)
      .is("read_at", null);
    unreadNotificationCount = notificationCount.count ?? 0;
    if (notificationCount.error) console.error("[Kyrqen] Unread notification count failed:", notificationCount.error.code);
  }
  const firstOfMonth = new Date();
  firstOfMonth.setUTCDate(1);
  const usageMonth = firstOfMonth.toISOString().slice(0, 10);
  let usageRows: UsageRow[] = [];
  if (organizationIds.length > 0) {
    const usageResult = await supabase
      .from("organization_usage_monthly")
      .select("organization_id,usage_month,packets_processed,ocr_pages_used,active_seats")
      .in("organization_id", organizationIds)
      .eq("usage_month", usageMonth);
    usageRows = (usageResult.data ?? []) as UsageRow[];
    if (usageResult.error) console.error("[Kyrqen] Usage overview query failed:", usageResult.error.code);
  }

  let shipments: Shipment[] = [];
  let documents: DocumentRecord[] = [];
  let shipmentCount = 0;
  let documentCount = 0;
  let reviewCount = 0;
  let shipmentError: string | null = null;
  let documentError: string | null = null;

  if (organizationIds.length > 0) {
    const [shipmentResult, documentResult, reviewResult] = await Promise.all([
      supabase
        .from("shipments")
        .select("id, organization_id, reference, tracking_number, carrier, origin_port, destination_port, status, created_at", { count: "exact" })
        .in("organization_id", organizationIds)
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("documents")
        .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, approved_at, file_name, file_size, missing_fields, processing_error, extracted_data, field_evidence, created_at", { count: "exact" })
        .in("organization_id", organizationIds)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("documents")
        .select("id", { count: "exact", head: true })
        .in("organization_id", organizationIds)
        .eq("extraction_review_status", "pending")
    ]);

    if (shipmentResult.error) shipmentError = shipmentResult.error.message;
    if (documentResult.error) documentError = documentResult.error.message;
    shipments = (shipmentResult.data ?? []) as Shipment[];
    documents = (documentResult.data ?? []) as DocumentRecord[];
    shipmentCount = shipmentResult.count ?? shipments.length;
    documentCount = documentResult.count ?? documents.length;
    reviewCount = reviewResult.count ?? 0;
    if (reviewResult.error) {
      documentError = documentError ?? "The review queue count could not be loaded.";
    }
  }

  const params = await searchParams;
  const createError = params.error === "organization-name"
    ? "Workspace names must contain between 2 and 150 characters."
    : params.error === "organization-create"
      ? "The workspace could not be created. Check the database migration and try again."
      : null;
  const reviewMessage = params.review === "approved"
    ? "Document approved. Its shipment record is now created or linked."
    : params.review === "approved_audit_warning"
      ? "Document approved and linked, but the cross-document review queue could not be refreshed."
      : params.review === "rejected"
        ? "Document rejected. No new shipment was created from this document."
        : null;
  const linkMessage = params.link === "success"
    ? "Supporting document linked to the selected existing shipment. Review and approve it separately."
    : params.link === "audit_warning"
      ? "Supporting document linked, but its audit event could not be recorded."
      : null;
  const linkError = params.link_error === "forbidden"
    ? "Your workspace role does not permit linking supporting documents."
    : params.link_error === "fields"
      ? "Resolve the missing document-specific fields before associating this document."
      : params.link_error === "shipment"
        ? "The selected shipment is unavailable in this workspace."
        : params.link_error === "state"
          ? "This document has already been linked or reviewed."
          : params.link_error === "type"
            ? "Only supported trade documents can use the existing-shipment association flow."
            : params.link_error
              ? "The supporting document could not be linked. Refresh and try again."
              : null;

  const reviewError = params.review_error === "not_ready"
    ? "This extraction is incomplete or still has validation issues. Correct the source data before approval."
    : params.review_error === "forbidden"
      ? "Your workspace role does not permit document approval."
      : params.review_error === "invalid"
        ? "The review request was invalid."
        : params.review_error
          ? "The document could not be reviewed. Refresh and try again."
          : null;

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <div className="dashboard-user">
          <Link className="button button-secondary" href="/workspace/queue">Triage queue</Link>
          <Link className="button button-secondary" href="/workspace/notifications">Inbox {unreadNotificationCount > 0 ? "(" + unreadNotificationCount + ")" : ""}</Link>
          <Link className="button button-secondary" href="/workspace/team">Team &amp; access</Link>
          <span>{authData.user.email}</span>
          <form action={signOutAction}><button className="button button-secondary" type="submit">Sign out</button></form>
        </div>
      </header>

      <section className="dashboard-main">
        <div className="dashboard-title-row">
          <div>
            <div className="eyebrow">TRADE OPERATIONS / WORKSPACE</div>
            <h1>Operations overview</h1>
            <p className="dashboard-subtitle">Your organization&apos;s shipment records and source documents.</p>
          </div>
          {organizations.length > 0 ? (
            <div className="workspace-select">{organizations.length} workspace{organizations.length === 1 ? "" : "s"} available</div>
          ) : null}
        </div>

        {organizationError ? (
          <div className="dashboard-alert">
            The Kyrqen database tables are not available yet. Apply the migration in supabase/migrations before using the workspace. Database response: {organizationError.message}
          </div>
        ) : null}
        {createError ? <div className="dashboard-alert">{createError}</div> : null}
        {reviewMessage ? <div className="dashboard-alert" role="status">{reviewMessage}</div> : null}
        {reviewError ? <div className="dashboard-alert" role="alert">{reviewError}</div> : null}
        {linkMessage ? <div className="dashboard-alert" role="status">{linkMessage}</div> : null}
        {linkError ? <div className="dashboard-alert" role="alert">{linkError}</div> : null}

        {organizations.length === 0 ? (
          <section className="panel org-card">
            <div className="eyebrow">FIRST STEP</div>
            <h2>Create your organization workspace</h2>
            <p>The account that creates the workspace becomes its owner. You can invite and assign teammates after the membership management flow is enabled.</p>
            <form className="create-org-form" action={createOrganizationAction}>
              <input name="name" required minLength={2} maxLength={150} placeholder="Company or organization name" aria-label="Organization name" />
              <button className="button button-primary" type="submit">Create workspace ↗</button>
            </form>
          </section>
        ) : (
          <>
            <div className="dashboard-metrics">
              <div className="metric-card"><span>Total shipments</span><strong>{shipmentCount.toLocaleString("en-US")}</strong><small>All records visible to your workspaces</small></div>
              <div className="metric-card"><span>Documents stored</span><strong>{documentCount.toLocaleString("en-US")}</strong><small>Latest 20 documents shown below</small></div>
              <div className="metric-card"><span>Awaiting approval</span><strong>{reviewCount.toLocaleString("en-US")}</strong><small>Documents awaiting an operator decision</small></div>
            </div>
            <section className="panel usage-overview">
              <div className="panel-header"><h2>Plan &amp; monthly usage</h2><span>{usageMonth}</span></div>
              <div className="usage-overview-list">
                {organizations.map((organization) => {
                  const usage = usageRows.find((row) => row.organization_id === organization.id);
                  const packets = usage?.packets_processed ?? 0;
                  const ocrPages = usage?.ocr_pages_used ?? 0;
                  const seats = usage?.active_seats ?? 0;
                  const limits = organization.plan_tier === "enterprise"
                    ? { packets: "No fixed cap", ocr: "No fixed cap", seats: "No fixed cap" }
                    : organization.plan_tier === "growth"
                      ? { packets: "500", ocr: "5,000", seats: "15" }
                      : { packets: "20", ocr: "100", seats: "3" };
                  return (
                    <div className="usage-overview-row" key={organization.id}>
                      <div>
                        <strong>{organization.name}</strong>
                        <span>{organization.plan_tier.replaceAll("_", " ")} · raw source retention {organization.retention_days} days</span>
                      </div>
                      <div><strong>{packets.toLocaleString("en-US")} / {limits.packets}</strong><span>Packets processed</span></div>
                      <div><strong>{ocrPages.toLocaleString("en-US")} / {limits.ocr}</strong><span>OCR pages used</span></div>
                      <div><strong>{seats.toLocaleString("en-US")} / {limits.seats}</strong><span>Active seats</span></div>
                    </div>
                  );
                })}
              </div>
              <p className="usage-overview-note">Usage and plan limits are enforced in the database. Paid upgrades are not activated until a verified billing provider event updates the workspace plan.</p>
            </section>
            <DashboardClient
              organizations={organizations}
              shipments={shipments}
              documents={documents}
              shipmentError={shipmentError}
              documentError={documentError}
            />
          </>
        )}
      </section>
    </main>
  );
}
