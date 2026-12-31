"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { BillingMode } from "@/lib/billing/config";
import { calculatePacketPlanPrice, estimateOperationalValue } from "@/lib/intelligence/roi-estimate";

function currency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(value);
}

function number(value: number, digits = 1): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits
  }).format(value);
}

export default function PricingExperience({ billingMode }: { billingMode: BillingMode }) {
  const [annual, setAnnual] = useState(true);
  const [packetCount, setPacketCount] = useState(200);
  const [minutesPerPacket, setMinutesPerPacket] = useState(20);
  const [hourlyCost, setHourlyCost] = useState(12);
  const [monthlyExposure, setMonthlyExposure] = useState(450);
  const [timeReduction, setTimeReduction] = useState(65);
  const [exposureReduction, setExposureReduction] = useState(50);

  const growthBasePrice = annual ? 49 : 69;
  const proBasePrice = annual ? 149 : 199;
  const growthMonthlyPrice = calculatePacketPlanPrice({
    packetCount,
    includedPackets: 300,
    baseMonthlyPrice: growthBasePrice,
    overagePricePerPacket: 0.25
  });

  const estimate = useMemo(() => estimateOperationalValue({
    packetCount,
    minutesPerPacket,
    hourlyCostPerHour: hourlyCost,
    workloadReductionPercent: timeReduction,
    monthlyExposure,
    exposureReductionPercent: exposureReduction,
    plannedPlanPrice: growthMonthlyPrice
  }), [packetCount, minutesPerPacket, hourlyCost, timeReduction, monthlyExposure, exposureReduction, growthMonthlyPrice]);

  // Round released hours down before valuing labour to keep the example conservative.
  const hoursSaved = Math.floor(estimate.hoursReleased);
  const laborValue = hoursSaved * hourlyCost;
  const holdFeesAvoided = estimate.exposureValue;
  const grossSavings = Math.round(laborValue + holdFeesAvoided);
  const netSavings = Math.round(grossSavings - growthMonthlyPrice);
  const roiMultiple = growthMonthlyPrice > 0 ? Math.max(0, netSavings) / growthMonthlyPrice : 0;
  const perPacket = growthBasePrice / 300;
  const betaMessage = billingMode === "beta"
    ? "100% Free During Global Beta — No Credit Card Required. No payment is collected today."
    : "Global Beta remains 100% free. Paid billing is not active and no payment is collected today.";

  const plans = [
    {
      name: "Starter Shipper",
      subtitle: "Check your own export/import documents before sending them to your forwarder.",
      wasPrice: null as string | null,
      price: "$0",
      note: "Free Forever",
      features: [
        "25 shipment packets / month (B/L, Invoice & Packing List)",
        "Instant ISO 6346 container check-digit math",
        "Automatic Gross vs. Net weight & unit checks (KG / LB / MT)",
        "1-click correction email drafts (English, Malay, Mandarin, Spanish)",
        "1 user seat · Full human sign-off log"
      ],
      cta: "Start Free Forever →",
      featured: false
    },
    {
      name: "Growth Forwarder",
      subtitle: "Catch container typos and weight mismatches across your daily operations team before vessel cut-off.",
      wasPrice: "$99/mo",
      price: currency(growthBasePrice),
      note: annual ? "$0 due today during Beta · Save $600/yr" : "$0 due today during Beta",
      features: [
        "Everything in Starter, plus:",
        "300 shipment packets / month for up to 10 team members",
        "Cross-document mismatch engine (compares B/L, Invoice & Packing List side-by-side)",
        "Click-to-source PDF line highlighting (jump straight to the exact flagged line)",
        "Dedicated workspace email intake (forward supplier PDFs straight to your queue)",
        "3-year encrypted shipment archive with operator audit trail"
      ],
      cta: "Start Free Beta + Lock In " + currency(growthBasePrice) + "/mo →",
      featured: true
    },
    {
      name: "Multi-Branch & Broker Pro",
      subtitle: "For busy freight forwarders and customs brokers needing multi-branch workspaces and ERP webhooks.",
      wasPrice: "$299/mo",
      price: currency(proBasePrice),
      note: "$0 due today during Beta",
      features: [
        "Everything in Growth Forwarder, plus:",
        "1,500 shipment packets / month & unlimited team seats",
        "Multi-branch workspaces (separate branches or client desks cleanly)",
        "Custom screening & invoice audit rules",
        "Signed JSON Webhooks & API to push approved packets into CargoWise, SAP, or your TMS",
        "7-year compliance archive + direct founder priority support"
      ],
      cta: "Claim Free Beta + Lock In " + currency(proBasePrice) + "/mo →",
      featured: false
    }
  ];

  return (
    <section className="kr-pricing-section" aria-labelledby="kr-pricing-heading">
      <div className="kr-pricing-special">
        <span className="kr-special-badge">GLOBAL BETA SPECIAL</span>
        <p><strong>$0 today (no credit card).</strong> Lock in Founder pricing for life when paid plans launch.</p>
        <Link className="kr-button kr-button-primary" href="/signup">Start free workspace <span aria-hidden="true">→</span></Link>
      </div>

      <div className="kr-pricing-heading kr-pricing-heading-toggle">
        <div>
          <span className="kr-label">PLANNED POST-BETA PLANS</span>
          <h2 id="kr-pricing-heading">One clear plan for every freight operation.</h2>
          <p className="kr-pricing-subheading">{betaMessage}</p>
        </div>
        <div className="kr-billing-toggle-wrap">
          <div className="kr-billing-toggle" role="group" aria-label="Choose pricing display">
            <button type="button" className={!annual ? "is-active" : ""} aria-pressed={!annual} onClick={() => setAnnual(false)}>Monthly Standard</button>
            <button type="button" className={annual ? "is-active" : ""} aria-pressed={annual} onClick={() => setAnnual(true)}>Annual / Beta Founder Lock-In (Save 30%)</button>
          </div>
          <small>Annual Founder rates are shown per month. Switch to Monthly Standard to compare the standard monthly rate.</small>
        </div>
      </div>

      <div className="kr-pricing-grid">
        {plans.map((plan, index) => (
          <article className={"kr-plan-card" + (plan.featured ? " is-featured" : "")} key={plan.name}>
            {plan.featured ? <span className="kr-popular-badge">MOST POPULAR · BEST VALUE</span> : null}
            <p className="kr-plan-tier">TIER {index + 1}</p>
            <h3>{plan.name}</h3>
            <p className="kr-plan-audience">{plan.subtitle}</p>
            <div className="kr-plan-price">
              {plan.wasPrice ? <del>Was {plan.wasPrice}</del> : <span className="kr-plan-free-tag">FREE FOREVER</span>}
              <strong>{plan.price}</strong>
              <span>/month</span>
            </div>
            <p className="kr-plan-annual">{plan.note}</p>
            {plan.featured ? (
              <div className="kr-cost-anchor">
                <strong>{perPacket < 0.17 ? "Less than $0.17" : "$" + perPacket.toFixed(2)}</strong>
                <span> per shipment packet (300 packets/mo included, then $0.25/packet)</span>
              </div>
            ) : null}
            <ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
            <Link className={"kr-plan-cta" + (plan.featured ? " kr-plan-cta-primary" : "")} href="/signup">{plan.cta}</Link>
          </article>
        ))}
      </div>

      <p className="kr-plan-availability-note">Plan features describe intended post-Beta packaging and remain subject to release validation and published terms. Kyrqen is 100% free during Global Beta: no credit card, no billing and no payment collected today.</p>

      <section className="kr-roi-panel" aria-labelledby="kr-roi-heading">
        <div className="kr-roi-heading">
          <div>
            <span className="kr-label">KYRQEN ROI CALCULATOR</span>
            <h2 id="kr-roi-heading">See what a cleaner document check could return.</h2>
          </div>
          <p>Start with a practical example, then adjust every input to match your own operation. Savings percentages are assumptions, not measured Kyrqen outcomes.</p>
        </div>

        <div className="kr-roi-form">
          <label className="kr-roi-field kr-roi-volume">
            <span>PACKETS PER MONTH</span>
            <strong>{packetCount.toLocaleString("en-US")}</strong>
            <input aria-label="Packets per month" type="range" min="25" max="2000" step="25" value={packetCount} onChange={(event) => setPacketCount(Number(event.target.value))} />
            <small>25 <span>2,000</span></small>
          </label>
          <label className="kr-roi-field">
            <span>MANUAL CHECKING TIME / PACKET</span>
            <strong>{minutesPerPacket} mins</strong>
            <input aria-label="Minutes spent manually checking each packet" type="range" min="0" max="60" step="1" value={minutesPerPacket} onChange={(event) => setMinutesPerPacket(Number(event.target.value))} />
            <small>0 mins <span>60 mins</span></small>
          </label>
          <label className="kr-roi-field">
            <span>CLERK HOURLY COST (USD)</span>
            <input aria-label="Clerk hourly cost in USD" type="number" min="0" max="1000" step="1" value={hourlyCost} onChange={(event) => setHourlyCost(Math.min(1000, Math.max(0, Number(event.target.value) || 0)))} />
          </label>
          <label className="kr-roi-field">
            <span>MONTHLY CUSTOMS AMENDMENT / DEMURRAGE HOLD FEES (USD)</span>
            <input aria-label="Monthly customs amendment and demurrage hold fees in USD" type="number" min="0" max="10000000" step="50" value={monthlyExposure} onChange={(event) => setMonthlyExposure(Math.min(10000000, Math.max(0, Number(event.target.value) || 0)))} />
          </label>
          <label className="kr-roi-field">
            <span>TIME SAVED WITH KYRQEN</span>
            <strong>{timeReduction}%</strong>
            <input aria-label="Assumed time saved" type="range" min="0" max="85" step="5" value={timeReduction} onChange={(event) => setTimeReduction(Number(event.target.value))} />
            <small>0% <span>85%</span></small>
          </label>
          <label className="kr-roi-field">
            <span>AMENDMENT &amp; HOLD FEES AVOIDED</span>
            <strong>{exposureReduction}%</strong>
            <input aria-label="Assumed amendment and hold fees avoided" type="range" min="0" max="80" step="5" value={exposureReduction} onChange={(event) => setExposureReduction(Number(event.target.value))} />
            <small>0% <span>80%</span></small>
          </label>
        </div>

        <div className="kr-roi-results">
          <article>
            <span>HOURS SAVED PER MONTH</span>
            <strong>{number(hoursSaved, 0)} hrs / mo</strong>
            <small>{hoursSaved >= 40 ? "Over 1 full work week saved every month" : number(hoursSaved / 40, 1) + " of a 40-hour work week."}</small>
          </article>
          <article>
            <span>TOTAL LABOR + HOLD FEES SAVED</span>
            <strong>+{currency(grossSavings)} / mo</strong>
            <small>{currency(laborValue)} labor value + {currency(holdFeesAvoided)} assumed fees avoided.</small>
          </article>
          <article>
            <span>KYRQEN GROWTH PLAN (LOCKED-IN RATE)</span>
            <strong>{currency(growthMonthlyPrice)} / mo</strong>
            <small>$0 during Beta. No credit card required and no payment collected.</small>
          </article>
        </div>

        <div className={"kr-roi-total " + (netSavings >= 0 ? "kr-roi-total-positive" : "kr-roi-total-neutral")}>
          <div>
            <span className="kr-label">NET MONTHLY SAVINGS</span>
            <strong>{netSavings >= 0 ? "+" : "−"}{currency(Math.abs(netSavings))} / month ({roiMultiple.toFixed(1)}x ROI)</strong>
            <small>Avoiding just ONE carrier B/L amendment fee ($100+) pays for two full months of Kyrqen.</small>
          </div>
          <p>Illustrative model, not a guarantee. The default scenario uses 43 whole hours (rounded down), $12/hour labour, and a 50% reduction assumption on $450 of monthly fees. Replace these assumptions with your own payroll and carrier-cost data.</p>
        </div>
        <p className="kr-roi-transparency">The calculator is a planning tool only. Its inputs do not affect your workspace, create a subscription or activate billing. Global Beta remains $0.</p>
      </section>

      <section className="kr-risk-section" aria-labelledby="kr-risk-heading">
        <div className="kr-pricing-heading">
          <div><span className="kr-label">START WITHOUT THE RISK</span><h2 id="kr-risk-heading">A practical way to try Kyrqen.</h2></div>
        </div>
        <div className="kr-risk-grid">
          <article><span className="kr-risk-icon">01</span><h3>$0 Today · No Credit Card</h3><p>Test current Global Beta workflows without entering billing details. No payment is collected.</p></article>
          <article><span className="kr-risk-icon">02</span><h3>Set Up in 60 Seconds</h3><p>Create a workspace and begin with your first document packet. You can evaluate the review flow before connecting other systems.</p></article>
          <article><span className="kr-risk-icon">03</span><h3>Cancel Anytime · Keep Your Data</h3><p>There is no paid subscription during Beta. Future cancellation and data-export terms will be published before checkout launches.</p></article>
        </div>
      </section>

      <section className="kr-faq-section" aria-labelledby="kr-faq-heading">
        <div className="kr-pricing-heading">
          <div><span className="kr-label">STRAIGHT ANSWERS</span><h2 id="kr-faq-heading">Four things to know before you start.</h2></div>
        </div>
        <div className="kr-faq-list">
          <details><summary>Is Kyrqen actually free during Global Beta?</summary><p>Yes. Kyrqen is 100% free during Global Beta. No credit card is required, no billing is active, and no payment is collected today.</p></details>
          <details><summary>When will the paid plans launch?</summary><p>Paid billing is not active. Kyrqen will publish the final plan terms and notify users before checkout becomes available. The prices on this page are planned post-Beta prices.</p></details>
          <details><summary>How does the Founder rate lock-in work?</summary><p>Users who qualify during Global Beta can retain the displayed Founder monthly rate for the life of their continuously active paid subscription when paid plans launch. Final eligibility, billing cadence and terms will be shown before checkout; there is no charge or commitment today.</p></details>
          <details><summary>Can I cancel, and what happens to our documents?</summary><p>There is no paid subscription to cancel during Beta. Future cancellation and data-export terms will be published before checkout. Current workspace access remains governed by Kyrqen&apos;s security and data-handling controls.</p></details>
        </div>
      </section>
    </section>
  );
}
