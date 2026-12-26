"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { BillingMode } from "@/lib/billing/config";

type PricingVariant = "home" | "full";
type PlanKey = "starter" | "operations" | "brokerage_pro" | "enterprise_corridor";
type Estimate = {
  key: PlanKey;
  label: string;
  cost: number | null;
  explanation: string;
  effective: number | null;
};

const money = (value: number, digits = 0) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value);

const planOrder: PlanKey[] = ["starter", "operations", "brokerage_pro", "enterprise_corridor"];

function calculateEstimates(volume: number, annual: boolean): Estimate[] {
  const operationsBase = annual ? 249 : 299;
  const proBase = annual ? 749 : 899;
  const operationsOverage = Math.max(0, volume - 500) * 0.5;
  const proOverage = Math.max(0, volume - 2500) * 0.35;
  const enterpriseCost = Math.max(2500, volume * 0.15);

  const candidates: Estimate[] = [
    {
      key: "starter",
      label: "Starter",
      cost: volume <= 25 ? 0 : null,
      explanation: volume <= 25 ? "No monthly charge" : "Choose another plan above 25 packets",
      effective: volume <= 25 ? 0 : null
    },
    {
      key: "operations",
      label: "Operations",
      cost: operationsBase + operationsOverage,
      explanation: money(operationsBase) + " monthly fee" + (volume > 500 ? " plus " + (volume - 500).toLocaleString("en-US") + " extra packets at $0.50 each" : " with no extra packet charge"),
      effective: (operationsBase + operationsOverage) / volume
    },
    {
      key: "brokerage_pro",
      label: "Brokerage Pro",
      cost: proBase + proOverage,
      explanation: money(proBase) + " monthly fee" + (volume > 2500 ? " plus " + (volume - 2500).toLocaleString("en-US") + " extra packets at $0.35 each" : " with no extra packet charge"),
      effective: (proBase + proOverage) / volume
    },
    {
      key: "enterprise_corridor",
      label: "Enterprise",
      cost: volume >= 10000 ? enterpriseCost : null,
      explanation: volume >= 10000
        ? "$2,500 monthly minimum, with volume rates from $0.15 per packet"
        : "Custom review starts at 10,000 packets",
      effective: volume >= 10000 ? enterpriseCost / volume : null
    }
  ];

  return candidates.filter((candidate) => planOrder.includes(candidate.key));
}

const features = [
  { group: "PACKETS & PRICE", rows: [
    ["Packets each month", "25", "500", "2,500", "10,000+"],
    ["Extra packet price", "Not offered", "$0.50 each", "$0.35 each", "From $0.15 each"],
    ["Monthly price", "Always free", "$299 or $249 per month billed yearly", "$899 or $749 per month billed yearly", "From $2,500"]
  ]},
  { group: "TEAM ACCESS", rows: [
    ["Team members", "Up to 2", "Up to 10", "Unlimited", "Unlimited across branches"],
    ["Team roles", "Owner", "Owner, Admin, Operator", "Configurable roles", "Branch access"]
  ]},
  { group: "DOCUMENT CHECKS", rows: [
    ["Container number checks", "Included", "Included", "Included", "Included"],
    ["B/L, Invoice and Packing List checks", "Included", "Included", "Included", "Included"],
    ["PDF page and line references", "Included", "Included", "Included", "Included"],
    ["Shipment approval", "Operator review", "Manager sign-off", "Operator sign-off", "Configured sign-off"]
  ]},
  { group: "FILE HISTORY", rows: [
    ["File and audit history", "14 days", "1 year", "3 years", "5 to 7 years"]
  ]},
  { group: "EXPORTS & CONNECTIONS", rows: [
    ["CSV and JSON exports", "Not included", "Included", "Included", "Included"],
    ["REST API and webhooks", "Not included", "Not included", "After sign-off", "Custom setup"],
    ["TMS and ERP connections", "Not included", "Not included", "Lane templates", "CargoWise, Magaya, or custom ERP"],
    ["Single sign-on and support", "Not included", "Not included", "Not included", "SSO and dedicated support SLA"]
  ]}
];

