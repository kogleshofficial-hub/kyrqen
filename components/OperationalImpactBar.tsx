"use client";

import { useMemo, useState } from "react";

const CURRENCIES = ["USD", "MYR", "EUR", "SGD", "GBP"] as const;
type Currency = (typeof CURRENCIES)[number];

export default function OperationalImpactBar() {
  const [currency, setCurrency] = useState<Currency>("USD");
  const [dailyRate, setDailyRate] = useState("");
  const [days, setDays] = useState("1");

  const modelledExposure = useMemo(() => {
    const rate = Number(dailyRate);
    const dayCount = Number(days);
    if (!dailyRate.trim() || !days.trim() || !Number.isFinite(rate) || rate < 0 || !Number.isFinite(dayCount) || dayCount < 0 || dayCount > 365) return null;
    return rate * dayCount;
  }, [dailyRate, days]);

  const formattedExposure = modelledExposure === null
    ? dailyRate.trim() && days.trim() ? "CHECK INPUT" : "ADD YOUR RATE"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency,
        currencyDisplay: "code",
        maximumFractionDigits: 2
      }).format(modelledExposure);

  return (
    <section className="operational-impact" aria-label="Operational impact and cost exposure model" data-spotlight>
      <div className="impact-signals">
        <article className="impact-signal">
          <span className="impact-index telemetry">01 / IDENTIFIER</span>
          <strong>ISO 6346 mismatch</strong>
          <p>Verify the container number before manifest or carrier data is submitted. Correction and processing costs depend on the customs regime and service provider.</p>
        </article>
        <article className="impact-signal">
          <span className="impact-index telemetry">02 / WEIGHT</span>
          <strong>Gross-weight variance</strong>
          <p>Reconcile source weights and applicable VGM data before handoff. Terminal and carrier responses depend on the route and contract.</p>
        </article>
        <article className="impact-signal">
          <span className="impact-index telemetry">03 / AUTHORITY</span>
          <strong>Human approval gate</strong>
          <p>0 production writes in this sandbox. Page and line references appear only where a value has been matched to a source.</p>
        </article>
      </div>
      <div className="impact-estimator">
        <div className="impact-estimator-copy">
          <span className="impact-index telemetry">MODEL YOUR OWN EXPOSURE</span>
          <strong>Use your contracted demurrage / detention rate.</strong>
          <small>Illustrative arithmetic only — not a quote, tariff lookup or savings forecast.</small>
        </div>
        <div className="impact-estimator-controls">
          <label>
            <span>DAILY RATE</span>
            <input aria-label="Contracted daily demurrage or detention rate" type="number" min="0" step="0.01" inputMode="decimal" value={dailyRate} onChange={(event) => setDailyRate(event.target.value)} placeholder="Enter rate" />
          </label>
          <label>
            <span>CURRENCY</span>
            <select value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>
              {CURRENCIES.map((code) => <option value={code} key={code}>{code}</option>)}
            </select>
          </label>
          <label>
            <span>DAYS BEYOND FREE TIME</span>
            <input aria-label="Days beyond free time" type="number" min="0" max="365" step="1" inputMode="numeric" value={days} onChange={(event) => setDays(event.target.value)} />
          </label>
        </div>
        <div className="impact-estimator-total" aria-live="polite">
          <span>MODELLED PER-CONTAINER EXPOSURE</span>
          <strong className="telemetry">{formattedExposure}</strong>
          <small>Daily rate × days entered above</small>
        </div>
      </div>
      <p className="impact-disclaimer">
        Demurrage, detention, free time and amendment charges vary by carrier, port, route, equipment, customs
        regime and customer agreement. Confirm current local tariffs and terms before using any cost estimate.
      </p>
    </section>
  );
}
