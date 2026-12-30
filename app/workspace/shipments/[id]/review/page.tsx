import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ShipmentReviewWorkbench } from "./shipment-review-workbench";
import { CounterpartyIntakeManager } from "./counterparty-intake-manager";
import ShipmentAssignmentControl from "@/components/ShipmentAssignmentControl";

export const metadata: Metadata = { title: "Shipment evidence review" };
export const dynamic = "force-dynamic";

type ShipmentRecord = {
  id: string;
  organization_id: string;
  reference: string | null;
  tracking_number: string | null;
  carrier: string | null;
  shipper: string | null;
  consignee: string | null;
  origin_port: string | null;
  destination_port: string | null;
  container_numbers: string[];
  gross_weight: number | null;
  weight_unit: string | null;
  status: string;
  created_at: string;
};

export type ReviewDocument = {
  id: string;
  organization_id: string;
  shipment_id: string | null;
  document_type: string;
  processing_status: string;
  extraction_review_status: string;
  file_name: string;
  content_type: string;
  file_size: number;
  sha256: string;
  extracted_data: Record<string, unknown> | null;
  field_evidence: Record<string, unknown>;
  missing_fields: string[];
  created_at: string;
};

export type ReviewFinding = {
  id: string;
  rule_code: string;
  field_key: string;
  severity: string;
  status: string;
  title: string;
  description: string;
  observed_values: Record<string, unknown>;
  source_document_ids: string[];
  resolved_at: string | null;
  created_at: string;
};

