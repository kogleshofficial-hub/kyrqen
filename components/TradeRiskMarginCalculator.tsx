"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  calculateTradeRiskEstimate,
  MODELED_DISCREPANCY_RATE,
  MODELED_MANUAL_REVIEW_MINUTES
} from "@/lib/intelligence/trade-risk-estimate";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0
});

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export default function TradeRiskMarginCalculator() {
  const [monthlyPackets, setMonthlyPackets] = useState(1500);
  const [averageCost, setAverageCost] = useState(1150);

  const estimate = useMemo(
    () => calculateTradeRiskEstimate(monthlyPackets, averageCost),
    [monthlyPackets, averageCost]
  );

  return (
    <section
      className="landing-section landing-risk-section"
      id="roi-calculator"
      aria-labelledby="landing-risk-title"
    >
      <div className="landing-section-heading landing-reveal">
        <div>
          <div className="landing-kicker">TRADE RISK / MARGIN MODEL</div>
          <h2 id="landing-risk-title">Put a value on the<br /><span>exceptions worth catching.</span></h2>
        </div>
        <p>
          Model a monthly packet workload against an assumed exception rate and your own
          average hold or amendment cost. This is scenario arithmetic, not a savings promise.
        </p>
      </div>

      <div className="trade-risk-card landing-reveal" data-spotlight>
        <div className="trade-risk-topline">
          <div>
            <span className="telemetry">KYRQEN / OPERATIONAL EXPOSURE MODEL</span>
            <strong>Calculate your potential exposure.</strong>
          </div>
          <span className="trade-risk-model-tag">EDITABLE ASSUMPTIONS</span>
        </div>

        <div className="trade-risk-main">
          <div className="trade-risk-controls">
            <div className="trade-risk-control">
              <label htmlFor="trade-risk-volume">
                <span>MONTHLY SHIPMENT PACKETS PROCESSED</span>
                <strong className="telemetry">{integer.format(monthlyPackets)} <small>PACKETS / MO</small></strong>
              </label>
              <input
                id="trade-risk-volume"
                type="range"
                min="100"
                max="25000"
                step="100"
                value={monthlyPackets}
                onChange={(event) => setMonthlyPackets(Number(event.target.value))}
                aria-valuetext={integer.format(monthlyPackets) + " packets per month"}
              />
              <div className="trade-risk-range-labels telemetry"><span>100</span><span>25,000</span></div>
            </div>

            <div className="trade-risk-control">
              <label htmlFor="trade-risk-cost">
                <span>AVERAGE COST PER CUSTOMS HOLD / AMENDMENT</span>
                <strong className="telemetry">{usd.format(averageCost)} <small>USD / EVENT</small></strong>
              </label>
              <input
                id="trade-risk-cost"
                type="range"
                min="450"
                max="3500"
                step="50"
                value={averageCost}
                onChange={(event) => setAverageCost(Number(event.target.value))}
                aria-valuetext={usd.format(averageCost) + " per event"}
              />
              <div className="trade-risk-range-labels telemetry"><span>$450</span><span>$3,500</span></div>
            </div>

            <div className="trade-risk-assumptions">
              <span className="telemetry">MODEL PARAMETERS</span>
              <div><strong className="telemetry">{(MODELED_DISCREPANCY_RATE * 100).toFixed(1)}%</strong><small>Assumed exception rate</small></div>
              <div><strong className="telemetry">{MODELED_MANUAL_REVIEW_MINUTES} MIN</strong><small>Manual cross-check time per packet</small></div>
            </div>
          </div>

          <div className="trade-risk-output" aria-live="polite" aria-atomic="true">
            <div className="trade-risk-output-heading">
              <span className="telemetry">MODELLED MONTHLY OUTPUT</span>
              <span className="trade-risk-live-dot"><i /> LIVE CALCULATION</span>
            </div>

            <div className="trade-risk-primary-output">
              <span>Estimated discrepancies at the assumed rate</span>
              <strong className="telemetry">{integer.format(estimate.estimatedDiscrepancies)} <small>PACKETS / MO</small></strong>
            </div>

            <div className="trade-risk-exposure">
              <span>Potential hold / amendment exposure represented</span>
              <strong className="telemetry">{usd.format(estimate.monthlyExposureUsd)} <small>/ MO</small></strong>
              <div className="trade-risk-annual">
                <span>Annualised at the same assumed volume</span>
                <strong className="telemetry">{usd.format(estimate.annualExposureUsd)} <small>/ YR</small></strong>
              </div>
            </div>

            <div className="trade-risk-hours">
              <span>Manual cross-check time represented at {MODELED_MANUAL_REVIEW_MINUTES} min / packet</span>
              <strong className="telemetry">{integer.format(estimate.manualReviewHours)} <small>HOURS / MO</small></strong>
            </div>
          </div>
        </div>

        <div className="trade-risk-disclosure">
          <span className="telemetry">PLANNING MODEL — NOT A PERFORMANCE CLAIM</span>
          <p>
            The { (MODELED_DISCREPANCY_RATE * 100).toFixed(1) }% exception rate and {MODELED_MANUAL_REVIEW_MINUTES}-minute
            cross-check are explicit scenario assumptions, not a verified industry-wide benchmark or measured Kyrqen result.
            The cost input is the operator&apos;s estimate. The model does not imply that every exception would cause a hold,
            that Kyrqen prevents every cost, or that all modelled exposure becomes savings. Actual outcomes vary by trade lane,
            carrier, customer terms, document quality and operating process.
          </p>
        </div>

        <div className="trade-risk-footer">
          <span>Change either slider to model another operating profile.</span>
          <Link className="button button-primary" href="/signup">
            Reduce review risk — Start free workspace <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
