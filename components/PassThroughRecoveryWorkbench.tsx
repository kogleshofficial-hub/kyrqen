"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { buildPassThroughRecoverySummary, type PassThroughChargeRecord } from "@/lib/intelligence/pass-through-recovery";

type Row = Record<string, unknown>;
type Props = {
  organizations: Row[];
  shipments: Row[];
  documents: Row[];
  charges: PassThroughChargeRecord[];
  historyLimitReached: boolean;
  dataUnavailable: boolean;
};

function text(value: unknown, fallback = "Not recorded"): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}
function formatAmount(amount: number, currency: string): string {
  return amount.toLocaleString("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "code"
  });
}
function record(value: unknown): Row {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
}

export default function PassThroughRecoveryWorkbench(props: Props) {
  const router = useRouter();
  const summary = useMemo(
    () => buildPassThroughRecoverySummary(props.charges),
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
  const organizationById = useMemo(
    () => new Map(props.organizations.map((organization) => [String(organization.id), organization])),
    [props.organizations]
  );
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const unbilled = props.charges.filter((charge) => charge.customer_billed !== true);
  const billed = props.charges.filter((charge) => charge.customer_billed === true);

  async function confirmBilling(event: FormEvent<HTMLFormElement>, charge: PassThroughChargeRecord) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const invoiceReference = String(formData.get("invoiceReference") ?? "").trim();
    if (invoiceReference.length < 2) {
      setError("Enter the customer invoice reference before confirming recovery.");
      return;
    }
    setBusyId(charge.id);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/intelligence/pass-through-recovery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: charge.organization_id,
          chargeId: charge.id,
          customerInvoiceReference: invoiceReference
        })
      });
      const payload = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(payload.error, "Customer billing could not be confirmed."));
      setMessage("Customer invoice reference saved. The pass-through item is marked as billed.");
      form.reset();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Customer billing could not be confirmed.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="protection-workbench">
      {message ? <div className="protection-message" role="status">{message}</div> : null}
      {error ? <div className="protection-error" role="alert">{error}</div> : null}

      <section className="protection-intro panel">
        <div className="eyebrow">KYRQEN PRO / ENGINE 12</div>
        <h1>Pass-through cost recovery</h1>
        <p>Find recorded shipment costs that have not yet been linked to a customer invoice reference.</p>
        <small>This is a billing-control queue, not an invoicing or payment system. An operator must confirm that each item is recoverable under the customer contract before marking it billed.</small>
      </section>

      {props.dataUnavailable ? (
        <div className="dashboard-alert" role="alert">The charge, shipment or document ledger could not be loaded completely. No recovery totals are available.</div>
      ) : props.historyLimitReached ? (
        <div className="dashboard-alert" role="alert">
          The workspace charge history exceeds this page&apos;s safe read limit. No partial recovery totals or queue are shown.
        </div>
      ) : (
        <>
          <section className="protection-section" aria-labelledby="recovery-metrics">
            <div className="protection-heading">
              <div><div className="eyebrow">01 / RECOVERY POSITION</div><h2 id="recovery-metrics">Recorded pass-through charges</h2></div>
              <span>{summary.totalPassThroughCharges.toLocaleString("en-US")} ledger entries</span>
            </div>
            <div className="dashboard-metrics">
              <div className="metric-card"><span>Awaiting billing reference</span><strong>{summary.unbilledCount.toLocaleString("en-US")}</strong><small>Needs operator review</small></div>
              <div className="metric-card"><span>Marked billed</span><strong>{summary.billedCount.toLocaleString("en-US")}</strong><small>Customer invoice references recorded</small></div>
              <div className="metric-card"><span>Recorded pass-through items</span><strong>{summary.totalPassThroughCharges.toLocaleString("en-US")}</strong><small>All currencies retained separately</small></div>
              <div className="metric-card"><span>Invalid ledger amounts</span><strong>{summary.invalidAmountCount.toLocaleString("en-US")}</strong><small>Excluded from monetary totals</small></div>
            </div>
          </section>

          <section className="protection-section" aria-labelledby="currency-totals">
            <div className="protection-heading">
              <div><div className="eyebrow">02 / CURRENCY BREAKDOWN</div><h2 id="currency-totals">Unbilled amount by currency</h2></div>
              <span>No cross-currency conversion</span>
            </div>
            {summary.currencies.length ? (
              <div className="dashboard-metrics">
                {summary.currencies.map((currency) => (
                  <div className="metric-card" key={currency.currency}>
                    <span>{currency.currency}</span>
                    <strong>{formatAmount(currency.unbilledAmount, currency.currency)}</strong>
                    <small>{currency.unbilledCount} awaiting billing reference · {currency.billedCount} marked billed</small>
                  </div>
                ))}
              </div>
            ) : (
              <div className="panel protection-empty">No pass-through charge rows are recorded for these workspaces.</div>
            )}
            <p className="protection-note">{summary.methodology}</p>
          </section>

          <section className="protection-section" aria-labelledby="unbilled-queue">
            <div className="protection-heading">
              <div><div className="eyebrow">03 / OPERATOR REVIEW</div><h2 id="unbilled-queue">Awaiting customer invoice reference</h2></div>
              <span>{unbilled.length.toLocaleString("en-US")} open</span>
            </div>
            {unbilled.length ? (
              <div className="protection-list">
                {unbilled.map((charge) => {
                  const shipment = shipmentById.get(charge.shipment_id);
                  const document = charge.source_document_id ? documentById.get(charge.source_document_id) : null;
                  const organization = organizationById.get(charge.organization_id);
                  const amount = Number(charge.amount);
                  const amountLabel = Number.isFinite(amount)
                    ? formatAmount(amount, charge.currency)
                    : "Invalid amount";
                  return (
                    <article className="panel protection-card" key={charge.id}>
                      <div className="protection-heading">
                        <div>
                          <h3>{charge.description}</h3>
                          <small>{text(shipment?.reference, "Shipment")} · {text(organization?.name, "Workspace")} · {charge.currency}</small>
                        </div>
                        <span className="protection-pill is-review">Awaiting billing</span>
                      </div>
                      <div className="protection-form-row">
                        <div><small>Pass-through amount</small><strong>{amountLabel}</strong></div>
                        <div><small>Source reference</small><strong>{text(charge.reference_number)}</strong></div>
                        <div><small>Source PDF</small><strong>{text(document?.file_name, "No PDF linked")}</strong></div>
                      </div>
                      <p>{text(charge.evidence_note, "No supporting note was recorded. Check the source document and customer contract before billing.")}</p>
                      <form onSubmit={(event) => void confirmBilling(event, charge)}>
                        <label>Customer invoice reference
                          <input name="invoiceReference" minLength={2} maxLength={160} required placeholder="e.g. INV-2026-0042" />
                        </label>
                        <button className="button button-primary" type="submit" disabled={busyId === charge.id}>
                          {busyId === charge.id ? "Saving..." : "Confirm customer billed"}
                        </button>
                      </form>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="panel protection-empty">No unbilled pass-through entries are awaiting a customer invoice reference.</div>
            )}
          </section>

          <section className="protection-section" aria-labelledby="billed-history">
            <div className="protection-heading">
              <div><div className="eyebrow">04 / RECOVERY TRACE</div><h2 id="billed-history">Previously marked billed</h2></div>
              <span>Latest {Math.min(billed.length, 50)}</span>
            </div>
            {billed.length ? (
              <div className="panel protection-card">
                <div className="protection-list">
                  {billed.slice(0, 50).map((charge) => (
                    <article className="protection-list-item" key={charge.id}>
                      <div>
                        <strong>{charge.description} · {formatAmount(Number(charge.amount), charge.currency)}</strong>
                        <small>{text(shipmentById.get(charge.shipment_id)?.reference, "Shipment")} · Customer invoice: {text(charge.customer_invoice_reference)}</small>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ) : (
              <div className="panel protection-empty">No pass-through charge has been marked billed yet.</div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