const addOns = [
  {
    index: "01",
    title: "7-Year Compliance Archive",
    price: "+$149",
    cadence: "/ month",
    description: "Keep shipment files and review records available for up to seven years."
  },
  {
    index: "02",
    title: "Shipper Upload Portal",
    price: "+$199",
    cadence: "/ month",
    description: "Give shippers a secure link to upload corrected documents to your team."
  },
  {
    index: "03",
    title: "Custom TMS/ERP Setup",
    price: "$1,500",
    cadence: "one-time",
    description: "Connect Kyrqen to CargoWise, Magaya, or your existing TMS or ERP."
  }
];

const faqs = [
  {
    question: "What counts as one shipment packet?",
    answer: "One packet is a shipment folder containing a Bill of Lading, Commercial Invoice, Packing List and supporting files. We count the folder once, regardless of page count. The repeat-processing rule will be published before paid billing begins."
  },
  {
    question: "Will I be charged during Global Beta?",
    answer: "No. Global Beta is free, billing is turned off, and you do not need a credit card. The prices on this page are a preview of future plans. Kyrqen will share confirmed prices before paid plans launch."
  },
  {
    question: "Can I test the paid plans during Beta?",
    answer: "You can test the workflows currently available in Kyrqen for free. The plan cards show the future packet limits and features for each tier. Ask us about early-partner rates before paid plans launch."
  },
  {
    question: "Does Kyrqen approve or send shipments by itself?",
    answer: "An authorized operator reviews the source documents and approves the shipment. API and webhook actions run after that approval step."
  },
  {
    question: "How is our organization's data protected?",
    answer: "Sign-in checks, organization access rules and private file storage help protect your workspace. Kyrqen has not completed a third-party security audit or certification. Review the product before uploading customer documents."
  }
];

function planHref(plan: "operations" | "pro", annual: boolean) {
  return "/signup?plan=" + plan + "&billing=" + (annual ? "annual" : "monthly");
}