export type FieldCorrection = {
  id: string;
  document_id: string;
  field_key: string;
  original_value: unknown;
  original_value_present: boolean;
  proposed_value: unknown;
  shipment_original_value: unknown;
  shipment_original_value_present: boolean;
  source_evidence: Record<string, unknown>;
  note: string;
  status: string;
  created_by: string | null;
  reviewed_by: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type CounterpartyIntakeToken = {
  id: string;
  label: string;
  recipient_email: string | null;
  max_files: number;
  max_total_bytes: number;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
};

export type CounterpartyIntakeUpload = {
  id: string;
  file_name: string;
  file_size: number;
  contributor_name: string | null;
  contributor_email: string | null;
  contributor_note: string | null;
  status: string;
  document_id: string | null;
  created_at: string;
  completed_at: string | null;
};

export type ReviewEvent = {
  id: string;
  document_id: string | null;
  actor_id: string | null;
  event_type: string;
  entity_type: string;
  entity_id: string;
  before_snapshot: unknown;
  after_snapshot: unknown;
  note: string;
  created_at: string;
};

const STATUS_MESSAGES: Record<string, string> = {
  correction_proposed: "Correction submitted. It remains a draft until an authorized reviewer accepts it.",
  correction_accepted_shipment: "Correction accepted. The document extraction and mapped canonical shipment field were updated atomically; both before/after values were recorded.",
  correction_accepted_document: "Correction accepted. The document-level field was updated and recorded. This field has no direct shipment column.",
  correction_rejected: "Correction rejected. The original extracted value was preserved.",
  finding_resolved: "Finding decision recorded with its reason.",
};

const ERROR_MESSAGES: Record<string, string> = {
  invalid_correction: "The correction form is incomplete or contains an unsupported field.",
  invalid_json: "Enter the proposed value as valid JSON. Use quotes around text, a number for numeric fields, and a JSON array for lists.",
  forbidden: "Your workspace role does not permit this review action.",
  pending_exists: "A correction for this document field is already awaiting a decision.",
  stale_field: "The extracted value changed after this correction was proposed. Re-open the evidence and submit a new correction.",
  already_decided: "This correction or finding has already received a decision.",
  already_resolved: "This finding has already received a decision.",
  invalid_decision: "The correction decision request is invalid.",
  invalid_resolution: "The finding resolution request is invalid.",
  correction_failed: "The correction could not be submitted. Refresh the review workbench and try again.",
  decision_failed: "The correction decision could not be saved. Refresh and check the audit history.",
  resolution_failed: "The finding could not be resolved. Refresh and try again."
};

export default async function ShipmentEvidenceReviewPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string; error?: string }>;
}) {
  const { id } = await params;
  const { status, error } = await searchParams;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    notFound();
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: shipmentRow, error: shipmentError } = await supabase
    .from("shipments")
    .select("id, organization_id, reference, tracking_number, carrier, shipper, consignee, origin_port, destination_port, container_numbers, gross_weight, weight_unit, status, created_at")
    .eq("id", id)
    .maybeSingle();

  if (shipmentError) {
    console.error("[Kyrqen] Evidence review shipment query failed:", shipmentError.code);
    notFound();
  }
  if (!shipmentRow) notFound();

  const shipment = shipmentRow as unknown as ShipmentRecord;
  const organizationId = shipment.organization_id;

  const [
    memberResult,
    documentResult,
    findingResult,
    correctionResult,
    eventResult
  ] = await Promise.all([
    supabase
      .from("organization_members")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", authData.user.id)
      .maybeSingle(),
    supabase
      .from("documents")
      .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, file_name, content_type, file_size, sha256, extracted_data, field_evidence, missing_fields, created_at")
      .eq("organization_id", organizationId)
      .eq("shipment_id", shipment.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("shipment_discrepancies")
      .select("id, rule_code, field_key, severity, status, title, description, observed_values, source_document_ids, resolved_at, created_at")
      .eq("organization_id", organizationId)
      .eq("shipment_id", shipment.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("shipment_field_corrections")
      .select("id, document_id, field_key, original_value, original_value_present, shipment_original_value, shipment_original_value_present, proposed_value, source_evidence, note, status, created_by, reviewed_by, created_at, reviewed_at")
      .eq("organization_id", organizationId)
      .eq("shipment_id", shipment.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("shipment_review_events")
      .select("id, document_id, actor_id, event_type, entity_type, entity_id, before_snapshot, after_snapshot, note, created_at")
      .eq("organization_id", organizationId)
      .eq("shipment_id", shipment.id)
      .order("created_at", { ascending: false })
      .limit(50)
  ]);

  if (!memberResult.data) notFound();

  const documents = (documentResult.data ?? []) as unknown as ReviewDocument[];
  const findings = (findingResult.data ?? []) as unknown as ReviewFinding[];
  const corrections = (correctionResult.data ?? []) as unknown as FieldCorrection[];
  const events = (eventResult.data ?? []) as unknown as ReviewEvent[];
  const role = String(memberResult.data.role ?? "viewer");
  const canReview = ["owner", "admin", "ops"].includes(role);

  let intakeTokens: CounterpartyIntakeToken[] = [];
  let intakeUploads: CounterpartyIntakeUpload[] = [];
  let intakeDataError: unknown = null;
  if (canReview) {
    const [tokenResult, uploadResult] = await Promise.all([
      supabase
        .from("counterparty_intake_tokens")
        .select("id, label, recipient_email, max_files, max_total_bytes, created_at, expires_at, revoked_at")
        .eq("organization_id", organizationId)
        .eq("shipment_id", shipment.id)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("counterparty_intake_uploads")
        .select("id, file_name, file_size, contributor_name, contributor_email, contributor_note, status, document_id, created_at, completed_at")
        .eq("organization_id", organizationId)
        .eq("shipment_id", shipment.id)
        .order("created_at", { ascending: false })
        .limit(100)
    ]);
    intakeTokens = (tokenResult.data ?? []) as unknown as CounterpartyIntakeToken[];
    intakeUploads = (uploadResult.data ?? []) as unknown as CounterpartyIntakeUpload[];
    intakeDataError = tokenResult.error || uploadResult.error;
  }

  const dataError = documentResult.error || findingResult.error || correctionResult.error || eventResult.error || intakeDataError;

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <div className="dashboard-user">
          <Link className="button button-secondary" href="/dashboard">Back to operations</Link>
          <span>{authData.user.email}</span>
        </div>
      </header>
      <section className="review-page-main">
        <div className="review-breadcrumb"><Link href="/dashboard">Operations</Link><span>/</span><span>Shipment review</span></div>
        <div className="review-page-heading">
          <div>
            <div className="eyebrow">TRADE OPERATIONS / EVIDENCE WORKBENCH</div>
            <h1>{shipment.reference ?? shipment.tracking_number ?? "Shipment evidence review"}</h1>
            <p>Compare every extracted field with its original source document. Corrections are proposals until a reviewer accepts them.</p>
          </div>
          <div className="review-shipment-status">
            <span>OPERATIONAL STATUS</span>
            <strong>{shipment.status.replaceAll("_", " ")}</strong>
          </div>
        </div>

        {status && STATUS_MESSAGES[status] ? (
          <div className="review-banner review-banner-success" role="status">{STATUS_MESSAGES[status]}</div>
        ) : null}
        {error && ERROR_MESSAGES[error] ? (
          <div className="review-banner review-banner-error" role="alert">{ERROR_MESSAGES[error]}</div>
        ) : null}
        {dataError ? (
          <div className="review-banner review-banner-error" role="alert">
            Some review records could not be loaded. Refresh the page; database access errors are not silently ignored.
          </div>
        ) : null}

        <div className="review-context-strip">
          <div><span>SHIPPER</span><strong>{shipment.shipper ?? "Not recorded"}</strong></div>
          <div><span>CONSIGNEE</span><strong>{shipment.consignee ?? "Not recorded"}</strong></div>
          <div><span>ROUTE</span><strong>{shipment.origin_port ?? "—"} → {shipment.destination_port ?? "—"}</strong></div>
          <div><span>CONTAINERS</span><strong>{shipment.container_numbers.length.toLocaleString("en-US")}</strong></div>
        </div>

        {canReview ? <ShipmentAssignmentControl shipmentId={shipment.id} /> : null}

        <div className="review-export-actions" aria-label="Export verified shipment packet">
          <span>Export verified packet:</span>
          <a className="button button-secondary" href={"/api/workspace/shipments/" + shipment.id + "/export?format=json"}>JSON</a>
          <a className="button button-secondary" href={"/api/workspace/shipments/" + shipment.id + "/export?format=csv"}>CSV</a>
          <a className="button button-secondary" href={"/api/workspace/shipments/" + shipment.id + "/export?format=xml"}>XML</a>
          <a className="button button-secondary" href={"/api/workspace/shipments/" + shipment.id + "/export?format=edifact"}>EDI</a>
        </div>

        <ShipmentReviewWorkbench
          shipmentId={shipment.id}
          role={role}
          canReview={canReview}
          documents={documents}
          findings={findings}
          corrections={corrections}
          events={events}
        />
        {canReview ? (
          <CounterpartyIntakeManager
            shipmentId={shipment.id}
            tokens={intakeTokens}
            uploads={intakeUploads}
          />
        ) : null}
      </section>
    </main>
  );
}
