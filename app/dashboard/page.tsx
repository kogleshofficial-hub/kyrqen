import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction, createOrganizationAction } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import { DashboardClient } from "./dashboard-client";

export const metadata: Metadata = { title: "Operations" };
export const dynamic = "force-dynamic";

type Organization = { id: string; name: string; slug: string; inbound_email_alias: string };
type Shipment = {
  id: string;
  organization_id: string;
  reference: string | null;
  tracking_number: string | null;
  carrier: string | null;
  origin_port: string | null;
  destination_port: string | null;
  status: string;
  risk_level: string;
  demurrage_deadline: string | null;
  estimated_demurrage_daily_rate: number | null;
  demurrage_currency: string | null;
  customs_required: boolean;
  created_at: string;
};
type DocumentRecord = {
  id: string;
  organization_id: string;
  shipment_id: string | null;
  document_type: string;
  processing_status: string;
  file_name: string;
  file_size: number;
  missing_fields: string[];
  processing_error: string | null;
  created_at: string;
};
type RiskAlert = {
  shipmentId: string;
  trackingNumber: string;
  riskLevel: "at_risk" | "critical_delay";
  deadline: string | null;
  hoursRemaining: number | null;
  customsMissing: boolean;
  dailyRate: number | null;
  currency: string | null;
};

export default async function DashboardPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");
  const db = supabase as unknown as { from: (table: string) => any };

  const { data: organizationRows, error: organizationError } = await db.from("organizations")
    .select("id, name, slug, inbound_email_alias")
    .order("created_at", { ascending: true });
  const organizations = (organizationRows ?? []) as Organization[];
  const organizationIds = organizations.map((organization) => organization.id);

  let shipments: Shipment[] = [];
  let documents: DocumentRecord[] = [];
  let shipmentCount = 0;
  let documentCount = 0;
  let reviewCount = 0;
  let shipmentError: string | null = null;
  let documentError: string | null = null;
  let customsDocumentShipmentIds = new Set<string>();

  if (organizationIds.length > 0) {
    const [shipmentResult, documentResult, reviewResult, customsResult] = await Promise.all([
      db.from("shipments")
        .select("id, organization_id, reference, tracking_number, carrier, origin_port, destination_port, status, risk_level, demurrage_deadline, estimated_demurrage_daily_rate, demurrage_currency, customs_required, created_at", { count: "exact" })
        .in("organization_id", organizationIds)
        .order("created_at", { ascending: false })
        .limit(30),
      db.from("documents")
        .select("id, organization_id, shipment_id, document_type, processing_status, file_name, file_size, missing_fields, processing_error, created_at", { count: "exact" })
        .in("organization_id", organizationIds)
        .order("created_at", { ascending: false })
        .limit(20),
      db.from("documents")
        .select("id", { count: "exact", head: true })
        .in("organization_id", organizationIds)
        .eq("processing_status", "needs_review"),
      db.from("documents")
        .select("shipment_id")
        .in("organization_id", organizationIds)
        .eq("document_type", "customs_declaration")
        .in("processing_status", ["processed", "needs_review"])
        .limit(1000)
    ]);

    if (shipmentResult.error) shipmentError = shipmentResult.error.message;
    if (documentResult.error) documentError = documentResult.error.message;
    shipments = (shipmentResult.data ?? []) as Shipment[];
    documents = (documentResult.data ?? []) as DocumentRecord[];
    shipmentCount = shipmentResult.count ?? shipments.length;
    documentCount = documentResult.count ?? documents.length;
    reviewCount = reviewResult.count ?? 0;
    customsDocumentShipmentIds = new Set<string>((customsResult.data ?? []).map((row: { shipment_id: string | null }) => row.shipment_id).filter((id: string | null): id is string => !!id));
    if (reviewResult.error || customsResult.error) documentError = documentError ?? "Some document checks could not be loaded.";
  }

  const now = Date.now();
  const riskAlerts: RiskAlert[] = shipments.flatMap((shipment) => {
    if (shipment.status === "delivered") return [];
    const hoursRemaining = shipment.demurrage_deadline ? (Date.parse(shipment.demurrage_deadline) - now) / 3_600_000 : null;
    const customsMissing = shipment.customs_required && !customsDocumentShipmentIds.has(shipment.id);
    let riskLevel: "at_risk" | "critical_delay" | null = null;
    if (hoursRemaining !== null && hoursRemaining <= 0) riskLevel = "critical_delay";
    else if (hoursRemaining !== null && hoursRemaining <= 48) riskLevel = "at_risk";
    else if (customsMissing) riskLevel = "at_risk";
    else if (shipment.risk_level === "critical_delay") riskLevel = "critical_delay";
    else if (shipment.risk_level === "at_risk") riskLevel = "at_risk";
    if (!riskLevel) return [];
    return [{
      shipmentId: shipment.id,
      trackingNumber: shipment.tracking_number || shipment.reference || shipment.id.slice(0, 8),
      riskLevel,
      deadline: shipment.demurrage_deadline,
      hoursRemaining,
      customsMissing,
      dailyRate: shipment.estimated_demurrage_daily_rate,
      currency: shipment.demurrage_currency
    }];
  });

  const params = await searchParams;
  const createError = params.error === "organization-name"
    ? "Workspace names must contain between 2 and 150 characters."
    : params.error === "organization-create"
      ? "The workspace could not be created. Check the database migration and try again."
      : null;

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <div className="dashboard-user">
          <span>{authData.user.email}</span>
          <form action={signOutAction}><button className="button button-secondary" type="submit">Sign out</button></form>
        </div>
      </header>

      <section className="dashboard-main">
        <div className="dashboard-title-row">
          <div>
            <div className="eyebrow">TRADE OPERATIONS / WORKSPACE</div>
            <h1>Operations overview</h1>
            <p className="dashboard-subtitle">Your organization's shipment records and source documents.</p>
          </div>
          {organizations.length > 0 ? <div className="workspace-select">{organizations.length} workspace{organizations.length === 1 ? "" : "s"} available</div> : null}
        </div>

        {organizationError ? (
          <div className="dashboard-alert">The Kyrqen database tables are not available yet. Apply the migration in supabase/migrations before using the workspace. Database response: {organizationError.message}</div>
        ) : null}
        {createError ? <div className="dashboard-alert">{createError}</div> : null}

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
              <div className="metric-card"><span>Require review</span><strong>{reviewCount.toLocaleString("en-US")}</strong><small>Documents with required fields missing</small></div>
            </div>
            <DashboardClient
              organizations={organizations}
              shipments={shipments}
              documents={documents}
              riskAlerts={riskAlerts}
              shipmentError={shipmentError}
              documentError={documentError}
            />
          </>
        )}
      </section>
    </main>
  );
}