function PlanCard({
  plan,
  annual,
  billingMode,
  recommended,
  onEnterpriseInquiry
}: {
  plan: PlanKey;
  annual: boolean;
  billingMode: BillingMode;
  recommended: boolean;
  onEnterpriseInquiry: () => void;
}) {
  const data = {
    starter: {
      name: "Starter",
      eyebrow: "ALWAYS FREE",
      monthly: 0,
      annual: 0,
      description: "Solo brokers and teams testing Kyrqen on real shipment packets.",
      packets: "25 shipment packets per month",
      seats: "Up to 2 team members",
      features: [
        "Automatic ISO 6346 container number checks",
        "Weight and field checks across B/L, Invoice and Packing List",
        "Click a matched field to view its exact PDF page and line",
        "14-day file history"
      ],
      cta: "Start Free Now →",
      href: "/signup"
    },
    operations: {
      name: "Operations",
      eyebrow: "GROWING FREIGHT TEAMS",
      monthly: 299,
      annual: 249,
      description: "Growing freight teams replacing side-by-side PDF checks with one review workflow.",
      packets: "500 shipment packets per month",
      seats: "Up to 10 team members with Operator, Admin and Owner permissions",
      features: [
        "$0.50 per extra packet",
        "Manager sign-off before a shipment is approved",
        "Send correction emails to carriers and shippers in one click",
        "Export clean data to CSV or JSON",
        "1-year file and audit history"
      ],
      cta: "Try Free in Beta →",
      href: planHref("operations", annual)
    },
    brokerage_pro: {
      name: "Brokerage Pro",
      eyebrow: "HIGH-VOLUME BROKERAGES",
      monthly: 899,
      annual: 749,
      description: "Customs brokerages and NVOCCs handling high shipment volumes and API automation.",
      packets: "2,500 shipment packets per month",
      seats: "Unlimited team members at no extra seat cost",
      features: [
        "$0.35 per extra packet",
        "Set your own limits for weight differences",
        "REST API and webhooks after operator sign-off",
        "3-year file and audit history",
        "Priority setup and lane templates"
      ],
      cta: "Try Free in Beta →",
      href: planHref("pro", annual)
    },
    enterprise_corridor: {
      name: "Enterprise",
      eyebrow: "MULTI-BRANCH NETWORKS",
      monthly: 2500,
      annual: 2500,
      description: "Multi-branch 3PLs and supply chains handling 10,000 or more shipments each month.",
      packets: "10,000+ shipment packets per month",
      seats: "Unlimited team members across multiple branches",
      features: [
        "Volume rates from $0.15 per packet",
        "5 to 7 years of customs document history",
        "Custom CargoWise, Magaya, or ERP integration",
        "Single sign-on and a dedicated support SLA"
      ],
      cta: "Talk to Us →",
      href: "#enterprise-inquiry"
    }
  }[plan];

  const price = annual ? data.annual : data.monthly;
  const betaStatus = billingMode === "beta" ? "Free during Global Beta" : "Confirm current pricing before signup";
  const annualNote = plan === "starter"
    ? "Always free"
    : plan === "enterprise_corridor"
      ? betaStatus + " · custom quote after paid launch"
      : annual
        ? betaStatus + " · " + money(price) + " per month, billed yearly"
        : "or " + money(data.annual) + " / mo billed yearly · " + betaStatus;

  return (
    <article className={"pricing-plan-card" + (recommended ? " is-recommended" : "")}>
      <div className="pricing-plan-topline">
        <span className="pricing-plan-eyebrow">{data.eyebrow}</span>
        {plan === "operations" ? <span className="pricing-popular-badge">MOST POPULAR</span> : null}
      </div>
      <h3>{data.name}</h3>
      <p className="pricing-plan-description">
        <span className="pricing-plan-for">Who it&apos;s for</span>
        {data.description}
      </p>
      <div className="pricing-price-row">
        {plan === "enterprise_corridor" ? (
          <><span className="pricing-price-custom">Custom</span><span className="pricing-price-unit">from $2,500 / month</span></>
        ) : (
          <><span className="pricing-currency">$</span><strong key={`${plan}-${annual ? "annual" : "monthly"}`} className="pricing-price-value">{price.toLocaleString("en-US")}</strong><span className="pricing-price-unit">/ month</span></>
        )}
      </div>
      <p className="pricing-annual-note">{annualNote}</p>
      <div className="pricing-card-boundary">
        <strong>{data.packets}</strong>
        <span>{data.seats}</span>
      </div>
      <p className="pricing-card-includes-label">What&apos;s included</p>
      <ul className="pricing-feature-list">
        {data.features.map((feature) => <li key={feature}><span aria-hidden="true">✓</span>{feature}</li>)}
      </ul>
      {plan === "enterprise_corridor" ? (
        <button className="pricing-plan-cta" type="button" onClick={onEnterpriseInquiry}>{data.cta}</button>
      ) : (
        <Link className={"pricing-plan-cta" + (plan === "operations" ? " is-primary" : "")} href={data.href}>
          {data.cta}
        </Link>
      )}
      <p className="pricing-card-footnote">
        {plan === "starter" ? "No payment details required. Free during and after Beta." : "No charge during Beta. This card previews the future plan."}
      </p>
    </article>
  );
}

