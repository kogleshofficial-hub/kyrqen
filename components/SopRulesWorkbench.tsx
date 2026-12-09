"use client";

import { useState, type FormEvent } from "react";

type Organization = { id: string; name: string };
type Rule = {
  id: string;
  organization_id: string;
  name: string;
  client_field: "shipper" | "consignee";
  client_value: string;
  rule_type: string;
  target_document_type: string | null;
  target_field: string | null;
  expected_text: string | null;
  max_variance_pct: number | null;
  severity: "blocking" | "warning";
  active: boolean;
};

const DOCUMENT_TYPES = [
  ["bill_of_lading", "Bill of Lading"],
  ["commercial_invoice", "Commercial Invoice"],
  ["packing_list", "Packing List"],
  ["consignment_note", "Consignment Note"],
  ["air_waybill", "Air Waybill"],
  ["certificate_of_origin", "Certificate of Origin"],
  ["customs_declaration", "Customs Declaration"],
  ["delivery_order", "Delivery Order"],
  ["other", "Other"]
];

const FIELD_OPTIONS = [
  ["document_specific_fields.marks_and_numbers", "Marks & Numbers"],
  ["document_specific_fields.purchase_order_number", "Purchase order number"],
  ["document_specific_fields.invoice_number", "Invoice number"],
  ["document_specific_fields.country_of_origin", "Country of origin"],
  ["shipper", "Shipper"],
  ["consignee", "Consignee"],
  ["notify_party", "Notify party"],
  ["container_numbers", "Container numbers"],
  ["gross_weight", "Gross weight"],
  ["net_weight", "Net weight"],
  ["package_count", "Package count"],
  ["cargo_description", "Cargo description"],
  ["hs_codes", "HS codes"]
];

function ruleSummary(rule: Rule): string {
  if (rule.rule_type === "weight_variance_max_percent") {
    return "Gross-weight variance must not exceed " + rule.max_variance_pct + "%.";
  }
  const document = DOCUMENT_TYPES.find(([value]) => value === rule.target_document_type)?.[1] ?? rule.target_document_type;
  const field = FIELD_OPTIONS.find(([value]) => value === rule.target_field)?.[1] ?? rule.target_field;
  if (rule.rule_type === "document_type_required") return "Require " + document + " in the shipment packet.";
  if (rule.rule_type === "document_field_contains") return "Require “" + rule.expected_text + "” in " + field + " on the " + document + ".";
  return "Require " + field + " on the " + document + ".";
}

