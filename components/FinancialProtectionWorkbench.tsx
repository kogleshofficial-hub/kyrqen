"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Row = Record<string, unknown>;

type Props = {
  organizations: Row[];
  shipments: Row[];
  documents: Row[];
  riskRules: Row[];
  tariffEntries: Row[];
  watches: Row[];
  alerts: Row[];
  preflightRuns: Row[];
  decisions: Row[];
};

const POTENTIAL_MATCH_CODES = new Set([
  "SANCTIONS_POTENTIAL_MATCH",
  "RESTRICTED_PORT_POTENTIAL_MATCH",
  "RESTRICTED_COUNTRY_POTENTIAL_MATCH",
  "INTERNAL_TRADE_WATCHLIST_MATCH"
]);

function record(value: unknown): Row {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
}

function text(value: unknown, fallback = " | "): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function dateTime(value: unknown, timeZone = "UTC"): string {
  if (typeof value !== "string") return "Time not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone
  }).format(date) + " " + timeZone;
}

function countdown(value: unknown, now: number): string {
  if (typeof value !== "string") return "Expiry not recorded";
  const difference = new Date(value).getTime() - now;
  if (!Number.isFinite(difference)) return "Expiry not recorded";
  if (difference <= 0) {
    const overdue = Math.abs(difference);
    const days = Math.floor(overdue / 86_400_000);
    const hours = Math.floor((overdue % 86_400_000) / 3_600_000);
    return "Free time expired · " + days + "d " + hours + "h overdue";
  }
  const days = Math.floor(difference / 86_400_000);
  const hours = Math.floor((difference % 86_400_000) / 3_600_000);
  const minutes = Math.floor((difference % 3_600_000) / 60_000);
  return days + "d " + hours + "h " + minutes + "m remaining";
}

function formValue(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
}

type ExposureBand = { currency: string; amount: number; watches: number; chargeDays: number };

function calculateRecordedRateExposure(watches: Row[], now: number): ExposureBand[] {
  const totals = new Map<string, ExposureBand>();
  for (const watch of watches) {
    if (watch.status !== "active" || typeof watch.free_time_expires_at !== "string") continue;
    const expiry = new Date(watch.free_time_expires_at).getTime();
    if (!Number.isFinite(expiry) || now <= expiry) continue;
    const chargeDays = Math.ceil((now - expiry) / 86_400_000);
    const tiers = (Array.isArray(watch.daily_rate_tiers) ? watch.daily_rate_tiers : [])
      .map((item) => record(item))
      .filter((tier) =>
        typeof tier.fromDay === "number"
        && Number.isInteger(tier.fromDay)
        && typeof tier.dailyRate === "number"
        && Number.isFinite(tier.dailyRate)
        && tier.dailyRate >= 0
        && typeof tier.currency === "string"
        && /^[A-Z]{3}$/.test(tier.currency)
      )
      .sort((left, right) => Number(left.fromDay) - Number(right.fromDay));
    const countedCurrencies = new Set<string>();
    for (let day = 0; day < chargeDays; day += 1) {
      let activeTier: Row | null = null;
      for (const tier of tiers) {
        if (Number(tier.fromDay) <= day) activeTier = tier;
        else break;
      }
      if (!activeTier) continue;
      const currency = String(activeTier.currency);
      const dailyRate = Number(activeTier.dailyRate);
      if (dailyRate <= 0) continue;
      const current = totals.get(currency) ?? { currency, amount: 0, watches: 0, chargeDays: 0 };
      current.amount += dailyRate;
      current.chargeDays += 1;
      totals.set(currency, current);
      countedCurrencies.add(currency);
    }
    for (const currency of countedCurrencies) {
      const current = totals.get(currency);
      if (current) current.watches += 1;
    }
  }
  return [...totals.values()].sort((left, right) => left.currency.localeCompare(right.currency));
}

