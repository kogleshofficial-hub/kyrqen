"use client";

import { useMemo, useRef, useState } from "react";
import { getISO6346CheckDigitBreakdown, validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";

type ScenarioId = "ocean" | "air" | "clean";
type DocumentSample = { type: string; name: string; status: string; tone: "review" | "matched" | "variance" };
type ExceptionSample = { title: string; detail: string; tone: "warning" | "danger" };
type Scenario = {
  label: string; reference: string; route: string; excerpt: string; source: string;
  fields: Array<{ label: string; value: string }>;
  documents: DocumentSample[];
  exceptions: ExceptionSample[];
  notice: string | null;
};

const scenarios: Record<ScenarioId, Scenario> = {
  ocean: {
    label: "Ocean FCL", reference: "DEMO-OCEAN-0148", route: "MYPKG Port Klang → SGSIN Singapore",
    excerpt: "Gross Weight: 18,450.00 KG · Container: MSKU9048215 · Freight: Prepaid",
    source: "master-bill-of-lading.pdf · Page 1, Line 18",
    fields: [
      { label: "Container ID", value: "MSKU9048215" }, { label: "Gross weight", value: "18,450.00 KG" },
      { label: "Freight terms", value: "Prepaid" }, { label: "Invoice value", value: "USD 42,800.00" }
    ],
    documents: [
      { type: "B/L", name: "master-bill-of-lading.pdf", status: "Review", tone: "review" },
      { type: "CI", name: "commercial-invoice.pdf", status: "Matched", tone: "matched" },
      { type: "PL", name: "packing-list.pdf", status: "Variance", tone: "variance" }
    ],
    exceptions: [
      { title: "ISO 6346 check digit", detail: "Supplied 5, expected 1. Confirm the number against the equipment plate before amendment.", tone: "danger" },
      { title: "Gross weight variance", detail: "+120.00 KG / 0.65% versus the Packing List value of 18,570.00 KG.", tone: "warning" }
    ],
    notice: "Subject: Source correction required | DEMO-OCEAN-0148\n\nPlease verify the container identifier and gross weight against the original shipping records.\n\nBill of Lading container: MSKU9048215. The ISO 6346 calculation returns check digit 1; the supplied digit is 5. Do not amend the identifier without checking the equipment plate.\nBill of Lading gross weight: 18,450.00 KG. Packing List gross weight: 18,570.00 KG. Confirm the correct value and issue revised source documents where required.\n\nThis is a sample notice using fictional shipment data."
  },
  air: {
    label: "Air Freight", reference: "DEMO-AIR-0216", route: "KUL Kuala Lumpur → FRA Frankfurt",
    excerpt: "240 PCS × USD 178.00 = USD 42,720.00 · Invoice Total: USD 42,800.00",
    source: "commercial-invoice.pdf · Page 1, Line 16",
    fields: [
      { label: "Master AWB", value: "123-45678901" }, { label: "Line extension", value: "USD 42,720.00" },
      { label: "Invoice total", value: "USD 42,800.00" }, { label: "Trade terms", value: "CPT Frankfurt / FCA Kuala Lumpur" }
    ],
    documents: [
      { type: "AWB", name: "air-waybill.pdf", status: "Review", tone: "review" },
      { type: "CI", name: "commercial-invoice.pdf", status: "Variance", tone: "variance" },
      { type: "PL", name: "packing-list.pdf", status: "Matched", tone: "matched" }
    ],
    exceptions: [
      { title: "Invoice arithmetic", detail: "The stated total is USD 80.00 above the displayed line extension.", tone: "danger" },
      { title: "Trade-term difference", detail: "The invoice and Air Waybill display different terms and named places. Check the contract.", tone: "warning" }
    ],
    notice: "Subject: Invoice and trade-term clarification | DEMO-AIR-0216\n\nPlease verify the Commercial Invoice and Air Waybill for this fictional sample shipment.\n\nInvoice line calculation: 240 units × USD 178.00 = USD 42,720.00. Stated invoice total: USD 42,800.00. Confirm the correct line values, charges and invoice total.\nCommercial Invoice term: CPT Frankfurt. Air Waybill term: FCA Kuala Lumpur. Confirm the contractual Incoterm, edition and named place before amending source records.\n\nThis is a sample notice using fictional shipment data."
  },
  clean: {
    label: "Verified clean sample", reference: "DEMO-CLEAN-0304", route: "MYPKG Port Klang → NLRTM Rotterdam",
    excerpt: "Container: CSQU3054383 · Gross Weight: 1,200 KG · Freight: Prepaid",
    source: "clean-bill-of-lading.pdf · Page 1, Line 18",
    fields: [
      { label: "Container ID", value: "CSQU3054383" }, { label: "Gross weight", value: "1,200 KG" },
      { label: "Invoice total", value: "USD 12,500.00" }, { label: "Trade terms", value: "FOB Port Klang" }
    ],
    documents: [
      { type: "B/L", name: "clean-bill-of-lading.pdf", status: "Matched", tone: "matched" },
      { type: "CI", name: "clean-commercial-invoice.pdf", status: "Matched", tone: "matched" },
      { type: "PL", name: "clean-packing-list.pdf", status: "Matched", tone: "matched" }
    ],
    exceptions: [], notice: null
  }
};

export function PacketWindow() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>("ocean");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scenario = scenarios[scenarioId];

  async function copyNotice() {
    if (!scenario.notice) return;
    try {
      await navigator.clipboard.writeText(scenario.notice);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="packet-stage">
      <div className="packet-window">
        <div className="packet-window-top">
          <div className="scenario-tabs" role="tablist" aria-label="Demo scenarios">
            {(Object.keys(scenarios) as ScenarioId[]).map((id) => (
              <button className={scenarioId === id ? "scenario-tab is-active" : "scenario-tab"} key={id} type="button" role="tab" aria-selected={scenarioId === id} onClick={() => { setScenarioId(id); setCopied(false); }}>
                {scenarios[id].label}
              </button>
            ))}
          </div>
          <span className="packet-reference">{scenario.reference}</span>
        </div>
        <div className="packet-route"><span>Route</span><strong>{scenario.route}</strong></div>
        <div className="packet-columns">
          <section className="packet-pane packet-documents" aria-label="Source documents">
            <div className="pane-heading"><h3>Source documents</h3><span>03 files</span></div>
            <ul>{scenario.documents.map((doc) => (
              <li className="document-row" key={doc.name}>
                <span className="document-type">{doc.type}</span><span className="document-name">{doc.name}</span>
                <span className={"status-pill status-" + doc.tone}>{doc.status}</span>
              </li>
            ))}</ul>
          </section>
          <section className="packet-pane packet-evidence" aria-label="Extracted line evidence">
            <div className="pane-heading"><h3>Extracted line evidence</h3><span>Source linked</span></div>
            <div className="source-excerpt"><p>{scenario.excerpt}</p><span>{scenario.source}</span></div>
            <div className="field-grid">{scenario.fields.map((field) => (
              <div className="field-card" key={field.label}><span>{field.label}</span><strong>{field.value}</strong></div>
            ))}</div>
          </section>
          <section className="packet-pane packet-exceptions" aria-label="Exception summary and action">
            <div className="pane-heading"><h3>Exception summary</h3><span>{scenario.exceptions.length} open</span></div>
            {scenario.exceptions.length ? (
              <div className="exception-list">{scenario.exceptions.map((exception) => (
                <article className={"exception-card exception-" + exception.tone} key={exception.title}>
                  <strong>{exception.title}</strong><p>{exception.detail}</p>
                </article>
              ))}</div>
            ) : <div className="clean-state"><span aria-hidden="true">✓</span><strong>No displayed exceptions</strong><p>Operator sign-off is still required before commit.</p></div>}
            <div className="approval-row"><span className="approval-indicator" /><span>Operator approval required</span></div>
            <button className="button button-dark copy-button" type="button" onClick={copyNotice} disabled={!scenario.notice}>{copied ? "✓ Copied" : "Copy correction notice"}</button>
          </section>
        </div>
      </div>
    </div>
  );
}

export function PublicUtilities() {
  const [activeTab, setActiveTab] = useState<"iso" | "hours">("iso");
  const [containerNumber, setContainerNumber] = useState("MSKU9048215");
  const [packets, setPackets] = useState(100);
  const [minutes, setMinutes] = useState(10);
  const validation = useMemo(() => validateISO6346ContainerNumber(containerNumber), [containerNumber]);
  const breakdown = validation.formatValid ? getISO6346CheckDigitBreakdown(validation.normalized.slice(0, 10)) : null;
  const hoursPerMonth = packets * minutes / 60;
  const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

  return (
    <div className="utility-panel">
      <div className="utility-tabs" role="tablist" aria-label="Operational utilities">
        <button type="button" role="tab" aria-selected={activeTab === "iso"} className={activeTab === "iso" ? "utility-tab is-active" : "utility-tab"} onClick={() => setActiveTab("iso")}>Test a container number</button>
        <button type="button" role="tab" aria-selected={activeTab === "hours"} className={activeTab === "hours" ? "utility-tab is-active" : "utility-tab"} onClick={() => setActiveTab("hours")}>Estimate manual review hours</button>
      </div>
      {activeTab === "iso" ? (
        <div className="utility-content">
          <div className="utility-copy">
            <h3>ISO 6346 check-digit verifier</h3>
            <p>Check the format and check digit of an 11-character container identifier. A passing result does not prove that a container is registered or physically genuine.</p>
            <label className="field-label" htmlFor="container-check">Container number</label>
            <input id="container-check" className="utility-input mono" value={containerNumber} maxLength={24} autoComplete="off" spellCheck={false} onChange={(event) => setContainerNumber(event.target.value.toUpperCase())} />
            <div className="sample-links"><button type="button" onClick={() => setContainerNumber("MSKU9048215")}>Mismatch sample</button><button type="button" onClick={() => setContainerNumber("CSQU3054383")}>Valid sample</button></div>
          </div>
          <div className="utility-result">
            <span className={"status-pill " + (!containerNumber.trim() ? "status-review" : !validation.formatValid ? "status-warning" : validation.valid ? "status-clean" : "status-danger")}>
              {!containerNumber.trim() ? "Awaiting input" : !validation.formatValid ? "Format needs review" : validation.valid ? "Check digit matches" : "Invalid check digit"}
            </span>
            <p>{!containerNumber.trim() ? "Enter a container number to begin." : !validation.formatValid ? validation.error : validation.valid ? "The supplied check digit matches the calculated value." : "Supplied " + validation.suppliedCheckDigit + " · Expected " + validation.calculatedCheckDigit}</p>
            {breakdown ? <details className="calculation-details">
              <summary>Show calculation details</summary>
              <div className="calculation-summary"><span>Weighted sum <strong>{breakdown.weightedSum.toLocaleString("en-US")}</strong></span><span>Remainder <strong>{breakdown.remainder}</strong></span><span>Calculated digit <strong>{breakdown.calculatedCheckDigit}</strong></span></div>
              <div className="calculation-table">{breakdown.terms.map((term) => <span key={term.position}>{term.character} × {term.weight} = {term.product}</span>)}</div>
            </details> : null}
          </div>
        </div>
      ) : (
        <div className="utility-content">
          <div className="utility-copy">
            <h3>Manual review time estimator</h3>
            <p>Estimate time spent on manual checking today. This is a planning model, not a measured Kyrqen performance claim.</p>
            <label className="slider-label" htmlFor="packet-volume">Packets per month <strong>{packets}</strong></label>
            <input id="packet-volume" className="utility-slider" type="range" min="10" max="1000" step="10" value={packets} onChange={(event) => setPackets(Number(event.target.value))} />
            <label className="slider-label" htmlFor="review-minutes">Minutes per manual review <strong>{minutes} min</strong></label>
            <input id="review-minutes" className="utility-slider" type="range" min="2" max="60" step="1" value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} />
          </div>
          <div className="hours-result">
            <span>Estimated manual review time</span><strong>{numberFormat.format(hoursPerMonth)} <small>hours / month</small></strong>
            <div className="hours-result-divider" />
            <span>Annual equivalent</span><strong>{numberFormat.format(hoursPerMonth * 12)} <small>hours / year</small></strong>
            <p>Assumes every packet receives the full stated manual review. Actual time saved depends on workflow, exception rates and operator decisions.</p>
          </div>
        </div>
      )}
    </div>
  );
}
