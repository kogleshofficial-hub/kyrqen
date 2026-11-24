"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type ShipmentOption = {
  id: string;
  organization_id: string;
  reference: string | null;
  carrier: string | null;
};

type DocumentOption = {
  id: string;
  organization_id: string;
  shipment_id: string | null;
  document_type: string;
  processing_status: string;
  extraction_review_status: string;
  file_name: string;
  extracted_data: Record<string, unknown> | null;
};

type Props = {
  shipments: ShipmentOption[];
  documents: DocumentOption[];
};

type ChargeVariance = {
  code: string;
  label: string;
  quoted_amount: number;
  invoiced_amount: number;
  variance_amount: number;
  direction: "overbilled" | "underbilled" | "matched";
  exceeds_one_unit: boolean;
};

type AuditResponse = {
  success?: boolean;
  error?: string;
  auditId?: string;
  currency?: string;
  quotedTotal?: number | null;
  invoicedTotal?: number | null;
  overchargeTotal?: number;
  lineItemVariances?: ChargeVariance[];
  disputeEmailDraft?: string;
};

function formatMoney(value: number, currency: string): string {
  return currency + " " + value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function documentLabel(document: DocumentOption): string {
  const type = document.document_type.replaceAll("_", " ");
  return document.file_name + " · " + type;
}

function sourceRole(document: DocumentOption): string {
  const data = document.extracted_data ?? {};
  const values = [
    data.document_role,
    data.document_subtype,
    data.source_document_type,
    data.record_type
  ];
  return values.filter((item): item is string => typeof item === "string").join(" ").toLowerCase();
}

function isQuoteSource(document: DocumentOption): boolean {
  return /quote|booking|rate confirmation|freight offer|booking confirmation/i.test(
    document.file_name + " " + sourceRole(document)
  );
}

function isInvoiceSource(document: DocumentOption): boolean {
  return document.document_type === "commercial_invoice" ||
    /carrier invoice|final invoice|invoice|tax invoice/i.test(
      document.file_name + " " + sourceRole(document)
    );
}

export function ChargeAuditPanel({ shipments, documents }: Props) {
  const router = useRouter();
  const [shipmentId, setShipmentId] = useState(shipments[0]?.id ?? "");
  const [quoteDocumentId, setQuoteDocumentId] = useState("");
  const [invoiceDocumentId, setInvoiceDocumentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AuditResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const selectedShipment = shipments.find((shipment) => shipment.id === shipmentId) ?? null;
  const eligibleDocuments = useMemo(
    () => documents.filter((document) =>
      document.organization_id === selectedShipment?.organization_id &&
      (document.shipment_id === null || document.shipment_id === shipmentId) &&
      document.processing_status === "processed" &&
      document.extraction_review_status === "approved" &&
      Boolean(document.extracted_data)
    ),
    [documents, shipmentId, selectedShipment?.organization_id]
  );
  const quoteOptions = eligibleDocuments.filter((document) =>
    document.id !== invoiceDocumentId && isQuoteSource(document)
  );
  const invoiceOptions = eligibleDocuments.filter((document) =>
    document.id !== quoteDocumentId && isInvoiceSource(document)
  );

  async function generateDisputeEmail() {
    setError(null);
    setResult(null);
    setCopied(false);

    if (!shipmentId || !quoteDocumentId || !invoiceDocumentId) {
      setError("Select a shipment, an approved carrier quote and an approved final invoice.");
      return;
    }
    if (quoteDocumentId === invoiceDocumentId) {
      setError("Choose two different source documents.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/audit-charges", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-kyrqen-request": "1"
        },
        body: JSON.stringify({
          shipmentId,
          quoteDocumentId,
          invoiceDocumentId
        })
      });
      const payload = await response.json() as AuditResponse;
      if (!response.ok) throw new Error(payload.error ?? "The charge comparison could not be completed.");
      setResult(payload);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The charge comparison failed.");
    } finally {
      setBusy(false);
    }
  }

  async function copyEmailDraft() {
    if (!result?.disputeEmailDraft) return;
    try {
      await navigator.clipboard.writeText(result.disputeEmailDraft);
      setCopied(true);
    } catch {
      setError("Clipboard access was blocked. Select the draft text and copy it manually.");
    }
  }

  return (
    <section className="panel charge-audit-panel">
      <div className="document-review-studio-heading">
        <div>
          <span className="eyebrow">FINANCE OPERATIONS / CARRIER BILLING</span>
          <h2>Carrier quote vs. final invoice</h2>
          <p>Compare approved source documents. Kyrqen only drafts a dispute for an operator to review and send.</p>
        </div>
        <span className="document-review-studio-count">FINANCE REVIEW</span>
      </div>

      <div className="charge-audit-form">
        <div className="document-review-input-field">
          <label htmlFor="charge-audit-shipment">Shipment</label>
          <select
            id="charge-audit-shipment"
            value={shipmentId}
            onChange={(event) => {
              setShipmentId(event.target.value);
              setQuoteDocumentId("");
              setInvoiceDocumentId("");
              setResult(null);
              setError(null);
            }}
          >
            <option value="">Choose a shipment</option>
            {shipments.map((shipment) => (
              <option key={shipment.id} value={shipment.id}>
                {(shipment.reference ?? shipment.id) + (shipment.carrier ? " · " + shipment.carrier : "")}
              </option>
            ))}
          </select>
        </div>

        <div className="document-review-input-field">
          <label htmlFor="charge-audit-quote">Carrier rate quote / booking confirmation</label>
          <select
            id="charge-audit-quote"
            value={quoteDocumentId}
            disabled={!shipmentId}
            onChange={(event) => {
              setQuoteDocumentId(event.target.value);
              setResult(null);
              setError(null);
            }}
          >
            <option value="">Choose approved quote</option>
            {quoteOptions.map((document) => (
              <option key={document.id} value={document.id}>{documentLabel(document)}</option>
            ))}
          </select>
        </div>

        <div className="document-review-input-field">
          <label htmlFor="charge-audit-invoice">Final carrier invoice</label>
          <select
            id="charge-audit-invoice"
            value={invoiceDocumentId}
            disabled={!shipmentId}
            onChange={(event) => {
              setInvoiceDocumentId(event.target.value);
              setResult(null);
              setError(null);
            }}
          >
            <option value="">Choose approved invoice</option>
            {invoiceOptions.map((document) => (
              <option key={document.id} value={document.id}>{documentLabel(document)}</option>
            ))}
          </select>
        </div>

        <div className="charge-audit-form-actions">
          <span>{eligibleDocuments.length} approved document{eligibleDocuments.length === 1 ? "" : "s"} linked to this shipment</span>
          <button
            className="button button-primary"
            type="button"
            disabled={busy || !shipmentId || !quoteDocumentId || !invoiceDocumentId}
            onClick={generateDisputeEmail}
          >
            {busy ? "Comparing charges..." : "Generate Dispute Email"}
          </button>
        </div>
      </div>

      {shipmentId && eligibleDocuments.length > 0 && quoteOptions.length === 0 ? (
        <p className="charge-audit-note">No linked document is labelled as a carrier quote or booking confirmation. Check the document name or add a clear quote label.</p>
      ) : null}
      {shipmentId && eligibleDocuments.length > 0 && invoiceOptions.length === 0 ? (
        <p className="charge-audit-note">No linked document is identified as an invoice. Approve and link the final carrier invoice first.</p>
      ) : null}
      {!shipmentId || eligibleDocuments.length === 0 ? (
        <p className="charge-audit-note">
          {selectedShipment
            ? "Choose approved quote and invoice documents from this workspace. When the audit is saved, Kyrqen links both documents to this shipment in the same database transaction."
            : "Choose a shipment with approved source documents to begin."}
        </p>
      ) : null}

      {error ? <p className="document-review-feedback is-error" role="alert">{error}</p> : null}

      {result?.success ? (
        <div className="charge-audit-result" role="status">
          <div className="charge-audit-summary">
            <div>
              <span>Quoted total</span>
              <strong>{result.currency && result.quotedTotal !== null && result.quotedTotal !== undefined
                ? formatMoney(result.quotedTotal, result.currency)
                : "Not stated"}</strong>
            </div>
            <div>
              <span>Invoiced total</span>
              <strong>{result.currency && result.invoicedTotal !== null && result.invoicedTotal !== undefined
                ? formatMoney(result.invoicedTotal, result.currency)
                : "Not stated"}</strong>
            </div>
            <div className="charge-audit-overcharge">
              <span>Line items above quote by more than 1.00</span>
              <strong>{result.currency ? formatMoney(result.overchargeTotal ?? 0, result.currency) : "Not calculated"}</strong>
            </div>
          </div>

          <div className="shipment-table-wrap">
            <table className="shipment-table charge-audit-table">
              <thead>
                <tr>
                  <th>CHARGE</th>
                  <th>QUOTED</th>
                  <th>INVOICED</th>
                  <th>VARIANCE</th>
                </tr>
              </thead>
              <tbody>
                {(result.lineItemVariances ?? []).map((item) => (
                  <tr key={item.code}>
                    <td>{item.label}</td>
                    <td>{result.currency ? formatMoney(item.quoted_amount, result.currency) : item.quoted_amount.toFixed(2)}</td>
                    <td>{result.currency ? formatMoney(item.invoiced_amount, result.currency) : item.invoiced_amount.toFixed(2)}</td>
                    <td className={item.exceeds_one_unit ? "charge-audit-variance-critical" : "charge-audit-variance"}>
                      {item.variance_amount > 0 ? "+" : ""}
                      {result.currency ? formatMoney(item.variance_amount, result.currency) : item.variance_amount.toFixed(2)}
                      <small>{item.direction.replaceAll("_", " ")}</small>
                    </td>
                  </tr>
                ))}
                {(result.lineItemVariances ?? []).length === 0 ? (
                  <tr><td className="table-empty" colSpan={4}>No comparable named line items were found in both documents.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <div className="charge-audit-email">
            <div className="charge-audit-email-heading">
              <strong>Dispute email draft</strong>
              <button className="button button-secondary" type="button" onClick={copyEmailDraft}>
                {copied ? "Copied" : "Copy draft"}
              </button>
            </div>
            <textarea aria-label="Dispute email draft" readOnly value={result.disputeEmailDraft ?? ""} rows={9} />
            <p>The comparison is a review aid. Check the booking terms, surcharges, billing currency and supporting carrier tariff before sending.</p>
          </div>
          {result.auditId ? <small className="charge-audit-record-id">Audit record: {result.auditId}</small> : null}
        </div>
      ) : null}
    </section>
  );
}
