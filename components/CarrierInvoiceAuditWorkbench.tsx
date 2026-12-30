"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  buildCarrierDisputeDraft,
  buildCarrierInvoiceAudit,
  type CarrierInvoiceComparison,
  type FinancialChargeRecord
} from "@/lib/intelligence/carrier-invoice-audit";
import {
  buildPassThroughRecoverySummary,
  type PassThroughChargeRecord
} from "@/lib/intelligence/pass-through-recovery";

type Row = Record<string, unknown>;

type Props = {
  organizations: Row[];
  shipments: Row[];
  documents: Row[];
  charges: FinancialChargeRecord[];
  historyLimitReached: boolean;
};

function record(value: unknown): Row {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
}
function text(value: unknown, fallback = "Not recorded"): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}
function label(value: unknown): string {
  return text(value, "unknown").replaceAll("_", " ");
}
function currency(amount: number | null, code: string): string {
  if (amount === null) return "Not comparable";
  try {
    return amount.toLocaleString("en-US", { style: "currency", currency: code, currencyDisplay: "code" });
  } catch {
    return amount.toFixed(2) + " " + code;
  }
}

function statusLabel(status: CarrierInvoiceComparison["status"]): string {
  switch (status) {
    case "potential_overage": return "Potential overage";
    case "within_quote": return "Within recorded quote";
    case "ambiguous": return "Ambiguous match";
    case "no_quote": return "No quote recorded";
    case "invalid_amount": return "Invalid amount";
  }
}
function statusClass(status: CarrierInvoiceComparison["status"]): string {
  return status === "potential_overage" ? "is-hold"
    : status === "within_quote" ? "is-cleared"
      : "is-review";
}

