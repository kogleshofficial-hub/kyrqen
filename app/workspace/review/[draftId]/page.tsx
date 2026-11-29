import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { reviewDocumentAction } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import { runShipmentDiscrepancyAudit, type DiscrepancyDocument } from "@/lib/compliance/discrepancyEngine";

export const metadata: Metadata = { title: "Document draft review" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not extracted";
  if (Array.isArray(value)) return value.map((item) => displayValue(item)).join(" · ");
  if (typeof value === "object") return JSON.stringify(value) ?? "—";
  return String(value);
}

function titleFor(key: string): string {
  return key.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export default async function DraftReviewPage({
  params,
  searchParams
}: {
  params: Promise<{ draftId: string }>;
  searchParams: Promise<{ review?: string; review_error?: string }>;
}) {
  const { draftId } = await params;
  const query = await searchParams;
  if (!UUID.test(draftId)) notFound();

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: document, error } = await supabase
    .from("documents")
    .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, file_name, file_size, sha256, extracted_data, field_evidence, missing_fields, processing_error, created_at")
    .eq("id", draftId)
    .maybeSingle();

  if (error || !document) notFound();
  if (document.shipment_id) redirect("/workspace/shipments/" + document.shipment_id + "/review");

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", document.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (!membership) notFound();

  const extraction = asRecord(document.extracted_data);
  const evidence = asRecord(document.field_evidence);
  const missingFields = Array.isArray(document.missing_fields) ? document.missing_fields : [];
  const role = String(membership.role);
  const canReview = ["owner", "admin", "ops"].includes(role);

  // Mirror the database's shipment-association keys before showing a commit action.
  const primaryReference = [
    extraction.primary_reference_number,
    extraction.bill_of_lading_number,
    extraction.house_bill_of_lading_number,
    extraction.booking_reference,
    extraction.shipment_reference
  ].find((value) => typeof value === "string" && value.trim().length > 0);
  const trackingReference = typeof extraction.tracking_number === "string" && extraction.tracking_number.trim()
    ? extraction.tracking_number.trim()
    : null;
  const containerNumbers = Array.isArray(extraction.container_numbers)
    ? extraction.container_numbers.filter((value): value is string => typeof value === "string")
    : [];
  const [referenceMatch, trackingMatch, containerMatch] = await Promise.all([
    typeof primaryReference === "string"
      ? supabase.from("shipments").select("id")
          .eq("organization_id", document.organization_id)
          .eq("reference", primaryReference.trim()).limit(3)
      : Promise.resolve({ data: [], error: null }),
    trackingReference
      ? supabase.from("shipments").select("id")
          .eq("organization_id", document.organization_id)
          .eq("tracking_number", trackingReference).limit(3)
      : Promise.resolve({ data: [], error: null }),
    containerNumbers.length
      ? supabase.from("shipments").select("id")
          .eq("organization_id", document.organization_id)
          .overlaps("container_numbers", containerNumbers).limit(3)
      : Promise.resolve({ data: [], error: null })
  ]);
  const associationLookupFailed = Boolean(referenceMatch.error || trackingMatch.error || containerMatch.error);
  const candidateShipmentIds = new Set([
    ...(referenceMatch.data ?? []).map((row) => row.id),
    ...(trackingMatch.data ?? []).map((row) => row.id),
    ...(containerMatch.data ?? []).map((row) => row.id)
  ]);
  const associationAmbiguous = candidateShipmentIds.size > 1;
  const matchedShipmentId = candidateShipmentIds.size === 1
    ? [...candidateShipmentIds][0]
    : null;

  const linkedDocumentsResult = matchedShipmentId
    ? await supabase.from("documents")
        .select("id, document_type, extracted_data")
        .eq("organization_id", document.organization_id)
        .eq("shipment_id", matchedShipmentId)
        .neq("id", document.id)
    : { data: [], error: null };
  const linkedDocuments = linkedDocumentsResult.data ?? [];
  const reconciliationDocuments: DiscrepancyDocument[] = [
    ...linkedDocuments.map((item) => ({
      id: item.id,
      document_type: item.document_type,
      extracted_data: asRecord(item.extracted_data)
    })),
    {
      id: document.id,
      document_type: document.document_type,
      extracted_data: extraction
    }
  ];
  const reconciliationFindings = runShipmentDiscrepancyAudit(reconciliationDocuments);
  const criticalFindings = reconciliationFindings.filter((finding) => finding.severity === "critical_review");
  const reconciliationLookupFailed = associationLookupFailed || Boolean(linkedDocumentsResult.error);
  const canApprove = canReview
    && document.processing_status === "processed"
    && document.extraction_review_status === "pending"
    && missingFields.length === 0
    && !associationAmbiguous
    && !reconciliationLookupFailed
    && criticalFindings.length === 0;
  const visibleFields = Object.entries(extraction)
    .filter(([key, value]) =>
      !["classification_source", "document_specific_fields", "line_items"].includes(key)
      && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0)
    );
  const specificFields = asRecord(extraction.document_specific_fields);
  const specificRows = Object.entries(specificFields).filter(([key, value]) =>
    key !== "document_subtype" && value !== null && value !== ""
  );
  const lineItems = Array.isArray(extraction.line_items) ? extraction.line_items : [];
  const statusMessage = query.review === "approved"
    ? "The draft was approved. The shipment is now available in its operational record."
    : query.review === "rejected"
      ? "The draft was rejected. No new shipment was created from it."
      : null;
  const errorMessage = query.review_error === "not_ready"
    ? "Approval was blocked because required fields or validation checks remain unresolved."
    : query.review_error === "forbidden"
      ? "Your workspace role does not permit this review action."
      : query.review_error
        ? "The review action failed. Refresh and inspect the source before retrying."
        : null;

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <div className="dashboard-user">
          <Link className="button button-secondary" href="/workspace/queue">Back to triage</Link>
          <span>{authData.user.email}</span>
        </div>
      </header>

      <section className="review-page-main draft-review-main">
        <div className="review-breadcrumb"><Link href="/workspace/queue">Triage queue</Link><span>/</span><span>Unlinked document draft</span></div>
        <div className="review-page-heading">
          <div>
            <div className="eyebrow">SOURCE-TO-RECORD / PRE-APPROVAL</div>
            <h1>{String(extraction.bill_of_lading_number ?? extraction.invoice_number ?? document.file_name)}</h1>
            <p>Review the uploaded source and extraction proposal. Nothing on this screen is an approved shipment fact.</p>
          </div>
          <div className="review-shipment-status">
            <span>DOCUMENT STATE</span>
            <strong>{document.processing_status.replaceAll("_", " ")}</strong>
            <small>Human review: {document.extraction_review_status.replaceAll("_", " ")}</small>
          </div>
        </div>

        {statusMessage ? <div className="review-banner review-banner-success" role="status">{statusMessage}</div> : null}
        {errorMessage ? <div className="review-banner review-banner-error" role="alert">{errorMessage}</div> : null}
        {document.processing_error ? <div className="review-banner review-banner-error" role="alert">{document.processing_error}</div> : null}
        {associationAmbiguous ? <div className="review-banner review-banner-error" role="alert">These identifiers match more than one existing shipment. Resolve the shipment association before approval; no shipment will be committed from an ambiguous match.</div> : null}
        {reconciliationLookupFailed ? <div className="review-banner review-banner-error" role="alert">Kyrqen could not complete the shipment-association or linked-document lookup. Approval is disabled until the review data can be loaded safely.</div> : null}

        <div className="draft-review-alert">
          <strong>AI / deterministic extraction is an unverified draft</strong>
          <span>Compare every displayed value against the original file. The current parser stores matching source lines, but does not yet store per-field confidence scores, page coordinates or bounding boxes.</span>
        </div>

        <div className="draft-review-grid">
          <section className="review-source-panel">
            <div className="review-panel-header">
              <div><span className="review-kicker">01 / ORIGINAL FILE</span><h2>Source document</h2></div>
              <span className="review-source-count">PRIVATE PDF</span>
            </div>
            <div className="review-document-meta draft-meta">
              <div><strong>{document.file_name}</strong><span>{document.document_type.replaceAll("_", " ")} · {document.file_size.toLocaleString("en-US")} bytes</span></div>
            </div>
            <div className="review-pdf-frame draft-pdf-frame">
              <iframe
                src={"/api/documents/" + document.id + "/download?inline=1"}
                title={"Source document " + document.file_name}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="review-source-hash">
              <span>SHA-256 SOURCE FINGERPRINT</span>
              <code>{document.sha256}</code>
            </div>
            <p className="review-evidence-footnote">The source is delivered through the authenticated document-download route, which checks workspace membership and uses a short-lived private storage URL.</p>
          </section>

          <section className="review-inspector-panel">
            <div className="review-panel-header">
              <div><span className="review-kicker">02 / STRUCTURED PROPOSAL</span><h2>Extracted fields</h2></div>
              <span className="review-source-count">{visibleFields.length + specificRows.length} FIELDS</span>
            </div>
            <div className="draft-field-list">
              {visibleFields.length || specificRows.length ? (
                <>
                  {visibleFields.map(([key, value]) => {
                    const source = asRecord(evidence[key]);
                    return (
                      <article className="draft-field-card" key={key}>
                        <div><span>{titleFor(key)}</span><strong>{displayValue(value)}</strong></div>
                        <small>
                          {typeof source.page_number === "number"
                            ? "Source page " + source.page_number + " · line " + String(source.line_number ?? "—") + " · " + String(source.matched_label ?? "Matched text")
                            : typeof source.source_line === "string"
                              ? "Source line " + String(source.line_number ?? "—") + " · page coordinate not resolved"
                              : "No direct source anchor stored"}
                        </small>
                        {typeof source.raw_snippet === "string"
                          ? <blockquote>{source.raw_snippet}</blockquote>
                          : typeof source.source_line === "string"
                            ? <blockquote>{source.source_line}</blockquote>
                            : null}
                        {source.bounding_box && typeof source.bounding_box === "object" ? (
                          <em>
                            Normalized source-line box: {Number((source.bounding_box as Record<string, unknown>).x ?? 0).toFixed(4)},
                            {Number((source.bounding_box as Record<string, unknown>).y ?? 0).toFixed(4)},
                            {Number((source.bounding_box as Record<string, unknown>).width ?? 0).toFixed(4)},
                            {Number((source.bounding_box as Record<string, unknown>).height ?? 0).toFixed(4)}
                          </em>
                        ) : null}
                        {typeof source.page_number === "number" && source.source_document_id === document.id ? (
                          <a
                            className="draft-source-page-link"
                            href={"/api/documents/" + document.id + "/download?inline=1#page=" + source.page_number}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Open source page {source.page_number} ↗
                          </a>
                        ) : null}
                        <em>Confidence score: {typeof source.confidence_score === "number" ? source.confidence_score.toFixed(2) : "not calibrated"}</em>
                      </article>
                    );
                  })}
                  {specificRows.map(([key, value]) => {
                    const source = asRecord(evidence[key]);
                    return (
                      <article className="draft-field-card" key={key}>
                        <div><span>{titleFor(key)}</span><strong>{displayValue(value)}</strong></div>
                        <small>{typeof source.page_number === "number" ? "Source page " + source.page_number + " · line " + String(source.line_number ?? "—") : typeof source.source_line === "string" ? "Source line " + String(source.line_number ?? "—") + " · page coordinate not resolved" : "No direct source anchor stored"}</small>
                        {typeof source.raw_snippet === "string" ? <blockquote>{source.raw_snippet}</blockquote> : typeof source.source_line === "string" ? <blockquote>{source.source_line}</blockquote> : null}
                        {source.bounding_box && typeof source.bounding_box === "object" ? <em>Normalized source box: {["x", "y", "width", "height"].map((key) => Number((source.bounding_box as Record<string, unknown>)[key] ?? 0).toFixed(4)).join(", ")}</em> : null}
                        <em>Confidence score: {typeof source.confidence_score === "number" ? source.confidence_score.toFixed(2) : "not calibrated"}</em>
                      </article>
                    );
                  })}
                </>
              ) : (
                <div className="queue-empty"><strong>No structured fields were extracted</strong><p>Inspect the source file manually. This document cannot be approved until its required fields are resolved.</p></div>
              )}
            </div>

            {lineItems.length ? (
              <section className="draft-line-items">
                <h3>Commercial line items</h3>
                <pre>{JSON.stringify(lineItems, null, 2)}</pre>
                <small>Line items are shown as extracted proposals; verify descriptions, quantities, amounts, taxes and HS codes against the invoice.</small>
              </section>
            ) : null}

            <section className="draft-validation-panel">
              <h3>Validation state</h3>
              {missingFields.length ? (
                <ul>{missingFields.map((field) => <li key={field}>{String(field).replaceAll("_", " ")}</li>)}</ul>
              ) : (
                <p>No missing-field flags are stored for this document. This does not mean the source has been independently verified.</p>
              )}
              {reconciliationFindings.length ? (
                <div className="draft-reconciliation-findings">
                  <h4>Cross-document reconciliation</h4>
                  {reconciliationFindings.map((finding, index) => (
                    <article key={finding.rule_code + ":" + finding.field_key + ":" + index} className={"draft-finding draft-finding-" + finding.severity}>
                      <div><strong>{finding.title}</strong><span>{finding.severity.replaceAll("_", " ")}</span></div>
                      <p>{finding.description}</p>
                      <small>{finding.source_document_ids.length} source document(s) · {finding.rule_code}</small>
                    </article>
                  ))}
                </div>
              ) : matchedShipmentId ? (
                <p>No deterministic cross-document discrepancies were found in the linked packet. This is not a customs or legal compliance certification.</p>
              ) : (
                <p>No existing shipment matched this draft. Cross-document checks will be re-run when additional source documents are linked.</p>
              )}
              {canReview ? (
                <>
                  <form action={reviewDocumentAction} className="draft-decision-form">
                    <input type="hidden" name="documentId" value={document.id} />
                    <input type="hidden" name="decision" value="approve" />
                    <input type="hidden" name="returnTo" value="/workspace/queue" />
                    <label htmlFor="draft-override-reason">ISO 6346 override reason (owner/admin only)</label>
                    <input id="draft-override-reason" name="overrideReason" className="upload-select" minLength={10} maxLength={2000} placeholder="Leave empty unless an invalid check digit was verified against the source" />
                    <small>Invalid container check digits block approval. Only an owner/admin may override with a written reason. Malformed identifiers cannot be overridden.</small>
                    <button className="button button-primary" type="submit" disabled={!canApprove}>
                      Approve &amp; commit shipment
                    </button>
                    {!canApprove ? <p className="draft-blocker-note">Approval is disabled until the document is processed, required fields are present, shipment matching is unambiguous, review data is available, and no critical deterministic findings remain.</p> : null}
                  </form>
                  {document.extraction_review_status === "pending" ? (
                    <form action={reviewDocumentAction} className="draft-reject-form">
                      <input type="hidden" name="documentId" value={document.id} />
                      <input type="hidden" name="decision" value="reject" />
                      <input type="hidden" name="returnTo" value="/workspace/queue" />
                      <button className="button button-secondary" type="submit">Reject draft</button>
                    </form>
                  ) : null}
                </>
              ) : (
                <p className="draft-blocker-note">Your current workspace role is read-only for approval. An owner, admin or operations member must review this draft.</p>
              )}
            </section>
          </section>
        </div>
      </section>
    </main>
  );
}
