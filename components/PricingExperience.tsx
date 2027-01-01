"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { calculatePacketPlanPrice, estimateOperationalValue } from "@/lib/intelligence/roi-estimate";

function currency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(value);
}

export default function PricingExperience() {
  const [annual, setAnnual] = useState(true);
  const [packetCount, setPacketCount] = useState(200);
  const [minutesPerPacket, setMinutesPerPacket] = useState(20);
  const [hourlyCost, setHourlyCost] = useState(12);
  const [monthlyExposure, setMonthlyExposure] = useState(450);
  const [timeReduction, setTimeReduction] = useState(65);
  const [exposureReduction, setExposureReduction] = useState(50);

  const growthPrice = annual ? 29 : 39;
  const brokerPrice = annual ? 99 : 129;
  const growthMonthlyPrice = calculatePacketPlanPrice({
    packetCount,
    includedPackets: 300,
    baseMonthlyPrice: growthPrice,
    overagePricePerPacket: 0.15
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

  const displayedHoursReleased = Math.floor(estimate.hoursReleased);
  const displayedLaborValue = Math.trunc(displayedHoursReleased * hourlyCost);
  const displayedExposureValue = Math.trunc(estimate.exposureValue);
  const displayedGrossSavings = displayedLaborValue + displayedExposureValue;
  const netSavings = displayedGrossSavings - growthMonthlyPrice;
  const netMultiple = growthMonthlyPrice > 0 && netSavings >= 0
    ? netSavings / growthMonthlyPrice
    : 0;
  const grossValueMultiple = growthMonthlyPrice > 0
    ? displayedGrossSavings / growthMonthlyPrice
    : 0;
  const workWeekNote = displayedHoursReleased >= 40
    ? "More than one full 40-hour work week released every month."
    : "Based on the time-saving assumption you selected. Hours are rounded down before labor value is shown.";
  const feeEquivalentMonths = growthMonthlyPrice > 0 ? 100 / growthMonthlyPrice : 0;
  const amendmentNote = growthMonthlyPrice <= 100
    ? "A $100 carrier amendment fee is about " + feeEquivalentMonths.toFixed(1) + " months of the planned Growth price at this packet volume."
    : "At " + packetCount.toLocaleString("en-US") + " packets per month, the planned Growth price including overage is " + currency(growthMonthlyPrice) + ". Compare any fee reduction with that amount.";

  const plans = [
    {
      number: "01",
      name: "Starter Shipper",
      badge: "FREE FOREVER",
      subtitle: "Check your own export/import documents before sending them to your forwarder.",
      wasPrice: null,
      price: "$0",
      note: "Free forever · $0 due today during Global Beta · 25 packets each month.",
      items: [
        "25 shipment packets / month (B/L, Invoice, Packing List and AWB)",
        "Browser-local PDF text checks. Your PDF stays in the browser during Local Mode.",
        "ISO 6346 container digits, Master AWB Mod-7 and weight checks",
        "Correction email and chat drafts in English, Malay, Mandarin and Spanish",
        "1 user seat · Human approval record",
        "Kyrqen Helper AI: 15 questions per day for container math, weight checks and quick email/WhatsApp drafts"
      ],
      cta: "Start Free Forever →",
      href: "/signup?plan=starter",
      featured: false
    },
    {
      number: "02",
      name: "Growth Forwarder",
      badge: "MOST POPULAR · BEST VALUE",
      subtitle: "Catch container typos and weight mismatches across your daily operations team before vessel cut-off.",
      wasPrice: "Was $59/mo*",
      price: currency(growthPrice),
      note: "$0 due today during Global Beta. " + (annual ? "$29/mo post-Beta Founder rate." : "$39/mo planned Monthly Standard rate."),
      items: [
        "Everything in Starter, plus:",
        "300 cloud shipment packets / month for up to 10 team members",
        "Browser-local checks do not count toward the cloud packet allowance",
        "Cross-document review with click-to-source PDF evidence",
        "Scanned PDF OCR and dedicated workspace email intake (planned)",
        "CSV and JSON exports, with a 3-year audit archive (planned)",
        "Kyrqen Helper AI: Unlimited questions for full packet Q&A, instant supplier fix drafts in 4 languages and invoice checks"
      ],
      cta: "Start Free Beta + Lock In $" + growthPrice + "/mo →",
      href: "/signup?plan=operations",
      featured: true
    },
    {
      number: "03",
      name: "Multi-Branch & Broker Pro",
      badge: "MULTI-BRANCH OPERATIONS",
      subtitle: "For busy freight forwarders and customs brokers needing multi-branch workspaces and ERP webhooks.",
      wasPrice: "Was $199/mo*",
      price: currency(brokerPrice),
      note: "$0 due today during Global Beta. " + (annual ? "$99/mo post-Beta Founder rate." : "$129/mo planned Monthly Standard rate."),
      items: [
        "Everything in Growth Forwarder, plus:",
        "1,500 cloud shipment packets / month",
        "Unlimited seats and branch workspaces",
        "Custom screening and invoice audit rules",
        "Signed JSON Webhooks and EDI/XML export (planned)",
        "7-year compliance archive and founder priority support (planned)",
        "Kyrqen Helper AI: Unlimited questions plus custom company SOP rules"
      ],
      cta: "Claim Free Beta + Lock In $" + brokerPrice + "/mo →",
      href: "/signup?plan=pro",
      featured: false
    }
  ];

  return (
    <section className="kr-pricing-section" aria-labelledby="kr-pricing-heading">
      <div className="kr-pricing-beta">
        <div>
          <span className="kr-label">GLOBAL BETA SPECIAL · NO BILLING</span>
          <h2 id="kr-pricing-heading">100% Free During Global Beta. No Credit Card Required.</h2>
          <p>Pay $0 today. The rates below are proposed post-Beta prices, not active charges or a live checkout offer. Founder-rate eligibility and final terms will be published before billing opens.</p>
        </div>
        <Link className="kr-button kr-button-primary" href="/signup">Start free workspace →</Link>
      </div>

      <div className="kr-founder-callout" role="note">
        <span className="kr-founder-spark" aria-hidden="true">✦</span>
        <div>
          <strong>GLOBAL BETA SPECIAL: $0 TODAY · NO CREDIT CARD</strong>
          <p>Test available Kyrqen workflows for free during Global Beta. The Founder pricing shown is a planned post-Beta rate for eligible participants; no paid plan is activated and no payment is collected today.</p>
        </div>
      </div>

      <div className="kr-pricing-heading kr-pricing-heading-toggle">
        <div>
          <span className="kr-label">PLANNED POST-BETA PLANS</span>
          <h3>Plain-English plans for every shipment desk.</h3>
        </div>
        <div className="kr-billing-toggle-wrap">
          <div className="kr-billing-toggle" role="group" aria-label="Choose pricing display">
            <button type="button" className={!annual ? "is-active" : ""} aria-pressed={!annual} onClick={() => setAnnual(false)}>Monthly Standard</button>
            <button type="button" className={annual ? "is-active" : ""} aria-pressed={annual} onClick={() => setAnnual(true)}>
              Annual / Beta Founder Lock-In <span>Lower Founder Rate</span>
            </button>
          </div>
          <small>Planned Founder annual rates: Growth is 25.6% below the $39 monthly rate; Broker Pro is 23.3% below the $129 monthly rate. Reference prices are comparisons, not previous Kyrqen charges.</small>
        </div>
      </div>

      <div className="kr-pricing-grid">
        {plans.map((plan) => (
          <article className={"kr-plan-card" + (plan.featured ? " is-featured" : "")} key={plan.name}>
            <div className="kr-plan-top">
              <span className={plan.featured ? "kr-plan-badge kr-plan-badge-featured" : "kr-plan-badge"}>{plan.badge}</span>
            </div>
            <span className="kr-plan-number">{plan.number} / PLAN</span>
            <h4>{plan.name}</h4>
            <p className="kr-plan-audience">{plan.subtitle}</p>
            <div className="kr-plan-price">
              {plan.wasPrice ? <del>{plan.wasPrice}</del> : null}
              <strong>{plan.price}</strong>
              <span>/month</span>
            </div>
            <p className="kr-plan-annual">{plan.note}</p>
            {plan.featured ? (
              <div className="kr-cost-anchor">
                {annual ? "Under $0.10" : "$0.13"} per included cloud packet · 300 packets/month included, then $0.15/packet. Browser-local checks are not counted.
              </div>
            ) : null}
            <ul>{plan.items.map((feature) => <li key={feature}>{feature}</li>)}</ul>
            <Link className={"kr-plan-cta" + (plan.featured ? " kr-plan-cta-primary" : "")} href={plan.href}>{plan.cta}</Link>
          </article>
        ))}
      </div>
      <p className="kr-plan-availability-note">
        *Reference price anchors are comparative examples, not historic Kyrqen charges. These are proposed future plan packages: feature availability, email intake, archive retention, integrations, support commitments, final pricing and Founder eligibility remain subject to implementation and published terms. Global Beta stays 100% free, with no credit card and no billing.
      </p>

      <section className="kr-roi-panel" aria-labelledby="kr-roi-heading">
        <div className="kr-roi-heading">
          <div>
            <span className="kr-label">KYRQEN ROI CALCULATOR</span>
            <h3 id="kr-roi-heading">See what a month of manual checking may cost.</h3>
          </div>
          <p>Adjust the inputs to match your operation. Time saved and avoided fees are assumptions for your own scenario, not measured Kyrqen outcomes or guaranteed savings.</p>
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
            <input aria-label="Clerk hourly cost in US dollars" type="number" min="0" max="1000" step="1" value={hourlyCost} onChange={(event) => setHourlyCost(Math.min(1000, Math.max(0, Number(event.target.value) || 0)))} />
          </label>
          <label className="kr-roi-field">
            <span>MONTHLY AMENDMENT / HOLD FEES (USD)</span>
            <input aria-label="Monthly customs amendment and hold fees in US dollars" type="number" min="0" max="10000000" step="50" value={monthlyExposure} onChange={(event) => setMonthlyExposure(Math.min(10000000, Math.max(0, Number(event.target.value) || 0)))} />
          </label>
          <label className="kr-roi-field">
            <span>ASSUMED TIME SAVED</span>
            <strong>{timeReduction}%</strong>
            <input aria-label="Assumed time saved percentage" type="range" min="0" max="85" step="5" value={timeReduction} onChange={(event) => setTimeReduction(Number(event.target.value))} />
            <small>0% <span>85%</span></small>
          </label>
          <label className="kr-roi-field">
            <span>ASSUMED AMENDMENT / HOLD FEES AVOIDED</span>
            <strong>{exposureReduction}%</strong>
            <input aria-label="Assumed amendment and hold fee reduction percentage" type="range" min="0" max="80" step="5" value={exposureReduction} onChange={(event) => setExposureReduction(Number(event.target.value))} />
            <small>0% <span>80%</span></small>
          </label>
        </div>

        <div className="kr-roi-results kr-roi-results-impact">
          <div>
            <span>HOURS SAVED PER MONTH</span>
            <strong>{displayedHoursReleased} hrs / mo</strong>
            <small>{workWeekNote}</small>
          </div>
          <div>
            <span>LABOR + HOLD FEES SAVED</span>
            <strong>+{currency(displayedGrossSavings)} / mo</strong>
            <small>{currency(displayedLaborValue)} estimated labor value + {currency(displayedExposureValue)} assumed fee reduction.</small>
          </div>
          <div>
            <span>GROWTH FORWARDER · FOUNDER RATE</span>
            <strong>{currency(growthMonthlyPrice)} / mo</strong>
            <small>$0 during Global Beta. 300 cloud packets included, then $0.15 per additional packet. Browser-local checks are not counted.</small>
          </div>
        </div>

        <div className={"kr-roi-total " + (netSavings >= 0 ? "kr-roi-total-positive" : "kr-roi-total-neutral")}>
          <div>
            <span className="kr-label">{estimate.netModeledValue >= 0 ? "NET MONTHLY SAVINGS · ILLUSTRATIVE" : "NET MONTHLY VALUE · ILLUSTRATIVE"}</span>
            <strong>{netSavings >= 0 ? "+" : "−"}{currency(Math.abs(netSavings))} / month</strong>
            <small>{netMultiple.toFixed(1)}x net ROI. Gross value is {grossValueMultiple.toFixed(1)}x the selected plan price.</small>
          </div>
          <p>{amendmentNote}</p>
        </div>
        <p className="kr-roi-transparency">
          Illustrative model, not a performance guarantee. At the default inputs, 200 packets × 20 minutes × 65% releases 43.3 hours. The display rounds this down to 43 hours before valuing labor: 43 × $12 = $516. The assumed fee reduction is 50% of $450 = $225. That gives $741 modeled gross value, less the $29 planned annual Founder rate, for $712 net modeled value. Net ROI is 24.6x; gross value is 25.6x the plan price. Replace every input with actual operating records.
        </p>
      </section>

      <section className="kr-risk-section" aria-labelledby="kr-risk-heading">
        <div className="kr-pricing-heading">
          <div><span className="kr-label">START WITHOUT THE RISK</span><h3 id="kr-risk-heading">Try available workflows before paying.</h3></div>
        </div>
        <div className="kr-risk-grid">
          <article><span className="kr-risk-icon">01</span><h4>$0 Today · No Credit Card</h4><p>Global Beta is free. No billing details or payment are required.</p></article>
          <article><span className="kr-risk-icon">02</span><h4>Start With One PDF</h4><p>Begin with an available freight document workflow. No ERP connection is needed to explore the manual review experience.</p></article>
          <article><span className="kr-risk-icon">03</span><h4>No Paid Contract During Beta</h4><p>There is no paid subscription to cancel during Global Beta. Your organization remains in control of workspace access.</p></article>
        </div>
      </section>

      <section className="kr-faq-section" aria-labelledby="kr-faq-heading">
        <div className="kr-pricing-heading">
          <div><span className="kr-label">STRAIGHT ANSWERS</span><h3 id="kr-faq-heading">Questions before you start.</h3></div>
        </div>
        <div className="kr-faq-list">
          <details>
            <summary>Is Kyrqen really free right now?</summary>
            <p>Yes. Global Beta access is 100% free. No credit card is required and no payment is collected. The paid prices shown are planned future rates, not active charges.</p>
          </details>
          <details>
            <summary>What happens when Global Beta ends?</summary>
            <p>Kyrqen will publish final tiers, eligibility and payment terms before billing begins. The displayed Founder rates are planned for eligible Beta participants; any rate-lock commitment will be stated in those published terms.</p>
          </details>
          <details>
            <summary>Can I cancel anytime?</summary>
            <p>There is no paid subscription to cancel during Global Beta. Future cancellation and data-export terms will be shown before paid checkout opens. This page does not create a contract or payment obligation.</p>
          </details>
          <details>
            <summary>Who can access our shipping documents?</summary>
            <p>Workspace data is protected by authentication and organization-level access controls. See the <Link href="/security">Security Architecture page</Link> for the current data and approval boundaries.</p>
          </details>
        </div>
      </section>
    </section>
  );
}