export default function SopRulesWorkbench({
  organizations,
  initialRules,
  canManage
}: {
  organizations: Organization[];
  initialRules: Rule[];
  canManage: boolean;
}) {
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const [rules, setRules] = useState(initialRules);
  const [name, setName] = useState("");
  const [clientField, setClientField] = useState<"shipper" | "consignee">("shipper");
  const [clientValue, setClientValue] = useState("");
  const [ruleType, setRuleType] = useState("required_document_field");
  const [documentType, setDocumentType] = useState("bill_of_lading");
  const [targetField, setTargetField] = useState("document_specific_fields.marks_and_numbers");
  const [expectedText, setExpectedText] = useState("");
  const [maxVariance, setMaxVariance] = useState("0.2");
  const [severity, setSeverity] = useState<"blocking" | "warning">("blocking");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const visibleRules = rules.filter((rule) => rule.organization_id === organizationId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");

    const payload: Record<string, unknown> = {
      organizationId,
      name: name.trim(),
      clientField,
      clientValue: clientValue.trim(),
      ruleType,
      severity
    };
    if (ruleType === "weight_variance_max_percent") {
      payload.maxVariancePct = Number(maxVariance);
    } else {
      payload.targetDocumentType = documentType;
      if (ruleType === "required_document_field" || ruleType === "document_field_contains") {
        payload.targetField = targetField;
      }
      if (ruleType === "document_field_contains") payload.expectedText = expectedText.trim();
    }

    setBusy(true);
    try {
      const response = await fetch("/api/workspace/sop-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({})) as { error?: string; ruleId?: string };
      if (!response.ok) throw new Error(result.error ?? "The SOP rule could not be saved.");
      setMessage("Rule saved. It will be evaluated against matching client packets in the draft review lane.");
      setName("");
      setExpectedText("");
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The SOP rule could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function removeRule(ruleId: string) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const response = await fetch("/api/workspace/sop-rules", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, ruleId })
      });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "The SOP rule could not be removed.");
      setRules((current) => current.filter((rule) => rule.id !== ruleId));
      setMessage("Rule removed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The SOP rule could not be removed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sop-rules-workbench">
      <section className="panel sop-rules-intro">
        <div className="panel-header"><h2>Client-specific operating rules</h2><span>{rules.length} SAVED</span></div>
        <p>Write deterministic IF / THEN controls for a named shipper or consignee. Rules run against extracted draft data and can block approval or raise a warning. They do not replace customs law, a carrier&apos;s tariff, or legal review.</p>
        {organizations.length > 1 ? (
          <label className="sop-org-select">Workspace
            <select value={organizationId} onChange={(event) => setOrganizationId(event.target.value)}>
              {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
            </select>
          </label>
        ) : null}
      </section>

      <section className="panel sop-rules-list">
        <div className="panel-header"><h2>Active SOP rules</h2><span>{visibleRules.length} FOR THIS WORKSPACE</span></div>
        {visibleRules.length ? (
          <div className="sop-rule-cards">
            {visibleRules.map((rule) => (
              <article className="sop-rule-card" key={rule.id}>
                <div className="sop-rule-head">
                  <div><strong>{rule.name}</strong><small>IF {rule.client_field} = {rule.client_value}</small></div>
                  <span className={rule.severity === "blocking" ? "sop-rule-blocking" : "sop-rule-warning"}>{rule.severity.toUpperCase()}</span>
                </div>
                <p>{ruleSummary(rule)}</p>
                {canManage ? <button type="button" disabled={busy} onClick={() => void removeRule(rule.id)}>Remove rule</button> : null}
              </article>
            ))}
          </div>
        ) : (
          <div className="sop-rules-empty">No client-specific rules yet. Add one below to start standardizing account-level checks.</div>
        )}
      </section>

      {canManage ? (
        <section className="panel sop-rules-builder">
          <div className="panel-header"><h2>Create a rule</h2><span>NO CODE REQUIRED</span></div>
          <form onSubmit={submit}>
            <label>Rule name
              <input required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="Client X · PO reference on B/L"/>
            </label>
            <div className="sop-form-two">
              <label>Client identity field
                <select value={clientField} onChange={(event) => setClientField(event.target.value as "shipper" | "consignee")}>
                  <option value="shipper">Shipper</option>
                  <option value="consignee">Consignee</option>
                </select>
              </label>
              <label>Exact client name
                <input required minLength={2} maxLength={200} value={clientValue} onChange={(event) => setClientValue(event.target.value)} placeholder="Client&apos;s legal name as shown in documents"/>
              </label>
            </div>
            <label>THEN apply this check
              <select value={ruleType} onChange={(event) => setRuleType(event.target.value)}>
                <option value="required_document_field">Require a field on a document</option>
                <option value="document_field_contains">Require text inside a document field</option>
                <option value="document_type_required">Require a document type</option>
                <option value="weight_variance_max_percent">Set a maximum cross-document gross-weight variance</option>
              </select>
            </label>
            {ruleType !== "weight_variance_max_percent" ? (
              <label>Document type
                <select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
                  {DOCUMENT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            ) : null}
            {ruleType === "required_document_field" || ruleType === "document_field_contains" ? (
              <label>Field to inspect
                <select value={targetField} onChange={(event) => setTargetField(event.target.value)}>
                  {FIELD_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            ) : null}
            {ruleType === "document_field_contains" ? (
              <label>Text that must appear
                <input required minLength={1} maxLength={200} value={expectedText} onChange={(event) => setExpectedText(event.target.value)} placeholder="e.g. PO-"/>
              </label>
            ) : null}
            {ruleType === "weight_variance_max_percent" ? (
              <label>Maximum permitted variance (%)
                <input required type="number" min="0.01" max="25" step="0.01" value={maxVariance} onChange={(event) => setMaxVariance(event.target.value)}/>
              </label>
            ) : null}
            <label>When the rule fails
              <select value={severity} onChange={(event) => setSeverity(event.target.value as "blocking" | "warning")}>
                <option value="blocking">Block approval until resolved</option>
                <option value="warning">Raise a review warning</option>
              </select>
            </label>
            {error ? <p className="sop-form-error" role="alert">{error}</p> : null}
            {message ? <p className="sop-form-success" role="status">{message}</p> : null}
            <button className="button button-primary" type="submit" disabled={busy || !organizationId}>{busy ? "Saving…" : "Save client SOP rule"}</button>
          </form>
        </section>
      ) : (
        <div className="dashboard-alert">Your workspace role is read-only for SOP configuration. An owner, admin or operations manager must change these rules.</div>
      )}
    </div>
  );
}