export default function PricingExperience({
  billingMode,
  variant = "full"
}: {
  billingMode: BillingMode;
  variant?: PricingVariant;
}) {
  const [annual, setAnnual] = useState(false);
  const [volume, setVolume] = useState(1500);
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const estimates = useMemo(() => calculateEstimates(volume, annual), [volume, annual]);
  const recommended = useMemo(
    () => estimates.filter((item) => item.cost !== null).sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity))[0],
    [estimates]
  );
  const showFull = variant === "full";

  function openEnterpriseInquiry() {
    setInquiryOpen(true);
  }

  useEffect(() => {
    if (!inquiryOpen) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setInquiryOpen(false);
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [inquiryOpen]);

  return (
    <section className={"pricing-experience" + (showFull ? " pricing-experience-full" : " pricing-experience-home")} id="pricing" aria-labelledby="pricing-heading">
      <div className="pricing-beta-banner">
        <div className="pricing-beta-banner-copy">
          <span className="pricing-beta-banner-badge">FREE GLOBAL BETA · NO PAYMENT REQUIRED</span>
          <h2 id="pricing-heading">Use Kyrqen completely free right now.</h2>
          <p>Billing is turned off during Global Beta. Create a free workspace, verify your email, and test all workflows currently available with real shipment packets. Ask us about early-partner rates before paid plans launch.</p>
        </div>
        <Link className="pricing-beta-banner-cta" href="/signup">Open Free Workspace <span aria-hidden="true">→</span></Link>
      </div>

      <div className="pricing-section-heading pricing-plans-heading">
        <div>
          <div className="pricing-kicker"><span /> FUTURE PLAN PRICES</div>
          <h2>Simple plans with clear prices.</h2>
        </div>
        <p>Compare packet limits, team sizes and tools for each future tier. Your current Global Beta access stays free.</p>
      </div>

      <div className="pricing-mode-bar">
        <div className="pricing-mode-copy">
          <span className="pricing-mode-status">FUTURE PRICING PREVIEW</span>
          <span>Switch between monthly and yearly rates. No payment is collected during Global Beta.</span>
        </div>
        <div className="pricing-cycle-toggle" role="group" aria-label="Future pricing interval">
          <button type="button" className={!annual ? "is-selected" : ""} aria-pressed={!annual} onClick={() => setAnnual(false)}>Monthly</button>
          <button type="button" className={annual ? "is-selected" : ""} aria-pressed={annual} onClick={() => setAnnual(true)}>Annual <span>Save 17%</span></button>
        </div>
      </div>

      <div className="pricing-card-grid">
        {planOrder.map((plan) => (
          <PlanCard
            key={plan}
            plan={plan}
            annual={annual}
            billingMode={billingMode}
            recommended={recommended?.key === plan}
            onEnterpriseInquiry={openEnterpriseInquiry}
          />
        ))}
      </div>

      <p className="pricing-beta-disclosure">All plans are free to test during Global Beta with no credit card required. Future paid pricing shown above is a preview for planning.</p>

      <div className="pricing-estimator" id="pricing-estimator">
        <div className="pricing-estimator-copy">
          <div className="pricing-kicker">MONTHLY VOLUME ESTIMATE</div>
          <h3>Estimate the plan for your shipment volume.</h3>
          <p>Move the slider to compare future plan rates at your monthly packet volume. Your Global Beta access remains free.</p>
        </div>
        <div className="pricing-estimator-panel">
          <div className="pricing-volume-heading">
            <label htmlFor="pricing-volume">How many shipment packets do you process per month?</label>
            <output htmlFor="pricing-volume">{volume.toLocaleString("en-US")}</output>
          </div>
          <input
            id="pricing-volume"
            className="pricing-volume-slider"
            type="range"
            min={10}
            max={15000}
            step={1}
            value={volume}
            onChange={(event) => setVolume(Number(event.target.value))}
          />
          <div className="pricing-range-labels"><span>10 packets</span><span>15,000 packets</span></div>
          {recommended ? (
            <div className="pricing-recommendation" aria-live="polite">
              <div className="pricing-recommendation-top"><span>Best-fit plan</span><span className="pricing-recommendation-plan">{recommended.label}</span></div>
              <div className="pricing-recommendation-total"><span>Estimated monthly total</span><div className="pricing-recommendation-value">{money(recommended.cost ?? 0, 2)}<small>/ month</small></div></div>
              <div className="pricing-estimate-breakdown">{recommended.explanation}</div>
              <div className="pricing-effective-cost">
                <span>Cost per shipment packet</span>
                <strong>{recommended.effective === 0 ? "$0.00" : money(recommended.effective ?? 0, 2)} <small>/ packet</small></strong>
              </div>
            </div>
          ) : null}
          <div className="pricing-estimate-alternatives">
            {estimates.filter((item) => item.cost !== null && item.key !== recommended?.key).map((item) => (
              <div key={item.key}><span>{item.label}</span><strong>{money(item.cost ?? 0, 2)} / mo</strong></div>
            ))}
          </div>
          <p className="pricing-estimator-note">This estimate uses future plan prices. Your Global Beta access remains free.</p>
        </div>
      </div>

      <div className="pricing-addons">
        <div className="pricing-subsection-heading">
          <div className="pricing-kicker">OPTIONAL ADD ONS</div>
          <h3>Extra tools for specific needs.</h3>
          <p>These optional services are future paid add ons.</p>
        </div>
        <div className="pricing-addon-grid">
          {addOns.map((addon) => (
            <article className="pricing-addon-card" key={addon.index}>
              <span className="pricing-addon-index">OPTIONAL EXTRA {addon.index}</span>
              <h4>{addon.title}</h4>
              <p>{addon.description}</p>
              <div className="pricing-addon-price"><strong>{addon.price}</strong><span>{addon.cadence}</span></div>
              <span className="pricing-addon-status">FUTURE ADD ON PREVIEW</span>
            </article>
          ))}
        </div>
      </div>

      {showFull ? (
        <>
          <div className="pricing-comparison" id="pricing-comparison">
            <div className="pricing-subsection-heading">
              <div className="pricing-kicker">PLAN COMPARISON</div>
              <h3>Compare what each plan includes.</h3>
              <p>These rows show the planned features and limits for each paid tier. Global Beta access remains free.</p>
            </div>
            <div className="pricing-table-scroll" role="region" aria-label="Pricing plan comparison table" tabIndex={0}>
              <table className="pricing-feature-table">
                <thead><tr><th scope="col">CAPABILITY</th><th scope="col">STARTER</th><th scope="col">OPERATIONS</th><th scope="col">BROKERAGE PRO</th><th scope="col">ENTERPRISE</th></tr></thead>
                <tbody>
                  {features.map((group) => (
                    <FragmentRows key={group.group} group={group} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pricing-faq" id="pricing-faq">
            <div className="pricing-subsection-heading">
              <div className="pricing-kicker">COMMON QUESTIONS</div>
              <h3>Good to know before you start.</h3>
              <p>Clear answers about Global Beta, future prices and shipment reviews.</p>
            </div>
            <div className="pricing-faq-list">
              {faqs.map((faq, index) => (
                <details className="pricing-faq-item" key={faq.question} open={index === 0}>
                  <summary><span className="pricing-faq-number">0{index + 1}</span><span>{faq.question}</span><i aria-hidden="true">+</i></summary>
                  <p>{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </>
      ) : null}

      <div className="pricing-enterprise-callout">
        <div><span className="pricing-kicker">ENTERPRISE</span><h3>Handling 10,000 or more packets each month?</h3><p>Talk through your branches, file history needs and CargoWise, Magaya or ERP connections.</p></div>
        <button type="button" onClick={openEnterpriseInquiry}>Talk to Us →</button>
      </div>

      {inquiryOpen ? (
        <div className="pricing-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setInquiryOpen(false); }}>
          <section className="pricing-modal" role="dialog" aria-modal="true" aria-labelledby="pricing-modal-title">
            <button className="pricing-modal-close" type="button" onClick={() => setInquiryOpen(false)} aria-label="Close enterprise inquiry">×</button>
            <div className="pricing-kicker">KYRQEN / ENTERPRISE</div>
            <h3 id="pricing-modal-title">Talk to us about your operation.</h3>
            <p>Share your shipment volume, branches and the systems you want to connect. This request does not start a paid plan.</p>
            <div className="pricing-modal-summary">
               <span>Starting price preview</span><strong>From $2,500 / month</strong>
               <span>Monthly volume</span><strong>10,000+ packets</strong>
               <span>Next step</span><strong>Free enterprise beta intake</strong>
             </div>
            <Link className="pricing-plan-cta is-primary" href="/signup?plan=enterprise_corridor" onClick={() => setInquiryOpen(false)}>Open Free Workspace →</Link>
          </section>
        </div>
      ) : null}
    </section>
  );
}

function FragmentRows({ group }: { group: { group: string; rows: string[][] } }) {
  return (
    <>
      <tr className="pricing-feature-group"><th colSpan={5} scope="rowgroup">{group.group}</th></tr>
      {group.rows.map((row) => (
        <tr key={row[0]}><th scope="row">{row[0]}</th>{row.slice(1).map((value, index) => <td key={index}>{value}</td>)}</tr>
      ))}
    </>
  );
}
