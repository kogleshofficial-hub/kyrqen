"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Organization = { id: string; name: string; slug: string; inbound_email_alias: string };
type Shipment = {
  id: string;
  organization_id: string;
  tracking_number: string | null;
  reference: string | null;
  carrier: string | null;
  origin_port: string | null;
  destination_port: string | null;
  status: string;
  risk_level: string;
  demurrage_deadline: string | null;
  estimated_demurrage_daily_rate: number | null;
  demurrage_currency: string | null;
  customs_required: boolean;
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
type AuditFinding = { type: string; severity: string; title: string; detail: string; amount: number | null };
type AuditResult = {
  success?: boolean;
  error?: string;
  currency?: string | null;
  quotedTotal?: number | null;
  invoicedTotal?: number | null;
  discrepancyTotal?: number | null;
  findings?: AuditFinding[];
  disputeEmailDraft?: string;
  requiresHumanReview?: boolean;
};

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

export function V2OperationsPanel({
  organizations,
  shipments,
  riskAlerts
}: {
  organizations: Organization[];
  shipments: Shipment[];
  riskAlerts: RiskAlert[];
}) {
  const router = useRouter();
  const firstShipment = shipments[0];
  const [organizationId, setOrganizationId] = useState(firstShipment?.organization_id ?? organizations[0]?.id ?? "");
  const [shipmentId, setShipmentId] = useState(firstShipment?.id ?? "");
  const selectedShipment = shipments.find((shipment) => shipment.id === shipmentId);
  const [deadline, setDeadline] = useState(localDateTime(firstShipment?.demurrage_deadline ?? null));
  const [dailyRate, setDailyRate] = useState(firstShipment?.estimated_demurrage_daily_rate?.toString() ?? "");
  const [currency, setCurrency] = useState(firstShipment?.demurrage_currency ?? "USD");
  const [customsRequired, setCustomsRequired] = useState(firstShipment?.customs_required ?? false);
  const [consigneeEmail, setConsigneeEmail] = useState("");
  const [consigneePhone, setConsigneePhone] = useState("");
  const [notificationConsent, setNotificationConsent] = useState(false);
  const [milestone, setMilestone] = useState("departed_origin");
  const [channel, setChannel] = useState<"email" | "whatsapp">("email");
  const [savingRisk, setSavingRisk] = useState(false);
  const [sending, setSending] = useState(false);
  const [riskMessage, setRiskMessage] = useState("");
  const [notifyMessage, setNotifyMessage] = useState("");
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditMessage, setAuditMessage] = useState("");
  const [auditResult, setAuditResult] = useState<AuditResult | null>(null);
  const [copiedAlias, setCopiedAlias] = useState<string | null>(null);

  function changeShipment(nextId: string) {
    const next = shipments.find((shipment) => shipment.id === nextId);
    setShipmentId(nextId);
    if (!next) return;
    setOrganizationId(next.organization_id);
    setDeadline(localDateTime(next.demurrage_deadline));
    setDailyRate(next.estimated_demurrage_daily_rate?.toString() ?? "");
    setCurrency(next.demurrage_currency ?? "USD");
    setCustomsRequired(next.customs_required);
    setRiskMessage("");
    setNotifyMessage("");
  }

  async function saveRiskSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedShipment) return;
    setSavingRisk(true);
    setRiskMessage("");
    try {
      const response = await fetch("/api/shipments/risk", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-kyrqen-request": "1" },
        body: JSON.stringify({
          organizationId,
          shipmentId,
          demurrageDeadline: deadline ? new Date(deadline).toISOString() : null,
          dailyRate: dailyRate.trim() ? Number(dailyRate) : null,
          currency: dailyRate.trim() ? currency : null,
          customsRequired,
          consigneeEmail: consigneeEmail.trim() || null,
          consigneePhone: consigneePhone.trim() || null,
          notificationConsent
        })
      });
      const payload = await response.json() as { error?: string; riskLevel?: string; hasCustomsDeclaration?: boolean };
      if (!response.ok) throw new Error(payload.error ?? "Shipment settings could not be saved.");
      setRiskMessage("Saved. Current calculated risk: " + (payload.riskLevel ?? "on_track").replaceAll("_", " ") +
        (customsRequired ? (payload.hasCustomsDeclaration ? " · customs declaration found" : " · customs declaration still missing") : ""));
      router.refresh();
    } catch (error) {
      setRiskMessage(error instanceof Error ? error.message : "Unable to save shipment settings.");
    } finally {
      setSavingRisk(false);
    }
  }

  async function notifyConsignee() {
    if (!selectedShipment) return;
    setSending(true);
    setNotifyMessage("");
    try {
      const response = await fetch("/api/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-kyrqen-request": "1" },
        body: JSON.stringify({
          organizationId,
          shipmentId,
          channel,
          milestone,
          idempotencyKey: crypto.randomUUID()
        })
      });
      const payload = await response.json() as { error?: string; success?: boolean; trackingUrl?: string; duplicate?: boolean };
      if (!response.ok) throw new Error(payload.error ?? "Notification could not be sent.");
      setNotifyMessage(payload.duplicate ? "This exact notification was already sent." : "Provider accepted the message. A secure tracking link was included.");
      router.refresh();
    } catch (error) {
      setNotifyMessage(error instanceof Error ? error.message : "Unable to send the consignee update.");
    } finally {
      setSending(false);
    }
  }

  async function auditInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuditBusy(true);
    setAuditMessage("");
    setAuditResult(null);
    const form = event.currentTarget;
    const formData = new FormData(form);
    formData.set("organizationId", organizationId || organizations[0]?.id || "");
    if (shipmentId) formData.set("shipmentId", shipmentId);
    try {
      const response = await fetch("/api/audit-invoice", {
        method: "POST",
        headers: { "x-kyrqen-request": "1" },
        body: formData
      });
      const payload = await response.json() as AuditResult;
      if (!response.ok) throw new Error(payload.error ?? "Invoice comparison failed.");
      setAuditResult(payload);
      setAuditMessage("Comparison saved to the finance audit trail. Review every source document before sending a dispute.");
      form.reset();
      router.refresh();
    } catch (error) {
      setAuditMessage(error instanceof Error ? error.message : "Invoice comparison failed.");
    } finally {
      setAuditBusy(false);
    }
  }

  return (
    <section className="v2-panel-stack">
      <section className="panel inbound-panel">
        <div className="panel-header">
          <h2>Zero-friction document inbox</h2>
          <span>FORWARDED EMAIL → SOURCE REGISTER</span>
        </div>
        <div className="v2-panel-body">
          <p className="v2-muted">Forward a freight email with its PDF attachments to the matching workspace address. Kyrqen validates and records supported PDFs, then links extracted shipment data where a tracking number is present.</p>
          <div className="alias-list">
            {organizations.map((organization) => {
              const address = organization.inbound_email_alias + "@" + (process.env.NEXT_PUBLIC_INBOUND_EMAIL_DOMAIN || "in.kyrqen.io");
              return (
                <div className="alias-row" key={organization.id}>
                  <div><strong>{organization.name}</strong><code>{address}</code></div>
                  <button className="button button-secondary" type="button" onClick={() => {
                    void navigator.clipboard.writeText(address);
                    setCopiedAlias(organization.id);
                  }}>{copiedAlias === organization.id ? "Copied" : "Copy address"}</button>
                </div>
              );
            })}
          </div>
          <p className="v2-footnote">Inbound processing stays private to the receiving workspace. Email-domain DNS and webhook signing credentials must be configured before this inbox can receive live messages.</p>
        </div>
      </section>

      <section className="panel command-center">
        <div className="panel-header">
          <h2>Morning Command Center</h2>
          <span>{riskAlerts.length} SHIPMENT{riskAlerts.length === 1 ? "" : "S"} NEED ATTENTION</span>
        </div>
        <div className="v2-panel-body">
          {riskAlerts.length === 0 ? (
            <div className="command-empty"><strong>No active risk flags in the loaded shipment set.</strong><span>That does not guarantee every shipment is on time. Add verified free-time deadlines and customs requirements to turn on risk monitoring.</span></div>
          ) : (
            <div className="risk-list">
              {riskAlerts.map((alert) => (
                <article className={"risk-item risk-" + alert.riskLevel} key={alert.shipmentId}>
                  <div className="risk-item-head">
                    <strong>{alert.trackingNumber}</strong>
                    <span>{alert.riskLevel === "critical_delay" ? "CRITICAL DELAY" : "AT RISK"}</span>
                  </div>
                  <p>{alert.deadline ? (alert.hoursRemaining !== null && alert.hoursRemaining <= 0
                    ? "Free-time deadline passed " + Math.abs(Math.ceil(alert.hoursRemaining / 24)) + " day(s) ago."
                    : "Free-time deadline in " + Math.max(0, Math.ceil((alert.hoursRemaining ?? 0) / 24)) + " day(s).") : "Free-time deadline not entered."}
                    {alert.customsMissing ? " Required customs declaration not found." : ""}</p>
                  {alert.dailyRate !== null && alert.currency ? (
                    <small>Configured demurrage rate: {alert.currency} {alert.dailyRate.toLocaleString("en-US")} / day. This is an exposure input, not a verified saving.</small>
                  ) : <small>Demurrage rate not configured; no monetary estimate is shown.</small>}
                </article>
              ))}
            </div>
          )}
          <p className="v2-footnote">Risk rules use operator-entered deadlines and document status. Kyrqen does not claim dollars saved or calculate carrier charges without a verified rate schedule and free-time terms.</p>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header"><h2>Shipment control settings</h2><span>DEADLINES · CUSTOMS · CONSIGNEE</span></div>
        <div className="v2-panel-body">
          {shipments.length === 0 ? <p className="v2-muted">Create a shipment record before configuring shipment-specific risk and contact settings.</p> : (
            <form className="v2-form" onSubmit={saveRiskSettings}>
              <label>Shipment
                <select value={shipmentId} onChange={(event) => changeShipment(event.target.value)}>
                  {shipments.map((shipment) => <option key={shipment.id} value={shipment.id}>{shipment.tracking_number || shipment.reference || shipment.id.slice(0, 8)} · {shipment.carrier || "Carrier pending"}</option>)}
                </select>
              </label>
              <div className="v2-form-grid">
                <label>Free-time / demurrage deadline
                  <input type="datetime-local" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
                </label>
                <label>Daily demurrage rate
                  <input type="number" min="0" step="0.01" value={dailyRate} onChange={(event) => setDailyRate(event.target.value)} placeholder="Only enter a verified rate" />
                </label>
                <label>Rate currency
                  <select value={currency} onChange={(event) => setCurrency(event.target.value)}>
                    {["USD", "MYR", "SGD", "EUR", "GBP", "AUD", "CNY", "JPY"].map((value) => <option key={value}>{value}</option>)}
                  </select>
                </label>
                <label>Consignee email
                  <input type="email" value={consigneeEmail} onChange={(event) => setConsigneeEmail(event.target.value)} placeholder="consignee@example.com" />
                </label>
                <label>Consignee WhatsApp (E.164)
                  <input type="tel" value={consigneePhone} onChange={(event) => setConsigneePhone(event.target.value)} placeholder="+60123456789" />
                </label>
              </div>
              <label className="v2-check"><input type="checkbox" checked={customsRequired} onChange={(event) => setCustomsRequired(event.target.checked)} /> A customs declaration is required for this shipment.</label>
              <label className="v2-check"><input type="checkbox" checked={notificationConsent} onChange={(event) => setNotificationConsent(event.target.checked)} /> I confirm the consignee has agreed to receive shipment updates through the selected contact channel.</label>
              <div className="v2-actions">
                <button className="button button-primary" type="submit" disabled={savingRisk}>{savingRisk ? "Saving…" : "Save shipment controls"}</button>
              </div>
              {riskMessage ? <p className="v2-feedback" role="status">{riskMessage}</p> : null}
            </form>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-header"><h2>Notify consignee</h2><span>HUMAN-TRIGGERED MILESTONE UPDATE</span></div>
        <div className="v2-panel-body">
          <div className="v2-form-grid">
            <label>Channel
              <select value={channel} onChange={(event) => setChannel(event.target.value as "email" | "whatsapp")}>
                <option value="email">Email</option><option value="whatsapp">WhatsApp</option>
              </select>
            </label>
            <label>Milestone
              <select value={milestone} onChange={(event) => setMilestone(event.target.value)}>
                <option value="departed_origin">Departed Origin</option>
                <option value="arrived_at_port">Arrived at Port</option>
                <option value="customs_cleared">Customs Cleared</option>
                <option value="out_for_delivery">Out for Delivery</option>
              </select>
            </label>
          </div>
          <p className="v2-muted">The saved consignee contact and recorded consent are checked again by the server before delivery. WhatsApp requires an approved template and sender.</p>
          <button className="button button-primary" type="button" onClick={notifyConsignee} disabled={sending || !selectedShipment}>{sending ? "Sending…" : "Notify consignee ↗"}</button>
          {notifyMessage ? <p className="v2-feedback" role="status">{notifyMessage}</p> : null}
        </div>
      </section>

      <section className="panel">
        <div className="panel-header"><h2>Freight invoice auditor</h2><span>QUOTE ↔ FINAL INVOICE</span></div>
        <div className="v2-panel-body">
          <p className="v2-muted">Compare the original quote or agreed rate sheet with the carrier's final invoice. Kyrqen flags possible duplicate lines, unmatched surcharges, weight changes and total increases. Every finding remains subject to finance review.</p>
          <form className="v2-form" onSubmit={auditInvoice}>
            <label>Original quote / rate sheet (PDF, max 2 MB)
              <input type="file" name="quoteFile" accept="application/pdf,.pdf" required />
            </label>
            <label>Carrier final invoice (PDF, max 2 MB)
              <input type="file" name="invoiceFile" accept="application/pdf,.pdf" required />
            </label>
            <button className="button button-primary" type="submit" disabled={auditBusy}>{auditBusy ? "Comparing source documents…" : "Compare invoice ↗"}</button>
          </form>
          {auditMessage ? <p className="v2-feedback" role="status">{auditMessage}</p> : null}
          {auditResult ? (
            <div className="audit-result">
              <div className="audit-totals">
                <div><span>QUOTED</span><strong>{auditResult.quotedTotal ?? "Not extracted"} {auditResult.currency ?? ""}</strong></div>
                <div><span>INVOICED</span><strong>{auditResult.invoicedTotal ?? "Not extracted"} {auditResult.currency ?? ""}</strong></div>
                <div><span>POSITIVE DIFFERENCE</span><strong>{auditResult.discrepancyTotal ?? "Not calculable"} {auditResult.currency ?? ""}</strong></div>
              </div>
              <h3>Review findings ({auditResult.findings?.length ?? 0})</h3>
              {(auditResult.findings ?? []).map((finding, index) => (
                <article className="audit-finding" key={finding.type + "-" + index}>
                  <strong>{finding.title}</strong><p>{finding.detail}</p>
                </article>
              ))}
              <label>Dispute email draft — review and edit before sending
                <textarea readOnly value={auditResult.disputeEmailDraft ?? ""} rows={12} />
              </label>
              <p className="v2-footnote">Automated findings are not a final conclusion that the carrier overcharged. Confirm the underlying contract, tax, duty, quantity and service evidence before sending a dispute.</p>
            </div>
          ) : null}
        </div>
      </section>
    </section>
  );
}
