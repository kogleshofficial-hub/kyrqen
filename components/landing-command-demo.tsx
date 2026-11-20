"use client";

import { useMemo, useState } from "react";

const sample = {
  origin: "YANTIAN, CN",
  originCode: "CNYTN",
  destination: "PORT KLANG, MY",
  destinationCode: "MYPKG",
  carrier: "MSC",
  billOfLading: "MSCU98472104",
  container: "MSCU5492810",
  grossWeight: "18,830.00 KG",
  incoterms: "CIF",
  checkDigit: "VALID"
};

const findings = [
  { label: "Gross weight", bl: "18,830.00 KG", invoice: "18,830.00 KG", status: "Aligned" },
  { label: "Container", bl: "MSCU5492810", packing: "MSCU5492810", status: "Aligned" },
  { label: "Package count", bl: "840 cartons", packing: "840 cartons", status: "Aligned" }
];

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export function LandingCommandDemo() {
  const [isExtracting, setIsExtracting] = useState(false);
  const [hasExtracted, setHasExtracted] = useState(false);
  const [multiDocAudit, setMultiDocAudit] = useState(false);
  const [volume, setVolume] = useState(1200);
  const [minutes, setMinutes] = useState(6);
  const [hourlyCost, setHourlyCost] = useState(18);
  const [riskRate, setRiskRate] = useState(1.5);
  const [averageExposure, setAverageExposure] = useState(240);

  const roi = useMemo(() => {
    const hoursMonthly = volume * minutes / 60;
    const hoursAnnual = hoursMonthly * 12;
    const laborSavings = hoursAnnual * hourlyCost;
    const riskEvents = volume * 12 * riskRate / 100;
    const illustrativeExposure = riskEvents * averageExposure;
    return { hoursMonthly, hoursAnnual, laborSavings, riskEvents, illustrativeExposure };
  }, [volume, minutes, hourlyCost, riskRate, averageExposure]);

  async function simulate() {
    if (isExtracting) return;
    setIsExtracting(true);
    setHasExtracted(false);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    setHasExtracted(true);
    setIsExtracting(false);
  }

  function reset() {
    setHasExtracted(false);
    setIsExtracting(false);
    setMultiDocAudit(false);
  }

  return (
    <div className="landing-workbench">
      <div className="landing-workbench-head">
        <div>
          <span className="landing-overline">KYRQEN / INTERACTIVE PREVIEW</span>
          <h2>Document-to-shipment workbench</h2>
        </div>
        <span className="landing-demo-badge">SYNTHETIC DEMO DATA</span>
      </div>

      <div className="landing-demo-controls">
        <button className="button button-primary" type="button" onClick={simulate} disabled={isExtracting}>
          {isExtracting ? "Reading source document…" : hasExtracted ? "Run extraction again ↗" : "Simulate Bill of Lading Extraction ↗"}
        </button>
        <label className="landing-toggle">
          <input type="checkbox" checked={multiDocAudit} onChange={(event) => setMultiDocAudit(event.target.checked)} />
          <span>Test Multi-Doc Audit</span>
        </label>
        <button type="button" className="landing-reset" onClick={reset}>Reset preview</button>
      </div>

      <div className={"landing-progress " + (isExtracting ? "is-active" : "")} aria-live="polite">
        <span>{isExtracting ? "Parsing text layer" : hasExtracted ? "Preview extraction complete" : "Awaiting simulation"}</span>
        <div><i style={{ width: isExtracting ? "68%" : hasExtracted ? "100%" : "0%" }} /></div>
        <small>{isExtracting ? "Validating identifiers and source fields…" : "No file is uploaded and no customer data is processed in this demo."}</small>
      </div>

      <div className="landing-shipment-preview">
        <div className="landing-preview-title">
          <div><span className="landing-overline">SHIPMENT RECORD / PREVIEW</span><strong>{hasExtracted ? sample.billOfLading : "Awaiting source document"}</strong></div>
          <span className={hasExtracted ? "landing-state landing-state-good" : "landing-state"}>{hasExtracted ? "READY FOR HUMAN REVIEW" : "NOT PROCESSED"}</span>
        </div>
        <div className="landing-route-preview">
          <div><small>ORIGIN</small><strong>{hasExtracted ? sample.origin : "— — —"}</strong><span>{hasExtracted ? sample.originCode : "UN/LOCODE"}</span></div>
          <div className="landing-route-line"><i /> <span>ROUTE</span> <i /></div>
          <div><small>DESTINATION</small><strong>{hasExtracted ? sample.destination : "— — —"}</strong><span>{hasExtracted ? sample.destinationCode : "UN/LOCODE"}</span></div>
        </div>
        <div className="landing-preview-grid">
          <div><span>Carrier</span><strong>{hasExtracted ? sample.carrier : "Not extracted"}</strong></div>
          <div><span>Bill of Lading</span><strong>{hasExtracted ? sample.billOfLading : "—"}</strong></div>
          <div><span>Container / ISO 6346</span><strong className="mono">{hasExtracted ? sample.container + " · " + sample.checkDigit : "—"}</strong></div>
          <div><span>Gross weight</span><strong className="mono">{hasExtracted ? sample.grossWeight : "—"}</strong></div>
          <div><span>Trade terms</span><strong>{hasExtracted ? sample.incoterms : "—"}</strong></div>
          <div><span>Approval state</span><strong>{hasExtracted ? "Awaiting operator" : "Not started"}</strong></div>
        </div>
        {multiDocAudit ? (
          <div className="landing-audit-panel">
            <div className="landing-audit-title"><strong>Three-document comparison</strong><span>ILLUSTRATIVE / ALIGNED</span></div>
            {findings.map((item) => (
              <div className="landing-audit-row" key={item.label}>
                <strong>{item.label}</strong><span>{item.bl}</span><span>{item.invoice ?? item.packing}</span><b>✓ {item.status}</b>
              </div>
            ))}
            <p>These are generated example values, not the result of reading real Bills of Lading, invoices or packing lists.</p>
          </div>
        ) : null}
      </div>
      <p className="landing-demo-footnote">Illustrative values only. A real extraction is stored as a draft; it is not a verified shipment, carrier confirmation or customs clearance.</p>

      <section className="landing-roi">
        <div className="landing-roi-intro">
          <span className="landing-overline">OPERATING MODEL / ESTIMATOR</span>
          <h3>Model the time your team could reclaim.</h3>
          <p>Change the workload and assumptions. The result is an estimate, not a Kyrqen performance claim or a guarantee of demurrage prevention.</p>
        </div>
        <div className="landing-roi-controls">
          <label>Monthly shipments <strong>{volume.toLocaleString("en-US")}</strong>
            <input type="range" min="100" max="10000" step="100" value={volume} onChange={(event) => setVolume(Number(event.target.value))} />
          </label>
          <label>Minutes saved per document <strong>{minutes} min</strong>
            <input type="range" min="1" max="30" step="1" value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} />
          </label>
          <label>Loaded operator cost <strong>{money(hourlyCost)} / hour</strong>
            <input type="range" min="8" max="60" step="1" value={hourlyCost} onChange={(event) => setHourlyCost(Number(event.target.value))} />
          </label>
          <label>Potential demurrage-risk events <strong>{riskRate.toFixed(1)}%</strong>
            <input type="range" min="0" max="5" step="0.1" value={riskRate} onChange={(event) => setRiskRate(Number(event.target.value))} />
          </label>
          <label>Assumed exposure per event <strong>{money(averageExposure)}</strong>
            <input type="range" min="0" max="2000" step="20" value={averageExposure} onChange={(event) => setAverageExposure(Number(event.target.value))} />
          </label>
        </div>
        <div className="landing-roi-results">
          <div><span>Operator hours / year</span><strong>{Math.round(roi.hoursAnnual).toLocaleString("en-US")}</strong></div>
          <div><span>Labor value / year</span><strong>{money(roi.laborSavings)}</strong></div>
          <div><span>Illustrative risk exposure / year</span><strong>{money(roi.illustrativeExposure)}</strong></div>
          <div className="landing-roi-total"><span>Assumed risk events / year</span><strong>{Math.round(roi.riskEvents).toLocaleString("en-US")}</strong></div>
        </div>
        <p className="landing-roi-disclaimer">Model assumptions: minutes saved, operator cost, risk-event rate and exposure per event are entered assumptions—not measured Kyrqen results. Exposure is not automatically money saved or demurrage avoided. Actual charges depend on free time, carrier and terminal tariffs, port conditions, contracts and operational events.</p>
      </section>
    </div>
  );
}
