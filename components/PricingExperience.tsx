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
      label: "Starter / Sandbox",
      cost: volume <= 25 ? 0 : null,
      explanation: volume <= 25 ? "25 packets included · no monthly charge" : "Not available above 25 packets",
      effective: volume <= 25 ? 0 : null
    },
    {
      key: "operations",
      label: "Operations",
      cost: operationsBase + operationsOverage,
      explanation: money(operationsBase) + " base + " + (volume > 500 ? (volume - 500).toLocaleString("en-US") + " × $0.50 overage" : "no packet overage"),
      effective: (operationsBase + operationsOverage) / volume
    },
    {
      key: "brokerage_pro",
      label: "Brokerage Pro",
      cost: proBase + proOverage,
      explanation: money(proBase) + " base + " + (volume > 2500 ? (volume - 2500).toLocaleString("en-US") + " × $0.35 overage" : "no packet overage"),
      effective: (proBase + proOverage) / volume
    },
    {
      key: "enterprise_corridor",
      label: "Enterprise Corridor",
      cost: volume >= 10000 ? enterpriseCost : null,
      explanation: volume >= 10000
        ? "$2,500 minimum compared with an indicative $0.15 / packet volume-rate floor; final quote required"
        : "Custom review starts at 10,000 packets",
      effective: volume >= 10000 ? enterpriseCost / volume : null
    }
  ];

  return candidates.filter((candidate) => planOrder.includes(candidate.key));
}

const features = [
  { group: "VOLUME & OVERAGES", rows: [
    ["Monthly packet allowance", "25", "500", "2,500", "10,000+"],
    ["Additional packet rate", "Not offered", "$0.50", "$0.35", "Custom quote; rates may reach $0.15"],
    ["Billing basis", "Free beta", "Per packet", "Per packet", "Custom volume agreement"]
  ]},
  { group: "TEAM & ROLE GATES", rows: [
    ["Workspace operators", "Up to 2", "Up to 10", "Unlimited", "Unlimited"],
    ["Role controls", "Workspace owner", "Owner / Admin / Operations", "Configurable access", "Multi-branch controls"]
  ]},
  { group: "VERIFICATION & EVIDENCE", rows: [
    ["Deterministic ISO 6346 checks", "Included", "Included", "Included", "Included"],
    ["B/L, invoice & packing-list checks", "Included", "Included", "Included", "Included"],
    ["Page / line source evidence", "Included", "Included", "Included", "Included"],
    ["Human approval before commit", "Core workflow", "Operator sign-off", "Operator sign-off", "Configured governance"]
  ]},
  { group: "RETENTION & SECURITY", rows: [
    ["Document / audit retention target", "14 days", "1 year", "3 years", "5–7 years, contract-scoped"],
    ["Organization isolation", "Membership + RLS", "Membership + RLS", "Membership + RLS", "Multi-branch RLS boundaries"],
    ["Security review", "Customer review", "Customer review", "Customer review", "Procurement + architecture review"]
  ]},
  { group: "EXPORTS & INTEGRATIONS", rows: [
    ["Structured JSON / CSV export", "—", "Included", "Included", "Included / scoped"],
    ["Webhook / REST API", "—", "—", "After human approval", "Custom integration scope"],
    ["TMS / ERP engineering", "—", "—", "Template setup", "CargoWise / Magaya / SAP / Oracle scope"],
    ["SSO / SAML & dedicated SLA", "—", "—", "—", "Contract scope"]
  ]}
];

const addOns = [
  {
    index: "01",
    title: "7-Year Customs Compliance Vault",
    price: "+$149",
    cadence: "/ month",
    description: "Extended archive policy for RMCD, Singapore Customs, CBP and EU audit windows, subject to storage and legal-retention configuration."
  },
  {
    index: "02",
    title: "Counterparty Correction Portal",
    price: "+$199",
    cadence: "/ month",
    description: "Branded, secure upload links for shippers and agents to submit amended invoices into an operator review queue."
  },
  {
    index: "03",
    title: "Custom TMS / ERP Connector Setup",
    price: "$1,500",
    cadence: "one-time",
    description: "Scoped field mapping and webhook integration for CargoWise, Magaya or an internal TMS / ERP."
  }
];

