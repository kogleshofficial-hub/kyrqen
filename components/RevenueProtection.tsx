"use client";

import { useState, type FormEvent } from "react";

type Organization = { id: string; name: string };
type Shipment = { id: string; organization_id: string; reference: string | null; tracking_number: string | null };
type SourceDocument = { id: string; organization_id: string; document_type: string; file_name: string };

const CHARGES = [
  ["base_ocean_freight", "Base ocean freight"],
  ["baf_fuel_surcharge", "BAF / fuel surcharge"],
  ["thc_terminal_handling", "THC / terminal handling"],
  ["documentation_fee", "Documentation fee"],
  ["detention_demurrage", "Detention / demurrage"]
] as const;

type AmountRow = { quoted: string; invoiced: string };
type AuditResult = {
  audit_id: string;
  status: string;
  currency: string;
  quoted_total: number;
  invoiced_total: number;
  discrepancy_total: number;
  line_items: Array<{
    charge_code: string;
    quoted_amount: number;
    invoiced_amount: number;
    variance_amount: number;
    requires_review: boolean;
  }>;
  dispute_email_draft: string | null;
  note: string;
};

type ClassificationResult = {
  provider: string;
  source_document_id?: string | null;
  source_file_name?: string | null;
  items: Array<{
    description: string;
    hs_code: string | null;
    estimated_confidence: number | null;
    rationale: string;
  }>;
  compliance_flags: Array<{ code: string; severity: string; message: string }>;
  disclaimer: string;
};

function money(value: number, currency: string) {
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      currencyDisplay: "code"
    }).format(value);
  } catch {
    return currency + " " + value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
}

