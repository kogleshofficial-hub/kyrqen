import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction, createOrganizationAction } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import { DashboardClient } from "./dashboard-client";
import HeroPacketPreview from "@/components/HeroPacketPreview";

export const metadata: Metadata = { title: "Operations" };
export const dynamic = "force-dynamic";

type Organization = { id: string; name: string; slug: string };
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
    .select("id, name, slug")
    .order("created_at", { ascending: true });

  const organizations = (organizationRows ?? []) as Organization[];
  const organizationIds = organizations.map((organization) => organization.id);

  let shipments: Shipment[] = [];
  let documents: DocumentRecord[] = [];
  let shipmentCount = 0;
  let documentCount = 0;
  let reviewCount = 0;
  let discrepancyCount: number | null = 0;
  let shipmentError: string | null = null;
  let documentError: string | null = null;

  if (organizationIds.length > 0) {
    const [shipmentResult, documentResult, reviewResult, discrepancyResult] = await Promise.all([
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
        .eq("extraction_review_status", "pending"),
      supabase
        .from("shipment_discrepancies")
        .select("id", { count: "exact", head: true })
        .in("organization_id", organizationIds)
    ]);

    if (shipmentResult.error) shipmentError = shipmentResult.error.message;
    if (documentResult.error) documentError = documentResult.error.message;
    shipments = (shipmentResult.data ?? []) as Shipment[];
    documents = (documentResult.data ?? []) as DocumentRecord[];
    shipmentCount = shipmentResult.count ?? shipments.length;
    documentCount = documentResult.count ?? documents.length;
    reviewCount = reviewResult.count ?? 0;
    discrepancyCount = discrepancyResult.error ? null : discrepancyResult.count ?? 0;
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
          <Link className="button button-secondary" href="/workspace/protection">Financial protection</Link>
          <Link className="button button-secondary" href="/workspace/integrations">Integrations</Link>
          <Link className="button button-secondary" href="/workspace/sop-rules">Client SOP rules</Link>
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
              <div className="metric-card"><span>Discrepancies detected</span><strong>{discrepancyCount === null ? "—" : discrepancyCount.toLocaleString("en-US")}</strong><small>Persisted cross-document review signals</small></div>
            </div>
            <DashboardClient
              organizations={organizations}
              shipments={shipments}
              documents={documents}
              shipmentError={shipmentError}
              documentError={documentError}
            />
            <section className="dashboard-sandbox-section" aria-labelledby="dashboard-sandbox-heading">
              <div className="dashboard-sandbox-heading">
                <div className="eyebrow">SAMPLE PACKET SANDBOX</div>
                <h2 id="dashboard-sandbox-heading">Test the review rules before using a live packet.</h2>
                <p>All scenarios use fictional documents. Sandbox actions do not write to your workspace.</p>
              </div>
              <HeroPacketPreview />
            </section>
          </>
        )}
      </section>
    </main>
  );
}
