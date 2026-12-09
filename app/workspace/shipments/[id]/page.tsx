import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import DocumentRevisionDiffPanel from "@/components/DocumentRevisionDiffPanel";

export const metadata: Metadata = { title: "Approved shipment record" };
export const dynamic = "force-dynamic";

function valueOrDash(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not recorded";
  if (Array.isArray(value)) return value.length ? value.map(String).join(" · ") : "Not recorded";
  return String(value);
}

function formatDate(value: string | null): string {
  if (!value) return "Not recorded";
  return new Date(value).toLocaleString("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    dateStyle: "medium",
    timeStyle: "short"
  }) + " MYT";
}

function eventLabel(value: string): string {
  return value.replaceAll(".", " · ").replaceAll("_", " ");
}

export default async function ShipmentRecordPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ review?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select("id, organization_id, reference, tracking_number, bill_of_lading_number, house_bill_of_lading_number, booking_reference, carrier, scac, vessel_or_flight_number, shipper, consignee, notify_party, origin_port, origin_unlocode, destination_port, destination_unlocode, container_numbers, gross_weight, weight_unit, net_weight, net_weight_unit, package_count, package_unit, measurement_cbm, incoterms, freight_payment_terms, declared_value, declared_currency, hs_codes, cargo_description, status, created_at, updated_at, created_by")
    .eq("id", id)
    .maybeSingle();

  if (shipmentError || !shipment) notFound();

  const [membershipResult, documentsResult, containersResult, eventsResult, correctionsResult] = await Promise.all([
    supabase.from("organization_members")
      .select("role")
      .eq("organization_id", shipment.organization_id)
      .eq("user_id", authData.user.id)
      .maybeSingle(),
    supabase.from("documents")
      .select("id, document_type, file_name, file_size, sha256, extraction_review_status, processing_status, approved_at, approved_by, created_at, extracted_data")
      .eq("organization_id", shipment.organization_id)
      .eq("shipment_id", shipment.id)
      .order("created_at", { ascending: false }),
    supabase.from("shipment_containers")
      .select("id, source_document_id, container_number, owner_code, equipment_category, serial_number, check_digit, expected_check_digit, check_digit_valid, seal_number, container_type, override_reason, override_by, created_at")
      .eq("organization_id", shipment.organization_id)
      .eq("shipment_id", shipment.id)
      .order("created_at", { ascending: true }),
    supabase.from("shipment_review_events")
      .select("id, document_id, actor_id, event_type, entity_type, entity_id, before_snapshot, after_snapshot, note, created_at")
      .eq("organization_id", shipment.organization_id)
      .eq("shipment_id", shipment.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("shipment_field_corrections")
      .select("id, document_id, field_key, original_value, proposed_value, note, status, created_by, reviewed_by, created_at, reviewed_at")
      .eq("organization_id", shipment.organization_id)
      .eq("shipment_id", shipment.id)
      .order("created_at", { ascending: false })
      .limit(100)
  ]);

  if (!membershipResult.data) notFound();

  const documents = documentsResult.data ?? [];
  const containers = containersResult.data ?? [];
  const events = eventsResult.data ?? [];
  const corrections = correctionsResult.data ?? [];
  const dataError = documentsResult.error || containersResult.error || eventsResult.error || correctionsResult.error;
  const timeline = [
    ...documents.flatMap((document) => [
      { id: document.id + ":uploaded", at: document.created_at, title: "Source document uploaded", detail: document.file_name },
      ...(document.approved_at ? [{
        id: document.id + ":approved",
        at: document.approved_at,
        title: "Document approved",
        detail: "Approved by " + (document.approved_by ?? "authorized workspace member")
      }] : [])
    ]),
    ...events.map((event) => ({
      id: event.id,
      at: event.created_at,
      title: eventLabel(event.event_type),
      detail: event.note || event.entity_type
    }))
  ].sort((left, right) => new Date(left.at).getTime() - new Date(right.at).getTime());

  const exportBase = "/api/workspace/shipments/" + shipment.id + "/export";
  const reviewNotice = query.review === "approved"
    ? "Approval committed. The shipment record and container records were created in the same database transaction."
    : query.review === "approved_audit_warning"
      ? "The shipment was approved, but a follow-up discrepancy refresh reported a warning. Inspect the evidence workbench."
      : null;

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <div className="dashboard-user">
          <Link className="button button-secondary" href="/workspace/queue">Triage queue</Link>
          <span>{authData.user.email}</span>
        </div>
      </header>

      <section className="review-page-main shipment-record-main">
        <div className="review-breadcrumb"><Link href="/workspace/queue">Triage queue</Link><span>/</span><span>Shipment record</span></div>
        {reviewNotice ? <div className="review-banner review-banner-success" role="status">{reviewNotice}</div> : null}
        {dataError ? <div className="review-banner review-banner-error" role="alert">Some record history could not be loaded. The shipment summary is visible, but do not treat the history panel as complete until refreshed.</div> : null}

        <div className="review-page-heading">
          <div>
            <div className="eyebrow">APPROVED / OPERATIONAL SHIPMENT RECORD</div>
            <h1>{shipment.reference ?? shipment.bill_of_lading_number ?? shipment.tracking_number ?? "Shipment " + shipment.id.slice(0, 8)}</h1>
            <p>Read-only operational record sourced from an approved document review. Changes to document values require a separate correction workflow.</p>
          </div>
          <div className="review-shipment-status record-status">
            <span>SHIPMENT STATUS</span>
            <strong>{shipment.status.replaceAll("_", " ")}</strong>
            <small>Updated {formatDate(shipment.updated_at)}</small>
          </div>
        </div>

        <section className="record-export-panel">
          <div><span className="review-kicker">EXPORT HUB</span><strong>Operational data exports</strong><small>These exports reflect the currently approved shipment record and linked source metadata.</small></div>
          <div className="record-export-actions">
            <a className="button button-secondary" href={exportBase + "?format=json"}>Download JSON ↧</a>
            <a className="button button-secondary" href={exportBase + "?format=csv"}>Download CSV ↧</a>
            <Link className="button button-primary" href={"/workspace/shipments/" + shipment.id + "/review"}>Open evidence workbench ↗</Link>
          </div>
        </section>

        <div className="record-context-grid">
          <section className="panel record-card">
            <div className="panel-header"><h2>Routing &amp; carrier</h2><span>ROUTE</span></div>
            <dl className="record-fields">
              <div><dt>Port of loading</dt><dd>{valueOrDash(shipment.origin_port)} <small>{valueOrDash(shipment.origin_unlocode)}</small></dd></div>
              <div><dt>Port of discharge</dt><dd>{valueOrDash(shipment.destination_port)} <small>{valueOrDash(shipment.destination_unlocode)}</small></dd></div>
              <div><dt>Carrier</dt><dd>{valueOrDash(shipment.carrier)}</dd></div>
              <div><dt>Vessel / voyage</dt><dd>{valueOrDash(shipment.vessel_or_flight_number)}</dd></div>
              <div><dt>SCAC</dt><dd>{valueOrDash(shipment.scac)}</dd></div>
              <div><dt>Booking reference</dt><dd>{valueOrDash(shipment.booking_reference)}</dd></div>
            </dl>
          </section>

          <section className="panel record-card">
            <div className="panel-header"><h2>Parties &amp; references</h2><span>IDENTITY</span></div>
            <dl className="record-fields">
              <div><dt>Shipper</dt><dd>{valueOrDash(shipment.shipper)}</dd></div>
              <div><dt>Consignee</dt><dd>{valueOrDash(shipment.consignee)}</dd></div>
              <div><dt>Notify party</dt><dd>{valueOrDash(shipment.notify_party)}</dd></div>
              <div><dt>Master B/L</dt><dd>{valueOrDash(shipment.bill_of_lading_number)}</dd></div>
              <div><dt>House B/L</dt><dd>{valueOrDash(shipment.house_bill_of_lading_number)}</dd></div>
              <div><dt>Tracking reference</dt><dd>{valueOrDash(shipment.tracking_number)}</dd></div>
            </dl>
          </section>

          <section className="panel record-card">
            <div className="panel-header"><h2>Cargo &amp; commercial</h2><span>DECLARATION DATA</span></div>
            <dl className="record-fields">
              <div><dt>Gross weight</dt><dd>{valueOrDash(shipment.gross_weight)} {valueOrDash(shipment.weight_unit)}</dd></div>
              <div><dt>Net weight</dt><dd>{valueOrDash(shipment.net_weight)} {valueOrDash(shipment.net_weight_unit)}</dd></div>
              <div><dt>Packages</dt><dd>{valueOrDash(shipment.package_count)} {valueOrDash(shipment.package_unit)}</dd></div>
              <div><dt>Volume</dt><dd>{valueOrDash(shipment.measurement_cbm)} CBM</dd></div>
              <div><dt>Incoterms</dt><dd>{valueOrDash(shipment.incoterms)}</dd></div>
              <div><dt>Freight payment</dt><dd>{valueOrDash(shipment.freight_payment_terms)}</dd></div>
              <div><dt>Declared value</dt><dd>{valueOrDash(shipment.declared_value)} {valueOrDash(shipment.declared_currency)}</dd></div>
              <div><dt>HS codes</dt><dd>{valueOrDash(shipment.hs_codes)}</dd></div>
              <div><dt>Cargo description</dt><dd>{valueOrDash(shipment.cargo_description)}</dd></div>
            </dl>
          </section>

          <section className="panel record-card">
            <div className="panel-header"><h2>Container register</h2><span>{containers.length} RECORD(S)</span></div>
            {containers.length ? (
              <div className="record-container-list">
                {containers.map((container) => (
                  <article key={container.id} className="record-container-row">
                    <div><strong className="queue-mono">{container.container_number}</strong><span>{container.container_type ?? "Equipment type not recorded"} · Seal {container.seal_number ?? "Not recorded"}</span></div>
                    <span className={container.check_digit_valid ? "record-check-valid" : "record-check-override"}>
                      {container.check_digit_valid ? "CHECK DIGIT VALID" : "OWNER / ADMIN OVERRIDE"}
                    </span>
                    {!container.check_digit_valid && container.override_reason ? <small>Override reason: {container.override_reason}</small> : null}
                  </article>
                ))}
              </div>
            ) : (
              <div className="record-empty-note">
                No normalized container records are attached to this shipment. The shipment-level container identifier list is: {valueOrDash(shipment.container_numbers)}.
              </div>
            )}
          </section>
        </div>

        <div className="record-lower-grid">
          <section className="panel record-card">
            <div className="panel-header"><h2>Source packet</h2><span>{documents.length} FILE(S)</span></div>
            <div className="record-document-list">
              {documents.length ? documents.map((document) => (
                <article key={document.id}>
                  <div><strong>{document.file_name}</strong><small>{document.document_type.replaceAll("_", " ")} · {(document.file_size / 1024).toFixed(0)} KB</small></div>
                  <span className="status-tag status-tag-processed">{document.extraction_review_status}</span>
                  <a href={"/api/documents/" + document.id + "/download"}>Download ↗</a>
                </article>
              )) : <div className="record-empty-note">No source documents are linked to this shipment.</div>}
            </div>
          </section>

          <section className="panel record-card">
            <div className="panel-header"><h2>Approval timeline</h2><span>{timeline.length} EVENT(S)</span></div>
            <ol className="record-timeline">
              {timeline.length ? timeline.map((item) => (
                <li key={item.id}>
                  <span className="record-timeline-dot" />
                  <div><strong>{item.title}</strong><small>{item.detail}</small><time>{formatDate(item.at)}</time></div>
                </li>
              )) : <li className="record-empty-note">No review events are available for this shipment.</li>}
            </ol>
          </section>
        </div>

        <DocumentRevisionDiffPanel documents={documents.map((document) => ({
          id: document.id,
          fileName: document.file_name,
          documentType: document.document_type,
          createdAt: document.created_at,
          sha256: document.sha256,
          extractedData: document.extracted_data && typeof document.extracted_data === "object" && !Array.isArray(document.extracted_data)
            ? document.extracted_data as Record<string, unknown>
            : {}
        }))} />

        <section className="panel record-card record-audit-panel">
          <div className="panel-header"><h2>Immutable review history</h2><span>{events.length + corrections.length} ENTRIES</span></div>
          <details className="record-audit-details">
            <summary>View append-only review events and field correction decisions</summary>
            {events.map((event) => (
              <article key={event.id}>
                <div><strong>{eventLabel(event.event_type)}</strong><time>{formatDate(event.created_at)}</time></div>
                <p>{event.note || event.entity_type + " · " + event.entity_id}</p>
                <details><summary>Before / after snapshots</summary><pre>{JSON.stringify({ before: event.before_snapshot, after: event.after_snapshot }, null, 2)}</pre></details>
              </article>
            ))}
            {corrections.map((correction) => (
              <article key={correction.id}>
                <div><strong>Field correction · {correction.field_key.replaceAll("_", " ")}</strong><time>{formatDate(correction.created_at)}</time></div>
                <p>Status: {correction.status} · {correction.note}</p>
                <details><summary>Original / proposed values</summary><pre>{JSON.stringify({ original: correction.original_value, proposed: correction.proposed_value, created_by: correction.created_by, reviewed_by: correction.reviewed_by }, null, 2)}</pre></details>
              </article>
            ))}
          </details>
          <p className="record-audit-caveat">Review events are append-only at the database layer. A cryptographic hash chain or external notarization layer is not implemented in this release.</p>
        </section>

        <section className="record-customs-note">
          <div><strong>Customs pre-fill adapters are not enabled yet</strong><p>Malaysia K1/K2, US CBP 7501 and EU SAD require dedicated jurisdictional mappings and validation. No government-ready declaration is generated from this record today.</p></div>
          <span>NOT A CUSTOMS FILING</span>
        </section>
      </section>
    </main>
  );
}
