"use client";

import { useState } from "react";
import { getISO6346CheckDigitBreakdown, validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import TradeRiskMarginCalculator from "@/components/TradeRiskMarginCalculator";
import ExecutiveComparisonMatrix from "@/components/ExecutiveComparisonMatrix";

const SAMPLE_NOTICE = `Subject: Source correction required | DEMO-OCEAN-0148

Please verify the container identifier and gross weight against the original shipping records before the applicable carrier cutoff.

Bill of Lading container: MSKU9048215. The ISO 6346 calculation returns check digit 1. Do not amend the source identifier without checking the equipment plate.
Bill of Lading gross weight: 18,450 KG. Packing List gross weight: 18,570 KG. Confirm the correct value and issue revised source documents where required.

This is a sample message using fictional shipment data.`;

function formatHours(value: number) {
  return new Intl.NumberFormat("en", {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0
  }).format(value);
}

export default function MarketingProofModules() {
  const [containerNumber, setContainerNumber] = useState("MSKU9048215");
  const [packetVolume, setPacketVolume] = useState(100);
  const [minutesPerPacket, setMinutesPerPacket] = useState(10);
  const [approvalSimulated, setApprovalSimulated] = useState(false);
  const [approvalTimestamp, setApprovalTimestamp] = useState<string | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState("");

  const validation = validateISO6346ContainerNumber(containerNumber);
  const calculation = validation.formatValid
    ? getISO6346CheckDigitBreakdown(validation.normalized.slice(0, 10))
    : null;
  const hasContainerInput = containerNumber.trim().length > 0;
  const validationState = !hasContainerInput
    ? "neutral"
    : !validation.formatValid
      ? "warning"
      : validation.valid
        ? "success"
        : "danger";

  const monthlyHours = (packetVolume * minutesPerPacket) / 60;

  async function copySampleNotice() {
    try {
      await navigator.clipboard.writeText(SAMPLE_NOTICE);
      setCopyFeedback("Sample notice copied. Verify every value against the original documents before use.");
    } catch {
      setCopyFeedback("Clipboard access is unavailable. Select the sample text and copy it manually.");
    }
  }

  return (
    <>
      <section className="landing-section landing-proof-section" id="verification" aria-labelledby="landing-proof-title">
        <div className="landing-section-heading landing-reveal">
          <div>
            <div className="landing-kicker">PROOF, NOT PROMISES</div>
            <h2 id="landing-proof-title">Make the evidence<br /><span>impossible to miss.</span></h2>
          </div>
          <p>
            A useful review system does more than return a green badge. It shows what was checked,
            where a value came from and what still needs an operator decision.
          </p>
        </div>

        <div className="landing-proof-grid">
          <article className="landing-module landing-iso-module landing-reveal" id="iso-6346-tester" tabIndex={-1} data-spotlight>
            <div className="landing-module-topline">
              <span>01 / DETERMINISTIC CHECK</span>
              <span className="landing-code-tag">ISO 6346</span>
            </div>
            <h3>Test a container check digit.</h3>
            <p className="landing-module-intro">
              Check the mathematical structure of an 11-character container identifier.
              The result is a data-quality signal, not proof that a container exists.
            </p>
            <label className="landing-field-label" htmlFor="landing-container-input">CONTAINER IDENTIFIER</label>
            <input
              id="landing-container-input"
              className="landing-mono-input"
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={24}
              value={containerNumber}
              onChange={(event) => setContainerNumber(event.target.value.toUpperCase())}
              placeholder="e.g. CSQU3054383"
              aria-describedby="landing-container-help"
            />
            <div className="landing-sample-actions">
              <button type="button" onClick={() => setContainerNumber("MSKU9048215")}>Mismatch sample</button>
              <button type="button" onClick={() => setContainerNumber("CSQU3054383")}>Valid sample</button>
              <button type="button" onClick={() => setContainerNumber("")}>Clear</button>
            </div>
            <div className={"landing-validation-result is-" + validationState} role="status" aria-live="polite">
              <span className="landing-result-indicator" aria-hidden="true" />
              <div>
                <strong>
                  {!hasContainerInput
                    ? "AWAITING INPUT"
                    : !validation.formatValid
                      ? "FORMAT NEEDS REVIEW"
                      : validation.valid
                        ? "CHECK DIGIT MATCHES"
                        : "CHECK DIGIT MISMATCH"}
                </strong>
                <p>
                  {!hasContainerInput
                    ? "Enter an identifier to run the calculation."
                    : !validation.formatValid
                      ? validation.error
                      : "Provided digit: " + validation.suppliedCheckDigit + " · Calculated digit: " + validation.calculatedCheckDigit}
                </p>
              </div>
            </div>
            {hasContainerInput && validation.formatValid ? (
              <details className="landing-iso-math">
                <summary>Inspect ISO 6346 calculation</summary>
                <div className="landing-iso-math-grid">
                  <div><small>OWNER CODE</small><strong className="telemetry">{validation.normalized.slice(0, 3)}</strong></div>
                  <div><small>EQUIPMENT CATEGORY</small><strong className="telemetry">{validation.normalized.slice(3, 4)}</strong></div>
                  <div><small>SERIAL</small><strong className="telemetry">{validation.normalized.slice(4, 10)}</strong></div>
                  <div><small>PROVIDED DIGIT</small><strong className={"telemetry " + (validation.valid ? "is-valid" : "is-invalid")}>{validation.suppliedCheckDigit}</strong></div>
                  <div><small>CALCULATED DIGIT</small><strong className="telemetry is-valid">{validation.calculatedCheckDigit}</strong></div>
                </div>
                {calculation ? (
                  <>
                    <div className="iso-math-terms" aria-label="Weighted character values">
                      {calculation.terms.map((term) => (
                        <span key={term.position} className="telemetry">
                          {term.character} × {term.weight} = {term.product}
                        </span>
                      ))}
                    </div>
                    <div className="iso-math-result telemetry">
                      SUM {calculation.weightedSum} → MOD 11 = {calculation.remainder} → CHECK DIGIT {calculation.calculatedCheckDigit}
                    </div>
                  </>
                ) : null}
                <p>
                  Convert letters using the ISO 6346 values (skipping multiples of 11), multiply
                  positions 1–10 by successive powers of 2, sum the products and take modulo 11.
                  A remainder of 10 maps to check digit 0.
                </p>
                <small className="landing-fine-print">Owner code = first 3 letters; the fourth character is the equipment category. A matching digit is not proof of equipment identity.</small>
              </details>
            ) : null}
            <p className="landing-fine-print" id="landing-container-help">
              Format: 3-letter owner code + U, J or Z equipment category + 6-digit serial + 1 check digit.
              A matching digit does not establish equipment identity, ownership or customs clearance.
            </p>
          </article>

          <article className="landing-module landing-xray-module landing-reveal" data-spotlight>
            <div className="landing-module-topline">
              <span>02 / CROSS-DOCUMENT REVIEW</span>
              <span className="landing-code-tag">DEMO-OCEAN-0148</span>
            </div>
            <h3>See where the discrepancy begins.</h3>
            <p className="landing-module-intro">
              The fictional ocean-freight sample shows two source values side by side.
              The operator still has to establish which original record is correct.
            </p>
            <div className="landing-source-stack">
              <div className="landing-source-sheet">
                <div className="landing-source-header">
                  <span className="landing-file-mark">BL</span>
                  <div className="landing-source-copy"><strong className="landing-source-title">MASTER BILL OF LADING</strong><small className="landing-source-file">master-bill-of-lading.pdf</small></div>
                  <span className="landing-line-ref">P.1 / L.18</span>
                </div>
                <code>GROSS WEIGHT: <b>18,450.00 KG</b></code>
                <code>CONTAINER: <b>MSKU9048215</b></code>
                <small className="landing-source-foot">SOURCE LINE · FICTIONAL SAMPLE</small>
              </div>
              <div className="landing-source-connector" aria-hidden="true"><span>COMPARE</span></div>
              <div className="landing-source-sheet">
                <div className="landing-source-header">
                  <span className="landing-file-mark">PL</span>
                  <div className="landing-source-copy"><strong className="landing-source-title">PACKING LIST</strong><small className="landing-source-file">packing-list.pdf</small></div>
                  <span className="landing-line-ref">P.1 / L.14</span>
                </div>
                <code>GROSS WEIGHT: <b>18,570.00 KG</b></code>
                <code>NET WEIGHT: 17,900.00 KG</code>
                <small className="landing-source-foot">SOURCE LINE · FICTIONAL SAMPLE</small>
              </div>
            </div>
            <div className="landing-diff-summary">
              <span className="landing-signal-amber">REVIEW REQUIRED</span>
              <div className="landing-diff-copy">
                <strong>+120.00 KG difference</strong>
                <small>Values shown above are sample data, not a live shipment.</small>
              </div>
            </div>
          </article>
        </div>
      </section>

      <section className="landing-section landing-control-section" id="governance" aria-labelledby="landing-control-title">
        <div className="landing-section-heading landing-reveal">
          <div>
            <div className="landing-kicker">A CONTROLLED DECISION PATH</div>
            <h2 id="landing-control-title">Draft first. Verify next.<br /><span>Commit last.</span></h2>
          </div>
          <p>
            Automation organizes the paperwork. Deterministic checks surface review signals.
            An authorized operator retains the authority to resolve the evidence and approve a shipment.
          </p>
        </div>

        <div className="landing-control-layout">
          <div className="landing-control-diagram landing-reveal" data-spotlight>
            <div className="landing-control-node">
              <span className="landing-node-number">01</span>
              <div className="landing-control-node-copy"><strong className="landing-control-node-title">AI / deterministic extraction</strong><small className="landing-control-node-detail">Pending draft · B/L · Commercial Invoice · Packing List</small></div>
              <span className="landing-node-state">PENDING DRAFT</span>
            </div>
            <div className="landing-control-link"><span /></div>
            <div className="landing-control-node">
              <span className="landing-node-number">02</span>
              <div className="landing-control-node-copy"><strong className="landing-control-node-title">Compliance &amp; variance checks</strong><small className="landing-control-node-detail">{approvalSimulated ? "Sample signals visually cleared in this demonstration" : "2 sample signals flagged · check digit + gross-weight variance"}</small></div>
              <span className="landing-node-state">{approvalSimulated ? "RESOLVED (DEMO)" : "2 FLAGS"}</span>
            </div>
            <div className="landing-control-link"><span /></div>
            <div className={"landing-control-node landing-approval-node" + (approvalSimulated ? " is-simulated" : "")}>
              <span className="landing-node-number">03</span>
              <div className="landing-control-node-copy"><strong className="landing-control-node-title">Human approval gate</strong><small className="landing-control-node-detail">{approvalSimulated ? "Operator sign-off simulated · Role: Ops Lead / Admin" : "Waiting for an authorized operator · Role: Ops Lead / Admin"}</small></div>
              <span className="landing-node-state">{approvalSimulated ? "SIGNED OFF (DEMO)" : "LOCKED"}</span>
            </div>
            <div className="landing-control-link"><span /></div>
            <div className={"landing-control-node landing-commit-node" + (approvalSimulated ? " is-simulated" : "")}>
              <span className="landing-node-number">04</span>
              <div className="landing-control-node-copy"><strong className="landing-control-node-title">Commit shipment record</strong><small className="landing-control-node-detail">{approvalSimulated ? "Demo path only · no database write performed" : "No production write from this demo"}</small></div>
              <span className="landing-node-state">{approvalSimulated ? "DEMO UNLOCKED" : "NOT COMMITTED"}</span>
            </div>
          </div>
          <div className="landing-control-copy landing-reveal" data-spotlight>
            <div className="landing-kicker">INTERACTIVE WALKTHROUGH</div>
            <h3>Experience the approval boundary.</h3>
            <p>
              Run the sample to see the interface illustrate the approval boundary. This button changes
              demo presentation only; it does not resolve discrepancies or create a shipment.
            </p>
          {approvalSimulated && approvalTimestamp ? (
            <div className="landing-simulation-audit landing-reveal" role="status">
              <span className="telemetry">SIMULATED AUDIT EVENT</span>
              <strong>OPS LEAD / ADMIN</strong>
              <time className="telemetry" dateTime={approvalTimestamp}>{new Date(approvalTimestamp).toLocaleString()}</time>
              <small>Illustrative UI state only. No backend approval event or database write was created.</small>
            </div>
          ) : null}
            <button
              id="approval-simulator"
              className="button button-primary landing-simulate-button"
              type="button"
              onClick={() => {
                if (approvalSimulated) {
                  setApprovalSimulated(false);
                  setApprovalTimestamp(null);
                } else {
                  setApprovalTimestamp(new Date().toISOString());
                  setApprovalSimulated(true);
                }
              }}
              aria-pressed={approvalSimulated}
            >
              {approvalSimulated ? "Reset walkthrough" : "Simulate operator resolution & sign-off"}
              <span aria-hidden="true">{approvalSimulated ? "↺" : "→"}</span>
            </button>
            <p className="landing-simulation-note" role="status" aria-live="polite">
              {approvalSimulated
                ? "SIMULATION ONLY · No source file, approval event or database record was changed."
                : "DEMO STATE · Production actions remain subject to real role checks and database validations."}
            </p>
          </div>
        </div>
        <div className="landing-principles-grid">
          <article className="landing-principle-card landing-reveal" data-spotlight>
            <span className="landing-principle-index telemetry">01 / EVIDENCE</span>
            <strong>Evidence stays close.</strong>
            <p>Keep a field tied to its source reference where available, so an operator can return to the document rather than trust an isolated value.</p>
          </article>
          <article className="landing-principle-card landing-reveal" data-spotlight>
            <span className="landing-principle-index telemetry">02 / VALIDATION</span>
            <strong>Checks are signals.</strong>
            <p>ISO 6346 and cross-document rules highlight review conditions. They do not prove equipment identity or customs status.</p>
          </article>
          <article className="landing-principle-card landing-reveal" data-spotlight>
            <span className="landing-principle-index telemetry">03 / AUTHORITY</span>
            <strong>People control the commit.</strong>
            <p>Extraction prepares a draft. An authorized role verifies the source and makes the operational decision.</p>
          </article>
        </div>
      </section>

      <TradeRiskMarginCalculator />
      <ExecutiveComparisonMatrix />

      <section className="landing-section landing-workload-section" id="workload-calculator" tabIndex={-1} aria-labelledby="landing-workload-title">
        <div className="landing-workload-card landing-reveal" data-spotlight>
          <div className="landing-workload-copy">
            <div className="landing-kicker">MODEL YOUR CURRENT PROCESS</div>
            <h2 id="landing-workload-title">Put a number on<br /><span>manual review time.</span></h2>
            <p>
              Use your own operating assumptions to estimate the review workload represented
              by your monthly packet volume. This is not a Kyrqen savings forecast.
            </p>
          </div>
          <div className="landing-workload-controls">
            <label htmlFor="landing-packet-volume">PACKETS PER MONTH <strong>{packetVolume.toLocaleString("en-US")}</strong></label>
            <input
              id="landing-packet-volume"
              type="range"
              min="50"
              max="5000"
              step="50"
              value={packetVolume}
              onChange={(event) => setPacketVolume(Number(event.target.value))}
            />
            <label htmlFor="landing-review-minutes">MANUAL REVIEW MINUTES PER PACKET <strong>{minutesPerPacket} MIN</strong></label>
            <input
              id="landing-review-minutes"
              type="range"
              min="5"
              max="60"
              step="1"
              value={minutesPerPacket}
              onChange={(event) => setMinutesPerPacket(Number(event.target.value))}
            />
            <div className="landing-workload-output">
              <span>ESTIMATED CURRENT REVIEW TIME</span>
              <div className="landing-workload-primary">
                <strong>{formatHours(monthlyHours)}</strong>
                <span>hours / month</span>
              </div>
              <small className="landing-workload-annual">{formatHours(monthlyHours * 12)} hours / year at the same volume</small>
            </div>
            <p className="landing-fine-print">Calculation: packets × minutes per packet ÷ 60. Edit both assumptions to match your operation. Actual time requirements vary.</p>
          </div>
        </div>
      </section>

      <section className="landing-section landing-notice-section" aria-labelledby="landing-notice-title">
        <div className="landing-notice-card landing-reveal" data-spotlight>
          <div>
            <div className="landing-kicker">FROM FINDING TO FOLLOW-UP</div>
            <h2 id="landing-notice-title">Turn a review signal<br /><span>into a clear next action.</span></h2>
            <p>
              A correction request should describe the discrepancy, point to its source and ask
              the responsible party to confirm the authoritative value. It should never silently
              rewrite the shipping document.
            </p>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => { setNoticeOpen((open) => !open); setCopyFeedback(""); }}
              aria-expanded={noticeOpen}
              aria-controls="landing-notice-preview"
            >
              {noticeOpen ? "Hide sample notice" : "Preview sample correction notice"}
            </button>
          </div>
          <div className="landing-notice-aside">
            <span className="landing-notice-icon" aria-hidden="true">↗</span>
            <strong>Source first. Request second.</strong>
            <small>Fictional packet · editable sample · operator review required</small>
          </div>
          {noticeOpen ? (
            <div className="landing-notice-preview" id="landing-notice-preview">
              <div className="landing-notice-preview-head">
                <div><span>KYRQEN / SAMPLE OUTPUT</span><strong>DEMO-OCEAN-0148</strong></div>
                <button type="button" onClick={() => void copySampleNotice()}>Copy sample text</button>
              </div>
              <pre>{SAMPLE_NOTICE}</pre>
              {copyFeedback ? <p role="status" aria-live="polite">{copyFeedback}</p> : null}
            </div>
          ) : null}
        </div>
      </section>
    </>
  );
}
