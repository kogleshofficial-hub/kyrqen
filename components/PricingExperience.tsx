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
  const [packetCount, setPacketCount] = useState(300);
  const [minutesPerPacket, setMinutesPerPacket] = useState(0);
  const [hourlyCost, setHourlyCost] = useState(0);
  const [monthlyExposure, setMonthlyExposure] = useState(0);
  const [timeReduction, setTimeReduction] = useState(0);
  const [exposureReduction, setExposureReduction] = useState(0);

  const growthPrice = annual ? 290 : 390;
  const enterprisePrice = annual ? 1190 : 1490;
  const growthMonthlyPrice = calculatePacketPlanPrice({
    packetCount,
    includedPackets: 300,
    baseMonthlyPrice: growthPrice,
    overagePricePerPacket: 1.2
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

  const grossModeledSavings = estimate.laborValue + estimate.exposureValue;
  const conservativeNet = Math.trunc(estimate.netModeledValue);
  const displayedGrossSavings = Math.trunc(grossModeledSavings);
  const displayedLaborValue = Math.trunc(estimate.laborValue);
  const displayedExposureValue = displayedGrossSavings - displayedLaborValue;
  const netMultiple = growthMonthlyPrice > 0 ? Math.abs(estimate.netModeledValue) / growthMonthlyPrice : 0;
  const betaMessage = billingMode === "beta"
    ? "Global Beta is 100% free today. No credit card is required and no payment is collected."
    : "Current Global Beta access remains free. Paid billing is not activated by this pricing preview.";

  const plans = [
    {
      name: "Starter Shipper",
      audience: "For exporters and importers checking documents before sending them to a forwarder.",
      subtitle: "Catch typos on your own invoices and packing lists before your cargo reaches the port.",
      wasPrice: null,
      price: "$0",
      period: "/ month",
      note: "Planned $0 tier for up to 25 packets every month.",
      items: [
        "25 shipment packets / month (B/L, Invoice & Packing List)",
        "Instant ISO 6346 container check-digit verification",
        "Gross vs. Net weight and KG / LB / MT checks",
        "1-click supplier correction email drafts in English, Malay, Mandarin and Spanish",
        "1 user seat · Human sign-off audit trail"
      ],
      cta: "Try Global Beta →",
      href: "/signup",
      featured: false
    },
    {
      name: "Growth Forwarder",
      audience: "For freight forwarders and NVOCC teams handling daily shipment packets.",
      subtitle: "Help your team find and resolve document discrepancies before carrier cut-off.",
      wasPrice: "$490",
      price: currency(growthPrice),
      period: "/ month",
      note: annual ? "Save $2,400/year against the $490 list-price anchor · $0 due today during Beta." : "$0 due today during Beta.",
      items: [
        "Everything in Starter, plus:",
        "300 shipment packets / month · up to 10 operations staff",
        "Cross-document mismatch engine for weight, package count and container mismatches",
        "Side-by-side PDF source-line highlighting for flagged fields",
        "Dedicated workspace email intake for supplier PDFs",
        "3-year encrypted audit archive with role-based operator sign-off"
      ],
      cta: "Claim Free Beta + Lock In " + currency(growthPrice) + "/mo →",
      href: "/signup",
      featured: true
    },
    {
      name: "Enterprise Command",
      audience: "For multi-branch forwarders, customs brokers and larger shipper networks.",
      subtitle: "Full multi-branch control, custom compliance rules, and direct ERP/TMS webhook sync.",
      wasPrice: "$1,990",
      price: currency(enterprisePrice),
      period: "/ month",
      note: "$0 due today during Beta. Final enterprise scope is confirmed with the team.",
      items: [
        "Everything in Growth Forwarder, plus:",
        "Unlimited branches and team seats",
        "Custom packet volume · 1,500+ packets / month with priority OCR processing",
        "Custom screening and compliance rules for parties, ports and invoice tolerances",
        "Signed JSON Webhooks and API for CargoWise, SAP or your TMS",
        "7-year retention archive · Founder onboarding and agreed SLA"
      ],
      cta: "Book Free Enterprise Setup →",
      href: "/contact",
      featured: false
    }
  ];

  return (
    <section className="kr-pricing-section" aria-labelledby="kr-pricing-heading">
      <div className="kr-pricing-beta">
        <div>
          <span className="kr-label">GLOBAL BETA / NO BILLING</span>
          <h2 id="kr-pricing-heading">Use Kyrqen free today. Decide on a plan later.</h2>
          <p>{betaMessage} The amounts below are planned post-Beta prices, not charges or an active checkout offer.</p>
        </div>
        <Link className="kr-button kr-button-primary" href="/signup">Create a free workspace →</Link>
      </div>

      <div className="kr-pricing-heading kr-pricing-heading-toggle">
        <div>
          <span className="kr-label">PLANNED POST-BETA PLANS</span>
          <h3>Clear plans for every shipment desk.</h3>
        </div>
        <div className="kr-billing-toggle-wrap">
          <div className="kr-billing-toggle" role="group" aria-label="Pricing display">
            <button type="button" className={!annual ? "is-active" : ""} aria-pressed={!annual} onClick={() => setAnnual(false)}>Monthly Standard</button>
            <button type="button" className={annual ? "is-active" : ""} aria-pressed={annual} onClick={() => setAnnual(true)}>Annual / Early Beta Lock-In <span>Save $2,400/year*</span></button>
          </div>
          <small>*Growth Founder rate is 40.8% below its $490 list-price anchor; Enterprise is 40.2% below $1,990. Final annual billing terms will be confirmed before paid plans launch.</small>
        </div>
      </div>

      <div className="kr-founder-callout">
        <span className="kr-founder-spark">✦</span>
        <div><strong>FOUNDER LOCK-IN</strong><p>Test 100% free during Global Beta. Planned Founder annual rates are 40%+ below their list-price anchors and are intended to remain fixed for eligible active subscriptions when paid plans launch. No payment is due today.</p></div>
      </div>

      <div className="kr-pricing-grid">
        {plans.map((plan) => (
          <article className={"kr-plan-card" + (plan.featured ? " is-featured" : "")} key={plan.name}>
            <div className="kr-plan-top"><span>{plan.featured ? "MOST POPULAR · BEST VALUE" : plan.name === "Starter Shipper" ? "FOR EXPORTERS & IMPORTERS" : "FOR MULTI-BRANCH OPERATIONS"}</span></div>
            <h4>{plan.name}</h4>
            <p className="kr-plan-audience">{plan.subtitle}</p>
            <p className="kr-plan-fit">{plan.audience}</p>
            <div className="kr-plan-price">{plan.wasPrice ? <del>Was {plan.wasPrice}/mo</del> : null}<strong>{plan.price}</strong><span>{plan.period}</span></div>
            <p className="kr-plan-annual">{plan.note}</p>
            {plan.featured ? <div className="kr-cost-anchor">Just ${(growthPrice / 300).toFixed(2)} per included packet · 300 included, then $1.20 / packet.</div> : null}
            <ul>{plan.items.map((feature) => <li key={feature}>{feature}</li>)}</ul>
            <Link className={"kr-plan-cta" + (plan.featured ? " kr-plan-cta-primary" : "")} href={plan.href}>{plan.cta}</Link>
          </article>
        ))}
      </div>
      <p className="kr-plan-availability-note">Planned package descriptions are forward-looking. Features, retention periods, integrations, service levels and final prices are subject to release validation and published terms. Global Beta remains free.</p>

      <section className="kr-roi-panel" aria-labelledby="kr-roi-heading">
        <div className="kr-roi-heading">
          <div><span className="kr-label">KYRQEN ROI CALCULATOR</span><h3 id="kr-roi-heading">Model your team&apos;s monthly operating scenario.</h3></div>
          <p>Enter your own figures. Time and exposure reduction assumptions both start at zero; Kyrqen does not supply a savings benchmark.</p>
        </div>
        <div className="kr-roi-form">
          <label className="kr-roi-field kr-roi-volume"><span>PACKETS PER MONTH</span><strong>{packetCount.toLocaleString("en-US")}</strong><input type="range" min="25" max="2000" step="25" value={packetCount} onChange={(event) => setPacketCount(Number(event.target.value))}/><small>25 <span>2,000</span></small></label>
          <label className="kr-roi-field"><span>MANUAL CHECKING TIME / PACKET</span><strong>{minutesPerPacket} mins</strong><input type="range" min="0" max="60" step="1" value={minutesPerPacket} onChange={(event) => setMinutesPerPacket(Number(event.target.value))}/><small>0 mins <span>60 mins</span></small></label>
          <label className="kr-roi-field"><span>OPERATIONS CLERK COST (USD / HR)</span><input type="number" min="0" max="1000" step="1" value={hourlyCost} onChange={(event) => setHourlyCost(Math.min(1000, Math.max(0, Number(event.target.value) || 0)))}/></label>
          <label className="kr-roi-field"><span>MONTHLY AMENDMENT / DEMURRAGE EXPOSURE (USD)</span><input type="number" min="0" max="10000000" step="50" value={monthlyExposure} onChange={(event) => setMonthlyExposure(Math.min(10000000, Math.max(0, Number(event.target.value) || 0)))}/></label>
          <label className="kr-roi-field"><span>ASSUMED TIME SAVED</span><strong>{timeReduction}%</strong><input type="range" min="0" max="85" step="5" value={timeReduction} onChange={(event) => setTimeReduction(Number(event.target.value))}/><small>0% <span>85%</span></small></label>
          <label className="kr-roi-field"><span>ASSUMED HOLD / DISCREPANCY FEES PREVENTED</span><strong>{exposureReduction}%</strong><input type="range" min="0" max="80" step="5" value={exposureReduction} onChange={(event) => setExposureReduction(Number(event.target.value))}/><small>0% <span>80%</span></small></label>
        </div>
        <div className="kr-roi-results kr-roi-results-impact">
          <div><span>HOURS RELEASED UNDER YOUR ASSUMPTION</span><strong>{number(estimate.hoursReleased, 0)} hrs / mo</strong><small>{number(estimate.hoursReleased / 40, 1)} full 40-hour work weeks.</small></div>
          <div><span>MODELED LABOR + EXPOSURE VALUE</span><strong>{currency(displayedGrossSavings)} / mo</strong><small>{currency(displayedLaborValue)} modeled labor value + {currency(displayedExposureValue)} modeled exposure reduction.</small></div>
          <div><span>PLANNED MONTHLY COST AT THIS VOLUME</span><strong>{currency(growthMonthlyPrice)} / mo</strong><small>{currency(growthPrice)} base includes 300 packets; +$1.20 per additional packet. $0 due today during Beta.</small></div>
        </div>
        <div className={"kr-roi-total " + (conservativeNet >= 0 ? "kr-roi-total-positive" : "kr-roi-total-neutral")}>
          <div><span className="kr-label">NET MODELED VALUE AFTER PLAN COST</span><strong>{conservativeNet >= 0 ? "+" : "−"}{currency(Math.abs(conservativeNet))} / month {conservativeNet >= 0 ? "modeled value" : "net cost"}</strong><small>{netMultiple.toFixed(1)}x {conservativeNet >= 0 ? "modeled net value" : "of the plan price remains uncovered"}.</small></div>
          <p>Any time or exposure reduction is an assumption, not a measured Kyrqen result. Validate estimates in a real pilot using your own payroll records, shipment history and carrier charges.</p>
        </div>
        <p className="kr-roi-transparency">Illustrative calculation only. Replace every input with your own operating data. Global Beta remains $0 and this calculator does not activate a paid subscription.</p>
      </section>

      <section className="kr-risk-section" aria-labelledby="kr-risk-heading">
        <div className="kr-pricing-heading"><div><span className="kr-label">START WITHOUT THE RISK</span><h3 id="kr-risk-heading">A practical way to try Kyrqen.</h3></div></div>
        <div className="kr-risk-grid">
          <article><span className="kr-risk-icon">01</span><h4>$0 Today · No Credit Card</h4><p>Test Kyrqen on real shipments during Global Beta without entering billing details.</p></article>
          <article><span className="kr-risk-icon">02</span><h4>10-Minute Setup</h4><p>Upload your first Bill of Lading, Commercial Invoice and Packing List. No IT integration is needed to start a manual review.</p></article>
          <article><span className="kr-risk-icon">03</span><h4>Human-First Safety</h4><p>Kyrqen does not auto-submit documents to carriers or customs. Your operators review and approve the outcome.</p></article>
        </div>
      </section>

      <section className="kr-faq-section" aria-labelledby="kr-faq-heading">
        <div className="kr-pricing-heading"><div><span className="kr-label">STRAIGHT ANSWERS</span><h3 id="kr-faq-heading">Questions before you start.</h3></div></div>
        <div className="kr-faq-list">
          <details><summary>Is Kyrqen really free right now?</summary><p>Yes. Global Beta access is currently free. No credit card is required and no payment is collected. The prices on this page are planned future prices, not an active charge.</p></details>
          <details><summary>What happens when Global Beta ends?</summary><p>Before paid plans launch, Kyrqen will confirm the final plan terms. The planned Founder terms let eligible Early Beta users retain their locked rate for the life of a continuously active paid subscription. You can move to the $0 Starter tier at any time; the downgrade control and effective date will be shown in workspace billing settings before paid plans launch.</p></details>
          <details><summary>Can I cancel anytime with zero lock-in contracts?</summary><p>There is no paid subscription to cancel during Global Beta. Future cancellation terms will be published before checkout opens. This preview does not create a contract or payment obligation.</p></details>
          <details><summary>Is our client shipping data kept private?</summary><p>Workspace documents are handled under Kyrqen&apos;s access controls and security practices. Access is restricted to authorized workspace users; review the <Link href="/security">security overview</Link> for the current controls and data-handling details.</p></details>
        </div>
      </section>
    </section>
  );
}