const faqs = [
  {
    question: "What counts as one shipment packet?",
    answer: "One shipment folder containing a Bill of Lading, Commercial Invoice, Packing List and supporting documents. The packet is counted once, regardless of page count. Reprocessing the same packet should be governed by the published usage policy before billing is enabled."
  },
  {
    question: "Do you charge per user seat?",
    answer: "The proposed paid plans are packet-aligned rather than priced per individual seat. Operations includes up to 10 operators; Brokerage Pro and Enterprise include unlimited operators. Role permissions still apply, and the published limits are not enforced during the free Global Beta."
  },
  {
    question: "How does the Free Global Beta work for early partners?",
    answer: "Early partners can evaluate the current workflows without a credit card. Paid-plan previews and proposed founding-partner terms are not a binding price lock; any transition pricing and eligibility must be confirmed in writing before a paid agreement begins."
  },
  {
    question: "Does Kyrqen auto-commit data to our ERP?",
    answer: "No. Extraction and reconciliation remain pending drafts until an authorized human operator reviews the source evidence and approves the commit. A webhook or API integration must be configured to run after that approval boundary."
  },
  {
    question: "How is our organization's data isolated?",
    answer: "The current application uses authenticated access, organization-membership checks, PostgreSQL Row-Level Security and private storage controls. These safeguards are not a certification or a substitute for your procurement review. Customers should perform their own security, privacy and legal assessment before uploading production documents."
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
      name: "Starter / Sandbox",
      eyebrow: "EVALUATE THE WORKFLOW",
      monthly: 0,
      annual: 0,
      unit: "Free",
      description: "For individual brokers, analysts and teams evaluating deterministic freight verification.",
      packets: "25 verified packets / month",
      seats: "Up to 2 workspace members",
      features: [
        "Deterministic ISO 6346 check-digit validation",
        "B/L, invoice & packing-list variance checks",
        "Page / line source evidence inspector",
        "14-day retention target"
      ],
      cta: "Start free workspace ↗",
      href: "/signup"
    },
    operations: {
      name: "Operations",
      eyebrow: "GROWING FREIGHT OPERATIONS",
      monthly: 299,
      annual: 249,
      unit: "per month",
      description: "For forwarders replacing manual dual-screen PDF checking across a growing operations team.",
      packets: "500 verified packets / month included",
      seats: "Up to 10 workspace operators",
      features: [
        "$0.50 per additional packet",
        "Owner, Admin and Operations role gates",
        "Human Approval Gate + operator sign-off log",
        "Carrier & Shipper discrepancy notices",
        "JSON / CSV export",
        "1-year retention target"
      ],
      cta: billingMode === "beta" ? "Lock in Founding Partner Access ↗" : "Start Operations Plan ↗",
      href: planHref("operations", annual)
    },
    brokerage_pro: {
      name: "Brokerage Pro",
      eyebrow: "HIGH-VOLUME BROKERAGES",
      monthly: 899,
      annual: 749,
      unit: "per month",
      description: "For customs brokerages and NVOCCs that need more volume, configurable controls and API workflows.",
      packets: "2,500 verified packets / month included",
      seats: "Unlimited workspace operators",
      features: [
        "$0.35 per additional packet",
        "Configurable discrepancy thresholds",
        "Webhook & REST API after human approval",
        "3-year retention target",
        "Priority onboarding & lane templates"
      ],
      cta: billingMode === "beta" ? "Request Founding Pro Access ↗" : "Start Brokerage Pro ↗",
      href: planHref("pro", annual)
    },
    enterprise_corridor: {
      name: "Enterprise Corridor",
      eyebrow: "MULTI-BRANCH OPERATIONS",
      monthly: 2500,
      annual: 2500,
      unit: "starting per month",
      description: "For regional 3PLs, multi-branch forwarders and enterprise supply chains processing 10,000+ shipments monthly.",
      packets: "10,000+ packets / month · custom tiers",
      seats: "Unlimited operators across branches",
      features: [
        "Custom volume rates, potentially down to $0.15 / packet",
        "Multi-branch organization workspaces",
        "5–7 year retention target, contract-scoped",
        "Custom TMS / ERP integration engineering",
        "SSO / SAML and dedicated SLA scope"
      ],
      cta: "Book Architecture Review ↗",
      href: "#enterprise-inquiry"
    }
  }[plan];

  const price = annual ? data.annual : data.monthly;
  const isPaidPlan = plan !== "starter";
  const annualNote = annual && isPaidPlan && plan !== "enterprise_corridor"
    ? "Billed annually · " + money(price * 12) + " / year"
    : plan === "enterprise_corridor"
      ? "Custom contract · final volume quote"
      : "No credit card required";

  return (
    <article className={"pricing-plan-card" + (recommended ? " is-recommended" : "")}>
      <div className="pricing-plan-topline">
        <span className="pricing-plan-eyebrow">{data.eyebrow}</span>
        {plan === "operations" ? <span className="pricing-popular-badge">MOST POPULAR</span> : null}
      </div>
      <h3>{data.name}</h3>
      <p className="pricing-plan-description">{data.description}</p>
      <div className="pricing-price-row">
        {plan === "enterprise_corridor" ? (
          <><span className="pricing-price-custom">Custom</span><span className="pricing-price-unit">starting at $2,500 / mo</span></>
        ) : (
          <><span className="pricing-currency">$</span><strong key={`${plan}-${annual ? "annual" : "monthly"}`} className="pricing-price-value">{price.toLocaleString("en-US")}</strong><span className="pricing-price-unit">/ mo</span></>
        )}
      </div>
      {plan === "operations" || plan === "brokerage_pro" ? (
        <p className="pricing-annual-note">{annual ? annualNote : "or " + money(data.annual) + " / mo billed annually · save 17%"}</p>
      ) : (
        <p className="pricing-annual-note">{annualNote}</p>
      )}
      <div className="pricing-card-boundary">
        <strong>{data.packets}</strong>
        <span>{data.seats}</span>
      </div>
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
      {isPaidPlan ? <p className="pricing-card-footnote">Paid launch specification · not activated during Global Beta.</p> : <p className="pricing-card-footnote">Global Beta · proposed Starter plan limits.</p>}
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
      <div className="pricing-section-heading">
        <div>
          <div className="pricing-kicker"><span /> PER-PACKET COMMERCIAL MODEL</div>
          <h2 id="pricing-heading">Price the shipment.<br /><span>Not the people reviewing it.</span></h2>
        </div>
        <p>One packet moves between operators, reviewers and managers. Kyrqen&apos;s proposed production plans align the commercial unit to the shipment packet—not a penalty for adding another reviewer.</p>
      </div>

      <div className="pricing-mode-bar">
        <div className="pricing-mode-copy">
          <span className="pricing-mode-status">GLOBAL BETA · BILLING DISABLED</span>
          <span>Plan pricing is a production preview. No payment is collected in beta.</span>
        </div>
        <div className="pricing-cycle-toggle" role="group" aria-label="Billing interval">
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

      {billingMode === "beta" ? (
        <p className="pricing-beta-disclosure">Early partners can test current workflows without a card. Founding-partner pricing is subject to eligibility and written confirmation. Paid-plan allowances, retention schedules and integrations shown here are proposed launch scope, not enabled beta entitlements.</p>
      ) : (
        <p className="pricing-beta-disclosure">Live display mode selected. These plan links start account onboarding; Stripe collection must remain separately gated until Checkout, price IDs, signed webhooks and subscription lifecycle handling are deployed and verified.</p>
      )}

      <div className="pricing-value-anchor">
        <div>
          <span>LOSS-AVERSION ANCHOR / PLANNING ASSUMPTION</span>
          <strong>$450–$1,200+</strong>
          <p>Illustrative event-cost range supplied for this pricing model, not a verified industry benchmark. Validate amendment and hold costs with your own finance records.</p>
        </div>
        <div className="pricing-value-anchor-ratio">
          <strong>1.5×–4.0×</strong>
          <span>the $299 Operations monthly fee at the illustrative range above.</span>
          <small>This is price arithmetic only. Kyrqen does not guarantee that a hold or amendment will be prevented or that any cost becomes savings.</small>
        </div>
      </div>

      <div className="pricing-estimator" id="pricing-estimator">
        <div className="pricing-estimator-copy">
          <div className="pricing-kicker">VOLUME INTELLIGENCE / 01</div>
          <h3>Find your exact plan &amp; effective per-packet cost.</h3>
          <p>Compare the published base prices and stated overage rates against your monthly shipment volume. Enterprise is shown only from its stated 10,000-packet starting threshold.</p>
        </div>
        <div className="pricing-estimator-panel">
          <div className="pricing-volume-heading">
            <label htmlFor="pricing-volume">Monthly shipment packets</label>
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
              <div className="pricing-recommendation-top"><span>LOWEST MODELED MONTHLY COST</span><span className="pricing-recommendation-plan">{recommended.label}</span></div>
              <div className="pricing-recommendation-value">{money(recommended.cost ?? 0, 2)}<small>/ month</small></div>
              <div className="pricing-estimate-breakdown">{recommended.explanation}</div>
              <div className="pricing-effective-cost">
                <span>Effective cost per packet</span>
                <strong>{recommended.effective === 0 ? "$0.00" : money(recommended.effective ?? 0, 2)} <small>/ packet</small></strong>
              </div>
            </div>
          ) : null}
          <div className="pricing-estimate-alternatives">
            {estimates.filter((item) => item.cost !== null && item.key !== recommended?.key).map((item) => (
              <div key={item.key}><span>{item.label}</span><strong>{money(item.cost ?? 0, 2)} / mo</strong></div>
            ))}
          </div>
          <p className="pricing-estimator-note">Modeled estimate only. Annual figures use the stated monthly equivalent; enterprise uses a $2,500 minimum and an indicative $0.15 unit-rate floor. Taxes, negotiated terms, implementation and any unlisted charges are excluded. Final enterprise pricing requires a quote.</p>
        </div>
      </div>

      <div className="pricing-addons">
        <div className="pricing-subsection-heading">
          <div className="pricing-kicker">OPERATIONAL EXTENSIONS / 02</div>
          <h3>Extend the operating boundary.</h3>
          <p>Optional services for longer archive windows, counterparties and systems integration.</p>
        </div>
        <div className="pricing-addon-grid">
          {addOns.map((addon) => (
            <article className="pricing-addon-card" key={addon.index}>
              <span className="pricing-addon-index">{addon.index} / EXTENSION</span>
              <h4>{addon.title}</h4>
              <p>{addon.description}</p>
              <div className="pricing-addon-price"><strong>{addon.price}</strong><span>{addon.cadence}</span></div>
              <span className="pricing-addon-status">SCOPED FOR PAID LAUNCH</span>
            </article>
          ))}
        </div>
      </div>

      {showFull ? (
        <>
          <div className="pricing-comparison" id="pricing-comparison">
            <div className="pricing-subsection-heading">
              <div className="pricing-kicker">PLAN ARCHITECTURE / 03</div>
              <h3>Compare the operating envelope.</h3>
              <p>Feature availability below is the proposed commercial scope. Paid entitlements will only be activated after the relevant controls and retention policies are implemented and verified.</p>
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
            <p className="pricing-table-note">“Included” describes the target plan scope, not a representation that every paid-only control is currently enabled in the free Global Beta.</p>
          </div>

          <div className="pricing-faq" id="pricing-faq">
            <div className="pricing-subsection-heading">
              <div className="pricing-kicker">BUYER QUESTIONS / 04</div>
              <h3>Details before the first packet.</h3>
              <p>Plain-language answers on counting, access, approvals and security boundaries.</p>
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
        <div><span className="pricing-kicker">MULTI-BRANCH / HIGH-ASSURANCE</span><h3>Moving ten thousand packets or more?</h3><p>Scope the corridors, retention window, identity controls, data boundaries and TMS / ERP requirements with an architecture review.</p></div>
        <button type="button" onClick={openEnterpriseInquiry}>Book Architecture Review ↗</button>
      </div>

      {inquiryOpen ? (
        <div className="pricing-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setInquiryOpen(false); }}>
          <section className="pricing-modal" role="dialog" aria-modal="true" aria-labelledby="pricing-modal-title">
            <button className="pricing-modal-close" type="button" onClick={() => setInquiryOpen(false)} aria-label="Close enterprise inquiry">×</button>
            <div className="pricing-kicker">KYRQEN / ENTERPRISE CORRIDOR</div>
            <h3 id="pricing-modal-title">Architecture review request</h3>
            <p>Enterprise scope is shaped around shipment volume, trade lanes, branch structure, retention obligations and integration boundaries. No contract or paid subscription is created by this request.</p>
            <div className="pricing-modal-summary">
              <span>Starting reference</span><strong>$2,500 / month</strong>
              <span>Volume guide</span><strong>10,000+ packets / month</strong>
              <span>Next step</span><strong>Authenticated workspace intake</strong>
            </div>
            <Link className="pricing-plan-cta is-primary" href="/signup?plan=enterprise_corridor" onClick={() => setInquiryOpen(false)}>Continue to enterprise beta intake ↗</Link>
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
