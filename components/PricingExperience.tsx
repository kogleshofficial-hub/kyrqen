"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { BillingMode } from "@/lib/billing/config";
import { estimateOperationalValue } from "@/lib/intelligence/roi-estimate";

type Plan = {
  name: string;
  label: string;
  monthly: string;
  priceNote: string;
  volume: string;
  audience: string;
  features: string[];
  note: string;
};

const plans: Plan[] = [
  {
    name: "Starter Shipper",
    label: "SELF-CHECK",
    monthly: "$0",
    priceNote: "No monthly fee",
    volume: "Up to 25 packets per month",
    audience: "For shippers checking their own documents before sending a packet to a forwarder.",
    features: [
      "ISO 6346 container check",
      "Cross-document weight review",
      "English and Bahasa Melayu correction drafts"
    ],
    note: "Planned post-Beta package. Current Beta workflows remain free to test."
  },
  {
    name: "Growth Forwarder",
    label: "OPERATIONS TEAM",
    monthly: "$390",
    priceNote: "Plus $1.50 for each packet above 300",
    volume: "300 packets included per month",
    audience: "For forwarders reviewing daily packets across an operations team.",
    features: [
      "Dedicated email intake address per workspace",
      "Supplier correction links for WhatsApp",
      "Seven-year archive option, subject to retention policy"
    ],
    note: "Email automation, WhatsApp links and archive terms require separate release and security checks."
  },
  {
    name: "Enterprise Command",
    label: "MULTI-BRANCH",
    monthly: "$1,490",
    priceNote: "Plus custom volume terms",
    volume: "Custom packet volume",
    audience: "For brokers and forwarders that need multi-branch controls and system exports.",
    features: [
      "Multi-branch workspaces",
      "HS tariff and FTA reference review",
      "UCP 600 letter-of-credit checks",
      "CargoWise and customs EDI export scope"
    ],
    note: "Availability depends on jurisdiction coverage, partner access, integration scope and release testing."
  }
];