export function RevenueProtection({
  organizations,
  shipments,
  documents
}: {
  organizations: Organization[];
  shipments: Shipment[];
  documents: SourceDocument[];
}) {
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const [currency, setCurrency] = useState("USD");
  const [shipmentId, setShipmentId] = useState("");
  const [quoteDocumentId, setQuoteDocumentId] = useState("");
  const [invoiceDocumentId, setInvoiceDocumentId] = useState("");
  const [rows, setRows] = useState<AmountRow[]>(CHARGES.map(() => ({ quoted: "", invoiced: "" })));
  const [auditResult, setAuditResult] = useState<AuditResult | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [goodsText, setGoodsText] = useState("");
  const [goodsDocumentId, setGoodsDocumentId] = useState("");
  const [countryOfOrigin, setCountryOfOrigin] = useState("");
  const [incoterms, setIncoterms] = useState("");
  const [grossWeight, setGrossWeight] = useState("");
  const [netWeight, setNetWeight] = useState("");
  const [classBusy, setClassBusy] = useState(false);
  const [classError, setClassError] = useState<string | null>(null);
  const [classResult, setClassResult] = useState<ClassificationResult | null>(null);

  const visibleShipments = shipments.filter((shipment) => shipment.organization_id === organizationId);
  const visibleDocuments = documents.filter((document) => document.organization_id === organizationId);
  const invoiceDocuments = visibleDocuments.filter((document) => document.document_type === "commercial_invoice");
  const invoiceAndPackingDocuments = visibleDocuments.filter((document) =>
    ["commercial_invoice", "packing_list"].includes(document.document_type)
  );

  function updateRow(index: number, key: keyof AmountRow, value: string) {
    setRows((previous) => previous.map((row, rowIndex) =>
      rowIndex === index ? { ...row, [key]: value } : row
    ));
  }

  async function createAudit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuditError(null);
    setAuditResult(null);
    setCopied(false);
    if (!organizationId) {
      setAuditError("Select a workspace.");
      return;
    }
    if (!/^[A-Za-z]{3}$/.test(currency)) {
      setAuditError("Enter a three-letter currency code.");
      return;
    }

    const lineItems: Array<{ charge_code: string; quoted_amount: number; invoiced_amount: number }> = [];
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (!row.quoted.trim() && !row.invoiced.trim()) continue;
      if (!row.quoted.trim() || !row.invoiced.trim()) {
        setAuditError("Enter both the quoted and invoiced amount for each charge you compare.");
        return;
      }
      const quoted = Number(row.quoted);
      const invoiced = Number(row.invoiced);
      if (!Number.isFinite(quoted) || !Number.isFinite(invoiced) || quoted < 0 || invoiced < 0) {
        setAuditError("Charge amounts must be valid, non-negative numbers.");
        return;
      }
      lineItems.push({
        charge_code: CHARGES[index][0],
        quoted_amount: quoted,
        invoiced_amount: invoiced
      });
    }
    if (lineItems.length === 0) {
      setAuditError("Enter at least one quoted and invoiced line item.");
      return;
    }

    setAuditBusy(true);
    try {
      const response = await fetch("/api/audit-charges", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-kyrqen-request": "1" },
        body: JSON.stringify({
          organization_id: organizationId,
          shipment_id: shipmentId || null,
          quote_document_id: quoteDocumentId || null,
          invoice_document_id: invoiceDocumentId || null,
          currency: currency.toUpperCase(),
          line_items: lineItems
        })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "The freight invoice audit failed.");
      setAuditResult(payload as AuditResult);
    } catch (cause) {
      setAuditError(cause instanceof Error ? cause.message : "The freight invoice audit failed.");
    } finally {
      setAuditBusy(false);
    }
  }

  async function classifyGoods(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setClassError(null);
    setClassResult(null);
    if (!organizationId) {
      setClassError("Select a workspace.");
      return;
    }
    const descriptions = goodsText.split("\n").map((value) => value.trim()).filter(Boolean);
    if (!goodsDocumentId && (descriptions.length === 0 || descriptions.length > 20)) {
      setClassError("Select an invoice or packing list, or enter between one and twenty goods descriptions.");
      return;
    }
    if (descriptions.some((description) => description.length < 4 || description.length > 500)) {
      setClassError("Each goods description must be between 4 and 500 characters.");
      return;
    }

    setClassBusy(true);
    try {
      const response = await fetch("/api/classify-goods", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-kyrqen-request": "1" },
        body: JSON.stringify({
          organization_id: organizationId,
          document_id: goodsDocumentId || null,
          items: descriptions.map((description) => ({
            description,
            country_of_origin: countryOfOrigin.trim() || null
          })),
          incoterms: incoterms.trim() || null,
          gross_weight_kg: grossWeight === "" ? null : Number(grossWeight),
          net_weight_kg: netWeight === "" ? null : Number(netWeight)
        })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "The HS-code screening failed.");
      setClassResult(payload as ClassificationResult);
    } catch (cause) {
      setClassError(cause instanceof Error ? cause.message : "The HS-code screening failed.");
    } finally {
      setClassBusy(false);
    }
  }

  async function copyDraft() {
    if (!auditResult?.dispute_email_draft) return;
    try {
      await navigator.clipboard.writeText(auditResult.dispute_email_draft);
      setCopied(true);
    } catch {
      setAuditError("Clipboard access was unavailable. Select and copy the draft text manually.");
    }
  }

  return (
    <section className="panel revenue-panel">
      <div className="panel-header"><h2>Revenue protection</h2><span>FINANCE WORKSPACE TOOLS</span></div>
      <div className="revenue-workspace-picker">
        <label className="field-label" htmlFor="revenue-organization">Workspace</label>
        <select id="revenue-organization" className="upload-select" value={organizationId} onChange={(event) => {
          setOrganizationId(event.target.value);
          setShipmentId("");
          setQuoteDocumentId("");
          setInvoiceDocumentId("");
          setGoodsDocumentId("");
          setAuditResult(null);
          setClassResult(null);
        }}>
          {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
        </select>
      </div>

      <div className="revenue-grid">
        <section className="revenue-tool">
          <div className="eyebrow">01 / QUOTE-TO-INVOICE CHECK</div>
          <h3>Find freight charge variances</h3>
          <p>Enter the quote and final-invoice values by charge code. Link the original source documents to the saved audit; amounts are operator-entered in this release. Differences greater than 1.00 currency unit are flagged for review.</p>
          <form onSubmit={createAudit}>
            <div className="revenue-form-row revenue-source-row">
              <label>Quote source document
                <select value={quoteDocumentId} onChange={(event) => setQuoteDocumentId(event.target.value)}>
                  <option value="">No source linked</option>
                  {invoiceDocuments.map((document) => <option key={document.id} value={document.id}>{document.file_name}</option>)}
                </select>
              </label>
              <label>Final invoice source document
                <select value={invoiceDocumentId} onChange={(event) => setInvoiceDocumentId(event.target.value)}>
                  <option value="">No source linked</option>
                  {visibleDocuments.map((document) => <option key={document.id} value={document.id}>{document.file_name}</option>)}
                </select>
              </label>
            </div>
            <div className="revenue-form-row">
              <label>Currency
                <input value={currency} maxLength={3} onChange={(event) => setCurrency(event.target.value.toUpperCase())} placeholder="USD" />
              </label>
              <label>Shipment (optional)
                <select value={shipmentId} onChange={(event) => setShipmentId(event.target.value)}>
                  <option value="">Not linked</option>
                  {visibleShipments.map((shipment) => (
                    <option key={shipment.id} value={shipment.id}>{shipment.reference ?? shipment.tracking_number ?? shipment.id.slice(0, 8)}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="charge-table">
              <div className="charge-table-head"><span>Charge</span><span>Quoted</span><span>Invoiced</span></div>
              {CHARGES.map(([code, label], index) => (
                <div className="charge-table-row" key={code}>
                  <strong>{label}</strong>
                  <input aria-label={label + " quoted amount"} type="number" min="0" step="0.01" value={rows[index].quoted} onChange={(event) => updateRow(index, "quoted", event.target.value)} placeholder="0.00" />
                  <input aria-label={label + " invoiced amount"} type="number" min="0" step="0.01" value={rows[index].invoiced} onChange={(event) => updateRow(index, "invoiced", event.target.value)} placeholder="0.00" />
                </div>
              ))}
            </div>
            <button className="button button-primary" type="submit" disabled={auditBusy}>{auditBusy ? "Comparing charges..." : "Run charge audit"}</button>
          </form>
          {auditError ? <p className="dashboard-error" role="alert">{auditError}</p> : null}
          {auditResult ? (
            <div className="revenue-result" role="status">
              <div className="revenue-result-metrics">
                <div><span>Quoted</span><strong>{money(auditResult.quoted_total, auditResult.currency)}</strong></div>
                <div><span>Invoiced</span><strong>{money(auditResult.invoiced_total, auditResult.currency)}</strong></div>
                <div><span>Absolute difference</span><strong>{money(auditResult.discrepancy_total, auditResult.currency)}</strong></div>
              </div>
              <span className={"status-tag " + (auditResult.status === "needs_review" ? "status-tag-needs_review" : "status-tag-processed")}>{auditResult.status.replaceAll("_", " ")}</span>
              <div className="charge-findings">
                {auditResult.line_items.map((item) => (
                  <div key={item.charge_code}>
                    <span>{item.charge_code.replaceAll("_", " ")}</span>
                    <strong>{money(item.variance_amount, auditResult.currency)}</strong>
                    <small>{item.requires_review ? "Review required" : "Within threshold"}</small>
                  </div>
                ))}
              </div>
              {auditResult.dispute_email_draft ? (
                <div className="dispute-draft">
                  <div><strong>Dispute email draft</strong><button type="button" className="button button-secondary" onClick={copyDraft}>{copied ? "Copied" : "Copy draft"}</button></div>
                  <pre>{auditResult.dispute_email_draft}</pre>
                </div>
              ) : null}
              <small>{auditResult.note}</small>
            </div>
          ) : null}
        </section>

        <section className="revenue-tool">
          <div className="eyebrow">02 / GOODS CLASSIFICATION SCREEN</div>
          <h3>Review suggested HS codes</h3>
          <p>Use extracted line descriptions from a saved commercial invoice or packing list, or enter them manually. Suggestions remain advisory and must be checked against the destination tariff schedule.</p>
          <form onSubmit={classifyGoods}>
            <label className="revenue-block-label">Use extracted goods from a source document (optional)
              <select value={goodsDocumentId} onChange={(event) => setGoodsDocumentId(event.target.value)}>
                <option value="">Enter descriptions manually</option>
                {invoiceAndPackingDocuments.map((document) => <option key={document.id} value={document.id}>{document.file_name} · {document.document_type.replaceAll("_", " ")}</option>)}
              </select>
            </label>
            <label className="revenue-block-label">Goods descriptions, one per line
              <textarea rows={5} value={goodsText} onChange={(event) => setGoodsText(event.target.value)} placeholder={"Example: stainless steel kitchen sink\nExample: cotton knitted T-shirts"} disabled={Boolean(goodsDocumentId)} />
            </label>
            <div className="revenue-form-row">
              <label>Country of origin
                <input value={countryOfOrigin} onChange={(event) => setCountryOfOrigin(event.target.value)} placeholder="Enter country" />
              </label>
              <label>Incoterms
                <input value={incoterms} onChange={(event) => setIncoterms(event.target.value)} placeholder="e.g. FOB" />
              </label>
            </div>
            <div className="revenue-form-row">
              <label>Gross weight (kg)
                <input type="number" min="0" step="any" value={grossWeight} onChange={(event) => setGrossWeight(event.target.value)} placeholder="Optional" />
              </label>
              <label>Net weight (kg)
                <input type="number" min="0" step="any" value={netWeight} onChange={(event) => setNetWeight(event.target.value)} placeholder="Optional" />
              </label>
            </div>
            <button className="button button-primary" type="submit" disabled={classBusy}>{classBusy ? "Screening goods..." : "Suggest HS codes"}</button>
          </form>
          {classError ? <p className="dashboard-error" role="alert">{classError}</p> : null}
          {classResult ? (
            <div className="revenue-result" role="status">
              {classResult.source_file_name ? <small>Source document: {classResult.source_file_name}</small> : null}
              {classResult.items.map((item, index) => (
                <article className="hs-result-item" key={item.description + index}>
                  <strong>{item.hs_code ?? "No reliable suggestion"}</strong>
                  <span>{item.description}</span>
                  {item.estimated_confidence !== null ? <small>Estimated confidence: {Math.round(item.estimated_confidence * 100)}% (model self-assessment)</small> : null}
                  <p>{item.rationale}</p>
                </article>
              ))}
              {classResult.compliance_flags.map((flag) => (
                <div className="extraction-warning" key={flag.code}>
                  <strong>{flag.code.replaceAll("_", " ")}</strong><span>{flag.message}</span>
                </div>
              ))}
              <small>{classResult.disclaimer}</small>
            </div>
          ) : null}
        </section>
      </div>
      <p className="document-register-footnote">Access is limited to workspace owners, admins and finance members for charge audits. HS suggestions are preliminary screening only and do not replace a customs broker or official tariff ruling.</p>
    </section>
  );
}