export default function FinancialProtectionWorkbench(props: Props) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const [timeZone, setTimeZone] = useState("UTC");
  const [hsSuggestions, setHsSuggestions] = useState<Row | null>(null);
  const [lcReport, setLcReport] = useState<Row | null>(null);
  const [emailDraft, setEmailDraft] = useState<{ subject: string; body: string; differences: Row[] } | null>(null);

  useEffect(() => {
    const interval = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const shipmentById = useMemo(
    () => new Map(props.shipments.map((shipment) => [String(shipment.id), shipment])),
    [props.shipments]
  );
  const documentOptions = props.documents.filter((document) =>
    ["commercial_invoice", "packing_list", "bill_of_lading", "customs_declaration"].includes(String(document.document_type))
  );
  const recordedRateExposure = calculateRecordedRateExposure(props.watches, clock);
  const decisionsByRun = new Map<string, Row>();
  for (const decision of props.decisions) {
    const runId = String(decision.preflight_run_id);
    if (!decisionsByRun.has(runId)) decisionsByRun.set(runId, decision);
  }

  async function submitJson(event: FormEvent<HTMLFormElement>, url: string, onSuccess: (payload: Row) => void) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const form = event.currentTarget;
      const data = new FormData(form);
      const values: Record<string, unknown> = Object.fromEntries(data.entries());
      for (const optionalField of ["sourceUrl", "sourceUpdatedAt", "jurisdiction", "reviewNote"]) {
        if (values[optionalField] === "") delete values[optionalField];
      }
      if (values.rightsConfirmed === "true") values.rightsConfirmed = true;
      if (typeof values.sourceUpdatedAt === "string" && values.sourceUpdatedAt) {
        values.sourceUpdatedAt = new Date(values.sourceUpdatedAt).toISOString();
      }
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values)
      });
      const payload = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(payload.error, "The request could not be completed."));
      form.reset();
      onSuccess(payload);
      setMessage("Saved. The latest workspace data is being refreshed.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The request could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  async function createFreeTimeWatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const form = event.currentTarget;
      const data = new FormData(form);
      const startAt = new Date(formValue(data, "startAt"));
      const expiresAt = new Date(formValue(data, "freeTimeExpiresAt"));
      if (Number.isNaN(startAt.getTime()) || Number.isNaN(expiresAt.getTime())) throw new Error("Enter valid milestone and expiry times.");
      const dailyRate = formValue(data, "dailyRate");
      const currency = formValue(data, "currency").toUpperCase();
      if (dailyRate && !/^[A-Z]{3}$/.test(currency)) {
        throw new Error("Enter a three-letter currency when adding a daily rate tier.");
      }
      const payload = {
        organizationId: formValue(data, "organizationId"),
        shipmentId: formValue(data, "shipmentId"),
        sourceDocumentId: formValue(data, "sourceDocumentId") || null,
        containerNumber: formValue(data, "containerNumber") || null,
        chargeType: formValue(data, "chargeType"),
        startEventType: formValue(data, "startEventType"),
        startAt: startAt.toISOString(),
        freeTimeExpiresAt: expiresAt.toISOString(),
        freeDays: formValue(data, "freeDays") ? Number(formValue(data, "freeDays")) : null,
        timezone: formValue(data, "timezone"),
        currency: currency || null,
        dailyRateTiers: dailyRate ? [{ fromDay: 0, dailyRate: Number(dailyRate), currency }] : [],
        termsReference: formValue(data, "termsReference") || null,
        note: formValue(data, "note") || null
      };
      const response = await fetch("/api/intelligence/free-time-watches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(result.error, "The free-time watch could not be saved."));
      setMessage("Free-time watch created. Countdown and scheduled in-app alerts are active.");
      form.reset();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The free-time watch could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function importRiskFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const form = event.currentTarget;
      const data = new FormData(form);
      const response = await fetch("/api/intelligence/trade-risk-rules/import", { method: "POST", body: data });
      const result = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(result.error, "Trade-risk references could not be imported."));
      setMessage(String(result.imported) + " trade-risk rule(s) imported from " + text(result.sourceName) + ".");
      form.reset();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Trade-risk references could not be imported.");
    } finally {
      setBusy(false);
    }
  }

  async function importTariffFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const form = event.currentTarget;
      const data = new FormData(form);
      const response = await fetch("/api/intelligence/tariff-catalogue/import", { method: "POST", body: data });
      const result = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(result.error, "Tariff data could not be imported."));
      setMessage(String(result.imported) + " tariff rows imported for " + text(result.jurisdiction) + ". Source and licence metadata were recorded.");
      form.reset();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Tariff data could not be imported.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivateRiskRule(ruleId: string) {
    const reason = window.prompt("Record why this trade-risk source entry is being deactivated (10–1,000 characters).");
    if (!reason || reason.trim().length < 10) {
      setError("A deactivation reason of at least 10 characters is required.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/intelligence/trade-risk-rules/" + ruleId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: false, reviewNote: reason.trim() })
      });
      const payload = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(payload.error, "The trade-risk rule could not be deactivated."));
      setMessage("Trade-risk rule deactivated. Existing preflight results are now stale and must be refreshed.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The trade-risk rule could not be deactivated.");
    } finally {
      setBusy(false);
    }
  }

  async function acknowledgeAlert(alertId: string) {
    setError("");
    try {
      const response = await fetch("/api/intelligence/free-time-alerts/" + alertId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acknowledged: true })
      });
      const payload = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(payload.error, "The alert could not be acknowledged."));
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The alert could not be acknowledged.");
    }
  }

  async function decideTradeRisk(event: FormEvent<HTMLFormElement>, runId: string) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = new FormData(event.currentTarget);
      const payload = {
        preflightRunId: runId,
        decision: formValue(data, "decision"),
        decisionNote: formValue(data, "decisionNote")
      };
      const response = await fetch("/api/intelligence/trade-risk-decisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(result.error, "The review decision could not be recorded."));
      setMessage("Trade-risk decision recorded in the audit history.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The review decision could not be recorded.");
    } finally {
      setBusy(false);
    }
  }

  async function classifyLine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setHsSuggestions(null);
    try {
      const data = new FormData(event.currentTarget);
      const response = await fetch("/api/intelligence/hs-classification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: formValue(data, "documentId"),
          lineItemIndex: Number(formValue(data, "lineItemIndex")),
          jurisdiction: formValue(data, "jurisdiction").toUpperCase()
        })
      });
      const payload = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(payload.error, "Tariff suggestions could not be generated."));
      setHsSuggestions(payload);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Tariff suggestions could not be generated.");
    } finally {
      setBusy(false);
    }
  }

  async function reviewLetterOfCredit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    setLcReport(null);
    try {
      const data = new FormData(event.currentTarget);
      const response = await fetch("/api/intelligence/letter-of-credit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shipmentId: formValue(data, "shipmentId"),
          creditText: formValue(data, "creditText")
        })
      });
      const payload = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(payload.error, "The Letter of Credit review could not be completed."));
      setLcReport(record(payload.report));
      setMessage("Letter of Credit comparison completed. Review every finding against the original credit and source documents.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The Letter of Credit review could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  async function generateAmendmentDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setEmailDraft(null);
    try {
      const data = new FormData(event.currentTarget);
      const response = await fetch("/api/intelligence/discrepancy-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shipmentId: formValue(data, "shipmentId") })
      });
      const payload = record(await response.json().catch(() => ({})));
      if (!response.ok) throw new Error(text(payload.error, "The amendment draft could not be generated."));
      setEmailDraft({
        subject: text(payload.subject, "Document clarification required"),
        body: text(payload.body, ""),
        differences: Array.isArray(payload.differences) ? payload.differences as Row[] : []
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The amendment draft could not be generated.");
    } finally {
      setBusy(false);
    }
  }

  async function copyDraft() {
    if (!emailDraft) return;
    try {
      await navigator.clipboard.writeText("Subject: " + emailDraft.subject + "\n\n" + emailDraft.body);
      setMessage("Amendment draft copied. It has not been sent.");
    } catch {
      setError("Clipboard access was blocked by this browser. Select and copy the draft manually.");
    }
  }

  return (
    <div className="protection-workbench">
      {message ? <div className="protection-message" role="status">{message}</div> : null}
      {error ? <div className="protection-error" role="alert">{error}</div> : null}

      <section className="protection-intro panel">
        <div className="eyebrow">KYRQEN PRO / FINANCIAL PROTECTION</div>
        <h1>Prevent avoidable freight losses.</h1>
        <p>Freight paperwork. Made operational. Draft first. Verify next. Commit last.</p>
        <small>Risk indicators help teams investigate early. They do not replace customs brokers, sanctions counsel, carrier tariffs or destination-country rules.</small>
      </section>

      <section className="protection-section" aria-labelledby="risk-rules-title">
        <div className="protection-heading">
          <div><div className="eyebrow">01 / SOURCE-ATTRIBUTED SCREENING</div><h2 id="risk-rules-title">Trade risk watchlist</h2></div>
          <span>{props.riskRules.length} configured rule(s)</span>
        </div>
        <div className="protection-grid">
          <div className="panel protection-card">
            <h3>Add a reference rule</h3>
            <p>Use a source your organisation is authorized to use. Matches are potential leads, not legal determinations.</p>
            <form onSubmit={(event) => submitJson(event, "/api/intelligence/trade-risk-rules", () => undefined)}>
              <label>Workspace<select name="organizationId" required defaultValue={String(props.organizations[0]?.id ?? "")}>{props.organizations.map((org) => <option key={String(org.id)} value={String(org.id)}>{text(org.name)}</option>)}</select></label>
              <div className="protection-form-row">
                <label>Subject<select name="subjectType"><option value="entity">Company / party</option><option value="vessel">Vessel</option><option value="port">Port</option><option value="country">Country</option></select></label>
                <label>Rule type<select name="ruleKind"><option value="sanctions">Sanctions reference</option><option value="restricted_port">Restricted port</option><option value="restricted_country">Restricted country</option><option value="internal_watchlist">Internal review list</option></select></label>
              </div>
              <label>Exact name, vessel, port or country<input name="matchValue" minLength={2} maxLength={250} required placeholder="Enter the source-list name or value" /></label>
              <label>Jurisdiction / programme<input name="jurisdiction" maxLength={80} placeholder="e.g. UN / UK / OFAC / internal" /></label>
              <label>Source name<input name="sourceName" maxLength={160} required placeholder="Official publisher or internal policy" /></label>
              <label>Source URL<input name="sourceUrl" type="url" placeholder="https://..." /></label>
              <div className="protection-form-row">
                <label>Source version<input name="sourceVersion" maxLength={100} required placeholder="Version / download date" /></label>
                <label>Source updated at<input name="sourceUpdatedAt" type="datetime-local" /></label>
              </div>
              <label>Review note<textarea name="reviewNote" rows={2} maxLength={1000} placeholder="Scope, jurisdiction or internal review context" /></label>
              <label>Licence / permission basis<textarea name="licenseAttestation" required minLength={20} maxLength={2000} rows={3} placeholder="Describe the licence, permission or internal policy that authorizes this data to be stored and used in Kyrqen." /></label>
              <label className="protection-checkbox"><input name="rightsConfirmed" type="checkbox" value="true" required /> I confirm that my organisation is authorized to use this reference data.</label>
              <button className="button button-primary" type="submit" disabled={busy || props.organizations.length === 0}>Save risk rule</button>
            </form>
          </div>
          <div className="panel protection-card">
            <h3>Configured references</h3>
            {props.riskRules.length ? (
              <div className="protection-list">
                {props.riskRules.slice(0, 30).map((rule) => (
                  <article key={String(rule.id)} className="protection-list-item">
                    <div><strong>{text(rule.match_value)}</strong><small>{text(rule.subject_type)} · {text(rule.rule_kind)}</small></div>
                    <div className="protection-source">
                      <span>{text(rule.source_name)}</span>
                      <small>{text(rule.source_version)} · updated {dateTime(rule.source_updated_at)}</small>
                      {rule.active ? <button className="button button-quiet" type="button" disabled={busy} onClick={() => void deactivateRiskRule(String(rule.id))}>Deactivate source rule</button> : <small>Inactive reference</small>}
                    </div>
                  </article>
                ))}
              </div>
            ) : <p className="protection-empty">No tenant-managed reference rules are configured. Preflight will explicitly report that sanctions screening is not configured.</p>}
            <small>Official lists are not embedded automatically. OFAC notes that many potential matches are false positives and should be assessed against other identifiers.</small>
          </div>
        </div>
        <div className="panel protection-card">
          <h3>Bulk import an authorized risk reference</h3>
          <p>Import a provider or official list only when your organisation&apos;s licence permits storage and matching. Kyrqen uses exact normalized text matches and flags them for human investigation.</p>
          <form onSubmit={importRiskFile}>
            <label>Workspace<select name="organizationId" required defaultValue={String(props.organizations[0]?.id ?? "")}>{props.organizations.map((org) => <option key={String(org.id)} value={String(org.id)}>{text(org.name)}</option>)}</select></label>
            <div className="protection-form-row">
              <label>Dataset name<input name="sourceName" required maxLength={160} placeholder="Official publisher or licensed screening provider" /></label>
              <label>Source version<input name="sourceVersion" required maxLength={100} placeholder="Dataset version / publication date" /></label>
            </div>
            <div className="protection-form-row">
              <label>Source URL<input name="sourceUrl" type="url" placeholder="https://..." /></label>
              <label>Default jurisdiction<input name="jurisdiction" maxLength={80} placeholder="UN / OFAC / UK / EU / internal" /></label>
            </div>
            <label>Source last updated<input name="sourceUpdatedAt" type="datetime-local" /></label>
            <label>Licence / permission basis<textarea name="licenseAttestation" required minLength={20} maxLength={2000} rows={3} placeholder="Describe the licence, permission or internal policy that allows this list to be imported and used in Kyrqen." /></label>
            <label className="protection-checkbox"><input name="rightsConfirmed" type="checkbox" value="true" required /> I confirm that my organisation is authorized to use this dataset.</label>
            <label>CSV file<input name="file" type="file" accept=".csv,text/csv" required /></label>
            <small>CSV columns: subject_type, rule_kind, match_value, jurisdiction, effective_from, effective_until. Maximum 2,500 rows; duplicate rows from the same source/version are updated.</small>
            <button className="button button-secondary" type="submit" disabled={busy}>Import risk reference CSV</button>
          </form>
        </div>
      </section>

      <section className="protection-section" aria-labelledby="risk-decisions-title">
        <div className="protection-heading">
          <div><div className="eyebrow">02 / HUMAN DISPOSITION</div><h2 id="risk-decisions-title">Unresolved potential matches</h2></div>
          <span>Database approval gate</span>
        </div>
        {props.preflightRuns.filter((run) => {
          const findings = Array.isArray(run.findings) ? run.findings.map(record) : [];
          return findings.some((finding) => POTENTIAL_MATCH_CODES.has(String(finding.code)));
        }).length ? (
          <div className="protection-list">
            {props.preflightRuns.filter((run) => {
              const findings = Array.isArray(run.findings) ? run.findings.map(record) : [];
              return findings.some((finding) => POTENTIAL_MATCH_CODES.has(String(finding.code)));
            }).map((run) => {
              const decision = decisionsByRun.get(String(run.id));
              const findings = Array.isArray(run.findings) ? run.findings.map(record).filter((finding) => POTENTIAL_MATCH_CODES.has(String(finding.code))) : [];
              const isCleared = decision && decision.decision === "false_positive_cleared";
              const document = props.documents.find((item) => String(item.id) === String(run.document_id));
              return (
                <article className="panel protection-risk-item" key={String(run.id)}>
                  <div className="protection-heading">
                    <div><strong>{text(document?.file_name, "Source document")}</strong><small>Preflight {dateTime(run.created_at)} · {text(run.status)}</small></div>
                    <span className={isCleared ? "protection-pill is-cleared" : "protection-pill is-hold"}>{isCleared ? "False positive documented" : "Approval held"}</span>
                  </div>
                  {findings.map((finding, index) => (
                    <div className="protection-finding" key={String(finding.code) + index}>
                      <strong>{text(finding.code).replaceAll("_", " ")}</strong>
                      <p>{text(finding.message)}</p>
                      <small>{text(record(finding.source).sourceName, "Source not recorded")} · {text(record(finding.source).sourceVersion)}</small>
                    </div>
                  ))}
                  {decision ? (
                    <p className="protection-decision">Latest decision: {text(decision.decision).replaceAll("_", " ")} · {text(decision.decision_note)}</p>
                  ) : null}
                  <form onSubmit={(event) => decideTradeRisk(event, String(run.id))}>
                    <label>New disposition<select name="decision"><option value="false_positive_cleared">Reviewed; confirmed false positive</option><option value="escalated">Escalated to compliance; keep hold</option><option value="confirmed_match">Potential match confirmed; keep hold</option></select></label>
                    <label>Review evidence and reasoning<textarea name="decisionNote" required minLength={20} maxLength={2000} rows={3} placeholder="Record which additional identifiers and source entry you checked, and why this disposition is justified." /></label>
                    <button className="button button-secondary" type="submit" disabled={busy}>{decision ? "Record updated decision" : "Record auditable decision"}</button>
                  </form>
                </article>
              );
            })}
          </div>
        ) : <div className="panel protection-empty">No recorded potential restriction matches. This does not mean the shipment is sanctions-cleared, especially when no licensed reference data is configured.</div>}
      </section>

      <section className="protection-section" aria-labelledby="free-time-title">
        <div className="protection-heading">
          <div><div className="eyebrow">03 / STORAGE-COST CONTROL</div><h2 id="free-time-title">Demurrage & detention watch</h2></div>
          <span>{props.watches.filter((watch) => watch.status === "active").length} active watch(es)</span>
        </div>
        <div className="protection-exposure-panel">
          <div className="protection-exposure-copy">
            <span className="eyebrow">RATE-BASED ESTIMATE / OPERATOR-ENTERED TERMS</span>
            <strong>Overdue demurrage and detention estimate</strong>
            <small>Uses only rate tiers entered for active watches. Charge days are rounded up to full 24-hour periods. Actual carrier and terminal billing rules may differ.</small>
          </div>
          {recordedRateExposure.length ? (
            <div className="protection-exposure-values">
              {recordedRateExposure.map((item) => (
                <div className="protection-exposure-value" key={item.currency}>
                  <strong>{item.amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {item.currency}</strong>
                  <span>{item.watches} watch(es) | {item.chargeDays} charge day(s)</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="protection-exposure-empty">No overdue active watch has a rate tier on file. Kyrqen will not invent a tariff or convert currencies without a source rate.</div>
          )}
          <small className="protection-exposure-disclaimer">Planning estimate only. It is not a carrier invoice, tariff interpretation, or amount already prevented.</small>
        </div>
        <div className="protection-grid">
          <div className="panel protection-card">
            <h3>Create an operator-confirmed free-time watch</h3>
            <p>Enter the expiry from the carrier, terminal or contract. Kyrqen does not infer free time from an ETA or publish generic daily rates.</p>
            <form onSubmit={createFreeTimeWatch}>
              <label>Workspace<select name="organizationId" required defaultValue={String(props.organizations[0]?.id ?? "")}>{props.organizations.map((org) => <option key={String(org.id)} value={String(org.id)}>{text(org.name)}</option>)}</select></label>
              <label>Shipment<select name="shipmentId" required defaultValue=""><option value="" disabled>Select shipment</option>{props.shipments.map((shipment) => <option key={String(shipment.id)} value={String(shipment.id)}>{text(shipment.reference, String(shipment.id).slice(0, 8))} · {text(shipment.destination_port)}</option>)}</select></label>
              <label>Source document<select name="sourceDocumentId" defaultValue=""><option value="">No source document attached</option>{props.documents.map((document) => <option key={String(document.id)} value={String(document.id)}>{text(document.file_name)}</option>)}</select></label>
              <label>Container number<input name="containerNumber" maxLength={32} placeholder="Optional; blank applies to shipment" /></label>
              <div className="protection-form-row">
                <label>Charge type<select name="chargeType"><option value="demurrage">Demurrage</option><option value="detention">Detention</option><option value="combined">Combined</option></select></label>
                <label>Start milestone<select name="startEventType"><option value="operator_confirmed">Operator confirmed</option><option value="eta">ETA</option><option value="ata">ATA</option><option value="discharge">Discharge</option><option value="availability">Available for collection</option></select></label>
              </div>
              <div className="protection-form-row">
                <label>Milestone date/time<input name="startAt" type="datetime-local" required /></label>
                <label>Free-time expiry date/time<input name="freeTimeExpiresAt" type="datetime-local" required /></label>
              </div>
              <div className="protection-form-row">
                <label>Free days<input name="freeDays" type="number" min="0" max="90" /></label>
                <label>Time zone<input name="timezone" value={timeZone} onChange={(event) => setTimeZone(event.target.value)} required /></label>
              </div>
              <button type="button" className="button button-quiet" onClick={() => setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC")}>Use this device&apos;s time zone</button>
              <div className="protection-form-row">
                <label>Currency<input name="currency" maxLength={3} placeholder="USD" /></label>
                <label>Daily rate (optional)<input name="dailyRate" type="number" min="0" step="0.01" placeholder="Only from tariff evidence" /></label>
              </div>
              <label>Terms reference<input name="termsReference" maxLength={1000} placeholder="Tariff clause, free-time letter or terminal reference" /></label>
              <label>Operator note<textarea name="note" rows={2} maxLength={2000} /></label>
              <button className="button button-primary" type="submit" disabled={busy || !props.shipments.length}>Create free-time watch</button>
            </form>
          </div>
          <div className="panel protection-card">
            <h3>Live free-time countdowns</h3>
            {props.watches.length ? (
              <div className="protection-list">
                {props.watches.map((watch) => {
                  const shipment = shipmentById.get(String(watch.shipment_id));
                  return (
                    <article className="protection-list-item" key={String(watch.id)}>
                      <div>
                        <strong>{text(shipment?.reference, "Shipment")} {watch.container_number ? "· " + String(watch.container_number) : ""}</strong>
                        <small>{text(watch.charge_type)} · {text(watch.status)} · {text(shipment?.destination_port)}</small>
                      </div>
                      <div className="protection-countdown">
                        <strong>{countdown(watch.free_time_expires_at, clock)}</strong>
                        <small>Expiry: {dateTime(watch.free_time_expires_at, String(watch.timezone || "UTC"))}</small>
                        <small>{text(watch.terms_reference, "No tariff reference recorded")}</small>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : <p className="protection-empty">No free-time watches yet. Add the actual expiry from a carrier, terminal or contract notice.</p>}
          </div>
        </div>
        <div className="panel protection-card">
          <div className="protection-heading"><h3>In-app alert history</h3><span>48h · 24h · charge started</span></div>
          {props.alerts.length ? (
            <div className="protection-list">
              {props.alerts.map((alert) => {
                const watch = props.watches.find((item) => String(item.id) === String(alert.watch_id));
                const shipment = shipmentById.get(String(alert.shipment_id));
                return (
                  <article className="protection-list-item" key={String(alert.id)}>
                    <div><strong>{text(alert.stage).replaceAll("_", " ")} · {text(shipment?.reference, "Shipment")}</strong><small>{text(watch?.container_number, "Shipment-level")} · Due {dateTime(alert.due_at)}</small></div>
                    <div className="protection-alert-action">
                      <span>{alert.acknowledged_at ? "Acknowledged" : "Unacknowledged"}</span>
                      {!alert.acknowledged_at ? <button className="button button-secondary" type="button" onClick={() => void acknowledgeAlert(String(alert.id))}>Acknowledge</button> : null}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : <p className="protection-empty">No alerts have been generated. Supabase Cron checks active watches every 15 minutes.</p>}
        </div>
      </section>

      <section className="protection-section" aria-labelledby="tariff-assistant-title">
        <div className="protection-heading">
          <div><div className="eyebrow">04 / TARIFF-BOUND SUGGESTIONS</div><h2 id="tariff-assistant-title">HS classification assistant</h2></div>
          <span>{props.tariffEntries.length} catalogue sample row(s) visible</span>
        </div>
        <div className="protection-grid">
          <div className="panel protection-card">
            <h3>Import an authorized national tariff catalogue</h3>
            <p>Upload only data your organisation is legally entitled to use. Code depth, duty rates and effective dates vary by jurisdiction and product.</p>
            <form onSubmit={importTariffFile}>
              <label>Workspace<select name="organizationId" required defaultValue={String(props.organizations[0]?.id ?? "")}>{props.organizations.map((org) => <option key={String(org.id)} value={String(org.id)}>{text(org.name)}</option>)}</select></label>
              <label>Destination jurisdiction (ISO alpha-2)<input name="jurisdiction" required maxLength={2} minLength={2} placeholder="MY" /></label>
              <label>Dataset name<input name="sourceName" required maxLength={160} placeholder="Official tariff or licensed provider" /></label>
              <label>Source URL<input name="sourceUrl" type="url" required placeholder="https://..." /></label>
              <label>Dataset version / effective edition<input name="sourceVersion" required maxLength={100} placeholder="Edition and effective date" /></label>
              <label>Licence / permission basis<textarea name="licenseAttestation" required minLength={20} maxLength={2000} rows={3} placeholder="Describe the licence or permission that allows your organisation to store and use this catalogue in Kyrqen." /></label>
              <label className="protection-checkbox"><input name="rightsConfirmed" type="checkbox" value="true" required /> I confirm that my organisation is authorized to upload and use this dataset.</label>
              <label>CSV file<input name="file" type="file" accept=".csv,text/csv" required /></label>
              <small>CSV columns: tariff_code, description, duty_rate, duty_type, currency, effective_from, effective_until. Maximum 1,000 rows per upload.</small>
              <button className="button button-primary" type="submit" disabled={busy}>Import tariff rows</button>
            </form>
          </div>
          <div className="panel protection-card">
            <h3>Suggest codes for an invoice line</h3>
            <p>Suggestions are ranked against the workspace catalogue. They do not alter the invoice or approved shipment.</p>
            <form onSubmit={classifyLine}>
              <label>Commercial invoice<select name="documentId" required defaultValue=""><option value="" disabled>Select source invoice</option>{documentOptions.filter((document) => document.document_type === "commercial_invoice").map((document) => <option key={String(document.id)} value={String(document.id)}>{text(document.file_name)}</option>)}</select></label>
              <label>Line item index (zero-based)<input name="lineItemIndex" type="number" min="0" max="249" defaultValue="0" required /></label>
              <label>Destination jurisdiction<input name="jurisdiction" maxLength={2} minLength={2} required placeholder="MY" /></label>
              <button className="button button-secondary" type="submit" disabled={busy}>Find catalogue matches</button>
            </form>
            {hsSuggestions ? (
              <div className="protection-suggestions">
                <strong>{text(hsSuggestions.status).replaceAll("_", " ")}</strong>
                <p>{text(hsSuggestions.message, text(hsSuggestions.note))}</p>
                {Array.isArray(hsSuggestions.suggestions) ? hsSuggestions.suggestions.map((item, index) => {
                  const candidate = record(item);
                  return (
                    <article className="protection-list-item" key={String(candidate.tariff_code) + index}>
                      <div><strong>{text(candidate.tariff_code)} · {text(candidate.description)}</strong><small>{text(candidate.source_name)} · {text(candidate.source_version)}</small></div>
                      <div><strong>{String(candidate.relevance_score ?? 0)}/100</strong><small>{text(candidate.relevance_label)}</small><small>{candidate.duty_rate === null ? "No rate supplied" : String(candidate.duty_rate) + " " + text(candidate.duty_type)} {candidate.currency ? String(candidate.currency) : ""}</small></div>
                    </article>
                  );
                }) : null}
                <small>These relevance scores are not probabilities. Validate the legal classification and tariff version with the destination tariff and a qualified customs professional.</small>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section className="protection-section" aria-labelledby="letter-of-credit-title">
        <div className="protection-heading">
          <div><div className="eyebrow">05 / DOCUMENTARY CREDIT REVIEW</div><h2 id="letter-of-credit-title">Letter of Credit checker</h2></div>
          <span>MT700 · UCP 600 decision support</span>
        </div>
        <div className="panel protection-card">
          <p>Paste the tagged MT700 message and select the shipment. Kyrqen compares selected credit fields with approved invoice and transport-document extractions. It does not send the message to an AI provider or alter approved shipment data.</p>
          <form onSubmit={reviewLetterOfCredit}>
            <label>Shipment<select name="shipmentId" required defaultValue=""><option value="" disabled>Select shipment</option>{props.shipments.map((shipment) => <option key={String(shipment.id)} value={String(shipment.id)}>{text(shipment.reference, String(shipment.id).slice(0, 8))} · {text(shipment.destination_port)}</option>)}</select></label>
            <label>SWIFT MT700 text<textarea name="creditText" rows={12} minLength={20} maxLength={30000} required placeholder={":20:LETTER-OF-CREDIT-REFERENCE\n:31D:270131SINGAPORE\n:32B:USD10000,00\n:44E:PORT KLANG\n:44F:SINGAPORE\n:44C:261230\n:46A:SIGNED COMMERCIAL INVOICE\nFULL SET OF BILL OF LADING"} /></label>
            <small>Use a redacted test message first. Maximum 30,000 characters. The pasted text is processed for this request and is not saved as a new shipment document or review record.</small>
            <button className="button button-primary" type="submit" disabled={busy || !props.shipments.length}>Compare credit with approved packet</button>
          </form>
          {lcReport ? (
            <div className="protection-suggestions" aria-live="polite">
              <div className="protection-heading">
                <strong>{text(lcReport.status).replaceAll("_", " ")}</strong>
                <span>{Number(record(lcReport.summary).conflicts ?? 0)} conflict(s) · {Number(record(lcReport.summary).review ?? 0)} review item(s)</span>
              </div>
              {Array.isArray(lcReport.checks) ? lcReport.checks.map((item, index) => {
                const check = record(item);
                const status = text(check.status, "NOT_ASSESSED");
                return (
                  <article className="protection-list-item" key={String(check.code) + index}>
                    <div>
                      <strong>{text(check.label)}</strong>
                      <small>{text(check.message)}</small>
                      {check.creditValue ? <small>Credit: {String(check.creditValue)}</small> : null}
                      {check.documentValue ? <small>Source: {String(check.documentValue)}{check.sourceDocument ? " · " + String(check.sourceDocument) : ""}</small> : null}
                    </div>
                    <span className={status === "CONFLICT" ? "protection-pill is-hold" : status === "MATCH" ? "protection-pill is-cleared" : "protection-pill"}>{status.replaceAll("_", " ")}</span>
                  </article>
                );
              }) : null}
              <small>{text(lcReport.disclaimer)}</small>
            </div>
          ) : null}
        </div>
      </section>

      <section className="protection-section" aria-labelledby="amendment-title">
        <div className="protection-heading">
          <div><div className="eyebrow">06 / EVIDENCE-BASED CORRECTION</div><h2 id="amendment-title">Discrepancy amendment generator</h2></div>
          <span>Draft only · never auto-sent</span>
        </div>
        <div className="panel protection-card">
          <p>Generate a formal request using differences between source documents linked to the same shipment. Stored page and line coordinates are cited where available.</p>
          <form className="protection-inline-form" onSubmit={generateAmendmentDraft}>
            <label>Shipment<select name="shipmentId" required defaultValue=""><option value="" disabled>Select shipment</option>{props.shipments.map((shipment) => <option key={String(shipment.id)} value={String(shipment.id)}>{text(shipment.reference, String(shipment.id).slice(0, 8))} · {text(shipment.destination_port)}</option>)}</select></label>
            <button className="button button-primary" type="submit" disabled={busy || !props.shipments.length}>Generate amendment request</button>
          </form>
          {emailDraft ? (
            <div className="protection-email-draft">
              <div className="protection-heading"><strong>Draft email · {emailDraft.differences.length} discrepancy field(s)</strong><button className="button button-secondary" type="button" onClick={() => void copyDraft()}>Copy draft</button></div>
              <label>Subject<input readOnly value={emailDraft.subject} /></label>
              <label>Message<textarea readOnly rows={Math.min(24, Math.max(9, emailDraft.body.split("\n").length))} value={emailDraft.body} /></label>
              <small>Check each cited PDF and recipient before sending. No email has been transmitted.</small>
            </div>
          ) : null}
        </div>
      </section>

      <section className="protection-footnote">
        <strong>Trust boundary</strong>
        <p>Kyrqen prepares evidence and warnings. It does not submit customs declarations, certify sanctions matches, determine legal tariff classification, infer carrier free days, or commit draft values to an approved shipment without an authorized operator.</p>
      </section>
    </div>
  );
}