type PlanChoice = "starter" | "growth" | "enterprise";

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
  const [packetCount, setPacketCount] = useState(500);
  const [minutesPerPacket, setMinutesPerPacket] = useState(45);
  const [hourlyCost, setHourlyCost] = useState(0);
  const [monthlyExposure, setMonthlyExposure] = useState(0);
  const [timeReduction, setTimeReduction] = useState(0);
  const [exposureReduction, setExposureReduction] = useState(0);
  const [planChoice, setPlanChoice] = useState<PlanChoice>("growth");

  const betaMessage = billingMode === "beta"
    ? "Global Beta is free. No credit card is required and no payment is collected."
    : "Ask Kyrqen to confirm the release, limits and payment terms before selecting a paid plan.";

  const planCost = useMemo(() => {
    if (planChoice === "starter") {
      return {
        amount: 0,
        description: packetCount <= 25
          ? "Within the 25 packet Starter limit."
          : "This packet count exceeds the Starter limit.",
        complete: packetCount <= 25
      };
    }

    if (planChoice === "growth") {
      const overagePackets = Math.max(0, packetCount - 300);
      const amount = 390 + overagePackets * 1.5;
      return {
        amount,
        description: overagePackets
          ? "$390 base plus " + overagePackets + " extra packets at $1.50 each."
          : "$390 base includes up to 300 packets.",
        complete: true
      };
    }

    return {
      amount: 1490,
      description: "$1,490 base only. Custom volume charges are not included.",
      complete: false
    };
  }, [packetCount, planChoice]);

  const estimate = useMemo(() => estimateOperationalValue({
    packetCount,
    minutesPerPacket,
    hourlyCostPerHour: hourlyCost,
    workloadReductionPercent: timeReduction,
    monthlyExposure,
    exposureReductionPercent: exposureReduction,
    plannedPlanPrice: planCost.amount
  }), [
    packetCount,
    minutesPerPacket,
    hourlyCost,
    timeReduction,
    monthlyExposure,
    exposureReduction,
    planCost.amount
  ]);

  const modeledNetValue = !planCost.complete
    ? "Custom volume price not included"
    : planChoice === "starter" && packetCount > 25
      ? "Packet limit exceeded"
      : currency(estimate.netModeledValue);

  return (
    <section className="kr-pricing-section" aria-labelledby="kr-pricing-heading">
      <div className="kr-pricing-beta">
        <div>
          <span className="kr-label">GLOBAL BETA / NO BILLING</span>
          <h2 id="kr-pricing-heading">Use the current workflows free during Global Beta.</h2>
          <p>{betaMessage} The prices below are a planned post-Beta preview. They do not activate billing or promise that every listed module is live.</p>
        </div>
        <Link className="kr-button kr-button-primary" href="/signup">Start a free workspace</Link>
      </div>

      <div className="kr-pricing-heading">
        <div>
          <span className="kr-label">PLANNED POST-BETA PLANS</span>
          <h3>Three plans. Clear packet limits.</h3>
        </div>
        <p>All prices are in USD. Final terms will be confirmed before paid plans open.</p>
      </div>

      <div className="kr-pricing-grid">
        {plans.map((plan, index) => (
          <article className={"kr-plan-card" + (index === 1 ? " is-featured" : "")} key={plan.name}>
            <div className="kr-plan-top"><span>{plan.label}</span></div>
            <h4>{plan.name}</h4>
            <p className="kr-plan-audience">{plan.audience}</p>
            <div className="kr-plan-price"><strong>{plan.monthly}</strong><span>/ month</span></div>
            <p className="kr-plan-annual">{plan.priceNote}</p>
            <div className="kr-plan-limits"><strong>{plan.volume}</strong></div>
            <span className="kr-label">PLANNED PACKAGE</span>
            <ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
            <p className="kr-plan-note">{plan.note}</p>
            <Link className="kr-plan-cta" href={index === 2 ? "/contact" : "/signup"}>
              {index === 2 ? "Discuss enterprise scope" : "Try current Beta free"}
            </Link>
          </article>
        ))}
      </div>

      <section className="kr-roi-panel" aria-labelledby="kr-roi-heading">
        <div className="kr-roi-heading">
          <div>
            <span className="kr-label">OPERATIONAL VALUE MODEL</span>
            <h3 id="kr-roi-heading">Use your own packet and cost figures.</h3>
          </div>
          <p>This model does not use a Kyrqen savings benchmark. The time and exposure reduction fields start at zero until you enter your own assumptions.</p>
        </div>

        <div className="kr-roi-form">
          <label className="kr-roi-field kr-roi-volume">
            <span>PACKETS PER MONTH</span>
            <strong>{packetCount.toLocaleString("en-US")}</strong>
            <input
              type="range"
              min="25"
              max="5000"
              step="25"
              value={packetCount}
              onChange={(event) => setPacketCount(Number(event.target.value))}
            />
          </label>

          <label className="kr-roi-field">
            <span>MANUAL REVIEW MINUTES PER PACKET</span>
            <input
              type="number"
              min="0"
              max="600"
              step="1"
              value={minutesPerPacket}
              onChange={(event) => setMinutesPerPacket(Math.min(600, Math.max(0, Number(event.target.value) || 0)))}
            />
          </label>

          <label className="kr-roi-field">
            <span>LOADED CLERK COST PER HOUR (USD)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={hourlyCost}
              onChange={(event) => setHourlyCost(Math.max(0, Number(event.target.value) || 0))}
            />
          </label>

          <label className="kr-roi-field">
            <span>MONTHLY DEMURRAGE OR AMENDMENT EXPOSURE (USD)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={monthlyExposure}
              onChange={(event) => setMonthlyExposure(Math.max(0, Number(event.target.value) || 0))}
            />
          </label>

          <label className="kr-roi-field">
            <span>ASSUMED REVIEW TIME REDUCTION</span>
            <strong>{timeReduction}%</strong>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={timeReduction}
              onChange={(event) => setTimeReduction(Number(event.target.value))}
            />
          </label>

          <label className="kr-roi-field">
            <span>ASSUMED EXPOSURE REDUCTION</span>
            <strong>{exposureReduction}%</strong>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={exposureReduction}
              onChange={(event) => setExposureReduction(Number(event.target.value))}
            />
          </label>

          <label className="kr-roi-field">
            <span>PLANNED PLAN</span>
            <select value={planChoice} onChange={(event) => setPlanChoice(event.target.value as PlanChoice)}>
              <option value="starter">Starter Shipper</option>
              <option value="growth">Growth Forwarder</option>
              <option value="enterprise">Enterprise Command</option>
            </select>
          </label>
        </div>

        <div className="kr-roi-results" aria-live="polite">
          <div><span>MANUAL REVIEW TIME AT CURRENT PACE</span><strong>{number(estimate.manualReviewHours)} hrs</strong></div>
          <div><span>HOURS RELEASED UNDER YOUR ASSUMPTION</span><strong>{number(estimate.hoursReleased)} hrs</strong></div>
          <div><span>MODELED LABOR VALUE</span><strong>{currency(estimate.laborValue)}</strong></div>
          <div><span>EXPOSURE ENTERED</span><strong>{currency(estimate.monthlyExposure)}</strong></div>
          <div><span>MODELED EXPOSURE REDUCTION</span><strong>{currency(estimate.exposureValue)}</strong></div>
          <div><span>PLANNED MONTHLY PLAN COST</span><strong>{planCost.complete ? currency(estimate.plannedPlanPrice) : "Base only"}</strong></div>
        </div>

        <div className="kr-roi-total">
          <div>
            <span className="kr-label">MODELED MONTHLY VALUE AFTER PLAN PRICE</span>
            <strong>{modeledNetValue}</strong>
            <small>{planCost.description}</small>
          </div>
          <p>Calculation only. Kyrqen does not guarantee that a review will prevent a hold, amendment, fee or delay. Confirm your figures against payroll records, carrier terms and audited pilot results.</p>
        </div>
      </section>

      <p className="kr-pricing-disclosure">Pricing is a planning preview, not a binding offer. Current Global Beta use is free. The pilot benchmark remains in progress, and no savings or accuracy claim is being made here.</p>
    </section>
  );
}