export default function CarrierInvoiceAuditWorkbench(props: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [selectedDraft, setSelectedDraft] = useState<CarrierInvoiceComparison | null>(null);
  const audit = useMemo(() => buildCarrierInvoiceAudit(props.charges), [props.charges]);
  const recovery = useMemo(
    () => buildPassThroughRecoverySummary(props.charges.map((charge) => ({ ...charge, customer_billed: charge.customer_billed === true }))),
    [props.charges]
  );
  const shipmentById = useMemo(
    () => new Map(props.shipments.map((shipment) => [String(shipment.id), shipment])),
    [props.shipments]
  );
  const documentById = useMemo(
    () => new Map(props.documents.map((document) => [String(document.id), document])),
    [props.documents]
  );

  async function submitCharge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const form = event.currentTarget;
      const data = new FormData(form);
      const amountText = String(data.get("amount") ?? "");
      const amount = Number(amountText);
      if (!amountText.trim() || !Number.isFinite(amount) || amount < 0) {
        throw new Error("Enter a valid non-negative amount.");
      }
      const incurredLocal = String(data.get("incurredAt") ?? "");
      const incurredAt = incurredLocal ? new Date(incurredLocal) : null;
      if (incurredAt && Number.isNaN(incurredAt.getTime())) throw new Error("Enter a valid charge date.");

      const payload = {
        organizationId: String(data.get("organizationId") ?? ""),
        shipmentId: String(data.get("shipmentId") ?? ""),
        chargeKind: String(data.get("chargeKind") ?? ""),
        direction: String(data.get("direction") ?? ""),
        description: String(data.get("description") ?? "").trim(),
        amount,
        currency: String(data.get("currency") ?? "").trim().toUpperCase(),
        referenceNumber: String(data.get("referenceNumber") ?? "").trim() || null,
        sourceDocumentId: String(data.get("sourceDocumentId") ?? "") || null,
        evidenceNote: String(data.get("evidenceNote") ?? "").trim() || null,
        incurredAt: incurredAt ? incurredAt.toISOString() : null
      };
      const response = await fetch("/api/intelligence/charge-ledger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(result.error, "The financial charge could not be saved."));
      setMessage("Charge evidence recorded. The comparison is being refreshed.");
      form.reset();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The financial charge could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function markPassThroughBilled(event: FormEvent<HTMLFormElement>, charge: FinancialChargeRecord) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = new FormData(form);
      const customerInvoiceReference = String(data.get("customerInvoiceReference") ?? "").trim();
      if (customerInvoiceReference.length < 2 || customerInvoiceReference.length > 160) {
        throw new Error("Enter a customer invoice reference between 2 and 160 characters.");
      }
      const response = await fetch("/api/intelligence/pass-through-recovery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: charge.organization_id,
          chargeId: charge.id,
          customerInvoiceReference
        })
      });
      const result = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(result.error, "The customer billing reference could not be recorded."));
      setMessage("Customer invoice reference recorded. Kyrqen has not issued an invoice or moved money.");
      form.reset();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The customer billing reference could not be recorded.");
    } finally {
      setBusy(false);
    }
  }

  async function copyDisputeDraft() {
    if (!selectedDraft) return;
    const draft = buildCarrierDisputeDraft(selectedDraft);
    if (!draft) return;
    try {
      await navigator.clipboard.writeText("Subject: " + draft.subject + "\n\n" + draft.body);
      setMessage("Dispute draft copied. It has not been sent.");
    } catch {
      setError("Clipboard access was blocked. Select and copy the draft manually.");
    }
  }

  return (
    <div className="protection-workbench">
      {message ? <div className="protection-message" role="status">{message}</div> : null}
      {error ? <div className="protection-error" role="alert">{error}</div> : null}

      <section className="protection-intro panel">
        <div className="eyebrow">KYRQEN PRO / CARRIER BILL AUDIT</div>
        <h1>Check the bill against the recorded quote.</h1>
        <p>Build a source-linked charge ledger for each shipment. Potential variances stay visible for human review.</p>
        <small>This release compares operator-recorded amounts only. It does not connect to carrier rate cards, GPS, terminal gate events, accounts payable or payment controls.</small>
      </section>

      {props.historyLimitReached ? (
        <div className="dashboard-alert" role="alert">
          The workspace charge history exceeds this page&apos;s safe read limit. No complete audit has been calculated; a paginated report is required.
        </div>
      ) : null}

      {!props.historyLimitReached ? (
      <section className="protection-section" aria-labelledby="invoice-audit-metrics">
        <div className="protection-heading">
          <div><div className="eyebrow">01 / RECORDED COST EVIDENCE</div><h2 id="invoice-audit-metrics">Carrier &amp; vendor invoice audit</h2></div>
          <span>{props.charges.length.toLocaleString("en-US")} charge row(s)</span>
        </div>
        <div className="dashboard-metrics">
          <div className="metric-card"><span>Vendor invoice lines</span><strong>{audit.summary.vendorInvoiceLines.toLocaleString("en-US")}</strong><small>Recorded in this workspace</small></div>
          <div className="metric-card"><span>Potential quote overages</span><strong>{audit.summary.potentialOverages.toLocaleString("en-US")}</strong><small>Exact one-to-one pairs only</small></div>
          <div className="metric-card"><span>Needs a quote</span><strong>{audit.summary.noQuote.toLocaleString("en-US")}</strong><small>No baseline available</small></div>
          <div className="metric-card"><span>Ambiguous matches</span><strong>{audit.summary.ambiguousMatches.toLocaleString("en-US")}</strong><small>No variance calculated</small></div>
        </div>
      </section>
      ) : null}

      <section className="protection-section" aria-labelledby="charge-entry-title">
        <div className="protection-heading">
          <div><div className="eyebrow">02 / EVIDENCE INTAKE</div><h2 id="charge-entry-title">Record a shipment charge</h2></div>
          <span>Tenant-scoped · operator entered</span>
        </div>
        <div className="protection-grid">
          <div className="panel protection-card">
            <h3>Add quote or vendor invoice line</h3>
            <p>Enter the same charge description on the quote and vendor bill. Include the carrier/vendor name in the description so different counterparties are not grouped together.</p>
            <form onSubmit={submitCharge}>
              <label>Workspace
                <select name="organizationId" required defaultValue={String(props.organizations[0]?.id ?? "")}>
                  {props.organizations.map((org) => <option key={String(org.id)} value={String(org.id)}>{text(org.name)}</option>)}
                </select>
              </label>
              <label>Shipment
                <select name="shipmentId" required defaultValue="">
                  <option value="" disabled>Select shipment</option>
                  {props.shipments.map((shipment) => (
                    <option key={String(shipment.id)} value={String(shipment.id)}>
                      {text(shipment.reference, String(shipment.id).slice(0, 8))} · {text(shipment.destination_port)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="protection-form-row">
                <label>Record type
                  <select name="direction" required defaultValue="vendor_invoice">
                    <option value="customer_quote">Customer quote / contracted baseline</option>
                    <option value="vendor_invoice">Carrier / vendor invoice</option>
                    <option value="pass_through">Pass-through cost</option>
                    <option value="customer_invoice">Customer invoice line</option>
                  </select>
                </label>
                <label>Charge category
                  <select name="chargeKind" required defaultValue="quoted_freight">
                    <option value="quoted_freight">Quoted freight</option>
                    <option value="vendor_freight">Vendor freight</option>
                    <option value="fuel_surcharge">Fuel surcharge</option>
                    <option value="currency_adjustment">Currency adjustment</option>
                    <option value="peak_season_surcharge">Peak-season surcharge</option>
                    <option value="chassis">Chassis</option>
                    <option value="port_storage">Port storage</option>
                    <option value="customs_inspection">Customs inspection</option>
                    <option value="fumigation">Fumigation</option>
                    <option value="demurrage">Demurrage</option>
                    <option value="detention">Detention</option>
                    <option value="handling">Handling</option>
                    <option value="other">Other</option>
                  </select>
                </label>
              </div>
              <label>Charge description / counterparty<input name="description" required minLength={2} maxLength={500} placeholder="e.g. Carrier A - Ocean freight" /></label>
              <div className="protection-form-row">
                <label>Amount<input name="amount" type="number" min="0" step="0.0001" required placeholder="0.00" /></label>
                <label>Currency<input name="currency" required minLength={3} maxLength={3} placeholder="USD" /></label>
              </div>
              <div className="protection-form-row">
                <label>Quote / invoice reference<input name="referenceNumber" maxLength={160} placeholder="Document reference" /></label>
                <label>Incurred date/time<input name="incurredAt" type="datetime-local" /></label>
              </div>
              <label>Source document<select name="sourceDocumentId" defaultValue=""><option value="">No document linked</option>{props.documents.map((doc) => <option key={String(doc.id)} value={String(doc.id)}>{text(doc.file_name)} · {label(doc.extraction_review_status)}</option>)}</select></label>
              <label>Evidence note<textarea name="evidenceNote" rows={3} maxLength={2000} placeholder="Rate-card clause, quote validity, accessorial approval, tariff or source context." /></label>
              <button className="button button-primary" type="submit" disabled={busy || !props.shipments.length}>Record charge evidence</button>
            </form>
          </div>

          <div className="panel protection-card">
            <h3>How matching works</h3>
            <p>{audit.methodology.matchingRule}</p>
            <div className="protection-list">
              <article className="protection-list-item"><div><strong>Potential overage</strong><small>Vendor amount exceeds the single matched quote by more than {audit.methodology.tolerance.toFixed(2)} currency units.</small></div></article>
              <article className="protection-list-item"><div><strong>Ambiguous match</strong><small>More than one quote or vendor line shares the same match key. No total is guessed.</small></div></article>
              <article className="protection-list-item"><div><strong>No quote</strong><small>Vendor amount is recorded, but no comparable baseline exists.</small></div></article>
              <article className="protection-list-item"><div><strong>Within quote</strong><small>Vendor amount does not exceed the recorded baseline beyond rounding tolerance.</small></div></article>
            </div>
            <small>{audit.methodology.limitation}</small>
          </div>
        </div>
      </section>

      {!props.historyLimitReached ? (
      <>
      <section className="protection-section" aria-labelledby="pass-through-recovery-title">
        <div className="protection-heading">
          <div>
            <div className="eyebrow">03 / CUSTOMER BILLING TRACE</div>
            <h2 id="pass-through-recovery-title">Pass-through cost recovery</h2>
          </div>
          <span>Operator-confirmed references only</span>
        </div>
        <div className="dashboard-metrics">
          <div className="metric-card">
            <span>Pass-through charges</span>
            <strong>{recovery.totalPassThroughCharges.toLocaleString("en-US")}</strong>
            <small>Recorded in the workspace ledger</small>
          </div>
          <div className="metric-card">
            <span>Awaiting customer billing</span>
            <strong>{recovery.unbilledCount.toLocaleString("en-US")}</strong>
            <small>Reference not yet recorded</small>
          </div>
          <div className="metric-card">
            <span>Billing reference recorded</span>
            <strong>{recovery.billedCount.toLocaleString("en-US")}</strong>
            <small>Not a payment or settlement confirmation</small>
          </div>
          <div className="metric-card">
            <span>Invalid amount entries</span>
            <strong>{recovery.invalidAmountCount.toLocaleString("en-US")}</strong>
            <small>Excluded from amount totals</small>
          </div>
        </div>
        {recovery.currencies.length ? (
          <div className="panel protection-card">
            <h3>Recorded totals by currency</h3>
            <div className="protection-list">
              {recovery.currencies.map((item) => (
                <article className="protection-list-item" key={item.currency}>
                  <div>
                    <strong>{item.currency}</strong>
                    <small>Awaiting reference: {item.unbilledCount} line(s) · {currency(item.unbilledAmount, item.currency)}</small>
                    <small>Reference recorded: {item.billedCount} line(s) · {currency(item.billedAmount, item.currency)}</small>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : (
          <div className="panel protection-empty">No pass-through charges are recorded yet.</div>
        )}
        {props.charges.some((charge) => charge.direction === "pass_through" && charge.customer_billed !== true) ? (
          <div className="panel protection-card">
            <h3>Record customer invoice references</h3>
            <p>Enter the reference of the customer invoice that contains each pass-through cost. This records an operator statement only; Kyrqen does not issue the invoice or confirm payment.</p>
            <div className="protection-list">
              {props.charges.filter((charge) => charge.direction === "pass_through" && charge.customer_billed !== true).slice(0, 100).map((charge) => {
                const shipment = shipmentById.get(String(charge.shipment_id));
                const amount = Number(charge.amount);
                const amountLabel = Number.isFinite(amount)
                  ? currency(amount, charge.currency)
                  : "Invalid amount";
                return (
                  <article className="protection-list-item" key={charge.id}>
                    <div>
                      <strong>{text(charge.description)} · {amountLabel}</strong>
                      <small>{text(shipment?.reference, "Shipment")} · {text(charge.reference_number)}</small>
                    </div>
                    <form className="protection-inline-form" onSubmit={(event) => void markPassThroughBilled(event, charge)}>
                      <label>Customer invoice reference
                        <input name="customerInvoiceReference" minLength={2} maxLength={160} required placeholder="Invoice reference" />
                      </label>
                      <button className="button button-secondary" type="submit" disabled={busy}>Record reference</button>
                    </form>
                  </article>
                );
              })}
            </div>
            {props.charges.filter((charge) => charge.direction === "pass_through" && charge.customer_billed !== true).length > 100 ? (
              <small>Showing the latest 100 unbilled pass-through rows. Use a paginated report for the full history.</small>
            ) : null}
          </div>
        ) : null}
        <small>{recovery.methodology} Amount totals are grouped by ISO currency and are never combined across currencies.</small>
      </section>

      <section className="protection-section" aria-labelledby="invoice-comparisons-title">
        <div className="protection-heading">
          <div><div className="eyebrow">03 / VARIANCE REVIEW</div><h2 id="invoice-comparisons-title">Quote-to-invoice comparisons</h2></div>
          <span>Drafts only · no payment action</span>
        </div>
        {audit.comparisons.length ? (
          <div className="protection-list">
            {audit.comparisons.map((item) => {
              const shipment = shipmentById.get(item.shipmentId);
              const quoteDoc = item.quoteRecords[0]?.source_document_id
                ? documentById.get(String(item.quoteRecords[0].source_document_id))
                : null;
              const invoiceDoc = item.vendorRecords[0]?.source_document_id
                ? documentById.get(String(item.vendorRecords[0].source_document_id))
                : null;
              return (
                <article className="panel protection-card" key={item.key}>
                  <div className="protection-heading">
                    <div>
                      <h3>{item.description}</h3>
                      <small>{text(shipment?.reference, "Shipment")} · {label(item.chargeKind)} · {item.currency}</small>
                    </div>
                    <span className={"protection-pill " + statusClass(item.status)}>{statusLabel(item.status)}</span>
                  </div>
                  <div className="protection-form-row">
                    <div><small>Recorded quote</small><strong>{currency(item.quoteAmount, item.currency)}</strong><small>{text(item.quoteRecords[0]?.reference_number)}</small><small>{text(quoteDoc?.file_name, "No quote PDF linked")}</small></div>
                    <div><small>Vendor invoice</small><strong>{currency(item.vendorAmount, item.currency)}</strong><small>{text(item.vendorRecords[0]?.reference_number)}</small><small>{text(invoiceDoc?.file_name, "No vendor PDF linked")}</small></div>
                    <div><small>Potential variance</small><strong>{item.varianceAmount === null ? "Not calculated" : currency(item.varianceAmount, item.currency)}</strong><small>{item.variancePercent === null ? "Percentage unavailable" : item.variancePercent.toFixed(2) + "% of quote"}</small></div>
                  </div>
                  <p>{item.explanation}</p>
                  {item.status === "potential_overage" ? (
                    <button className="button button-secondary" type="button" onClick={() => setSelectedDraft(item)}>Prepare clarification draft</button>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="panel protection-empty">No vendor invoice rows with a recorded comparison group exist yet. Add a quote baseline and the corresponding vendor line to begin.</div>
        )}
        {selectedDraft ? (() => {
          const draft = buildCarrierDisputeDraft(selectedDraft);
          if (!draft) return null;
          return (
            <div className="panel protection-card protection-email-draft">
              <div className="protection-heading"><strong>Unsent carrier clarification draft</strong><button className="button button-secondary" type="button" onClick={() => setSelectedDraft(null)}>Close</button></div>
              <label>Subject<input readOnly value={draft.subject} /></label>
              <label>Message<textarea readOnly rows={14} value={draft.body} /></label>
              <button className="button button-primary" type="button" onClick={() => void copyDisputeDraft()}>Copy draft</button>
              <small>Verify the signed contract, rate period, source documents, accessorial approvals and carrier recipient. This draft does not block or dispute the payable automatically.</small>
            </div>
          );
        })() : null}
      </section>

      <section className="protection-section" aria-labelledby="charge-history-title">
        <div className="protection-heading">
          <div><div className="eyebrow">05 / LEDGER TRACE</div><h2 id="charge-history-title">Recorded charge history</h2></div>
          <span>Latest {Math.min(props.charges.length, 100)} entries</span>
        </div>
        {props.charges.length ? (
          <div className="panel protection-card">
            <div className="protection-list">
              {props.charges.slice(0, 100).map((charge) => {
                const shipment = shipmentById.get(String(charge.shipment_id));
                const document = charge.source_document_id
                  ? documentById.get(String(charge.source_document_id))
                  : null;
                const amount = Number(charge.amount);
                const amountLabel = Number.isFinite(amount)
                  ? amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + text(charge.currency, "")
                  : "Invalid amount";
                return (
                  <article className="protection-list-item" key={String(charge.id)}>
                    <div>
                      <strong>{text(charge.description)} · {amountLabel}</strong>
                      <small>{text(shipment?.reference, "Shipment")} · {label(charge.direction)} · {label(charge.charge_kind)}</small>
                      <small>{text(charge.reference_number)} · {text(document?.file_name, "No linked source PDF")}</small>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="panel protection-empty">No charge ledger records are available in this workspace.</div>
        )}
      </section>
      </>
      ) : null}
    </div>
  );
}
