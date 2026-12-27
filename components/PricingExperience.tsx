import Link from "next/link";
import type { BillingMode } from "@/lib/billing/config";

type Plan = {
  name: string;
  label: string;
  monthly: string;
  annual: string;
  volume: string;
  team: string;
  audience: string;
  features: string[];
  note?: string;
};

const plans: Plan[] = [
  {
    name: "Shipper Self-Check",
    label: "ALWAYS FREE",
    monthly: "$0",
    annual: "$0",
    volume: "No packet fee",
    team: "Shipper-owned access",
    audience: "Shippers checking their own documents before sending them to a forwarder.",
    features: [
      "Self-check link for source documents",
      "Red / Amber / Green Trust Passport with visible reasons",
      "Share a source-linked review packet with your forwarder"
    ],
    note: "Self-check links and the Trust Passport are planned modules; current Beta workflows remain free to test."
  },
  {
    name: "Forwarder Growth",
    label: "SMALL OPERATIONS TEAMS",
    monthly: "$129",
    annual: "$109",
    volume: "Up to 200 packets / month",
    team: "Up to 5 team members",
    audience: "Small forwarders building a consistent review process across daily shipments.",
    features: [
      "Red / Amber / Green packet review signals",
      "One-click correction email drafts in multiple languages",
      "Mistake Memory for recurring supplier issues"
    ]
  },
  {
    name: "Operations",
    label: "GROWING TEAMS",
    monthly: "$299",
    annual: "$249",
    volume: "Up to 600 packets / month",
    team: "Up to 15 team members",
    audience: "Teams that need a clear hand-off between document review and manager approval.",
    features: [
      "Manager Sign-Off Lock",
      "Bank Switch Alarm for changed supplier payment details",
      "Cost Clock alerts for configured shipment deadlines",
      "CSV / JSON export"
    ]
  },
  {
    name: "Brokerage Pro",
    label: "HIGH-VOLUME BROKERS & NVOCCS",
    monthly: "$899",
    annual: "$749",
    volume: "Up to 2,500 packets / month",
    team: "Unlimited team members",
    audience: "High-volume brokerages that need configurable controls and system connections.",
    features: [
      "REST API and webhooks",
      "Custom validation tolerances",
      "Configurable review and sign-off controls"
    ]
  },
  {
    name: "Enterprise",
    label: "MULTI-BRANCH NETWORKS",
    monthly: "Custom",
    annual: "Custom",
    volume: "10,000+ packets / month",
    team: "Unlimited seats across branches",
    audience: "Large forwarders and 3PLs with multi-branch governance requirements.",
    features: [
      "Custom CargoWise / Magaya integration scope",
      "5–7 year compliance archive option",
      "Custom onboarding and operational controls"
    ]
  }
];

export default function PricingExperience({ billingMode }: { billingMode: BillingMode }) {
  const betaMessage = billingMode === "beta"
    ? "Global Beta is free to use today. No credit card, billing setup or payment is required."
    : "Contact Kyrqen before selecting a plan. Published plan limits and payment terms will be confirmed before purchase.";

  return (
    <section className="kr-pricing-section" aria-labelledby="kr-pricing-heading">
      <div className="kr-pricing-beta">
        <div>
          <span className="kr-label">GLOBAL BETA · NO BILLING</span>
          <h2 id="kr-pricing-heading">Test the workflows that exist today. Pay nothing during Beta.</h2>
          <p>{betaMessage} The plan cards below are a preview of the intended product tiers, not a statement that every listed module is already live.</p>
        </div>
        <Link className="kr-button kr-button-primary" href="/signup">Start a free workspace <span aria-hidden="true">→</span></Link>
      </div>

      <div className="kr-pricing-heading">
        <div><span className="kr-label">FUTURE PLAN PREVIEW</span><h3>Clear plans. No surprise jump.</h3></div>
        <p>Annual prices are monthly equivalents billed yearly. Final paid-plan terms will be confirmed before launch.</p>
      </div>

      <div className="kr-pricing-grid">
        {plans.map((plan, index) => (
          <article className={"kr-plan-card" + (index === 2 ? " is-featured" : "")} key={plan.name}>
            <div className="kr-plan-top"><span>{plan.label}</span>{index === 2 ? <span className="kr-plan-featured">POPULAR OPTION</span> : null}</div>
            <h4>{plan.name}</h4>
            <p className="kr-plan-audience">{plan.audience}</p>
            <div className="kr-plan-price">
              {plan.monthly === "Custom"
                ? <strong>Custom</strong>
                : <><strong>{plan.monthly}</strong><span>/ month</span></>}
            </div>
            {plan.monthly !== "Custom" ? <p className="kr-plan-annual">or {plan.annual} / month billed yearly</p> : <p className="kr-plan-annual">Quoted to scope</p>}
            <div className="kr-plan-limits"><strong>{plan.volume}</strong><span>{plan.team}</span></div>
            <span className="kr-label">INTENDED PLAN FEATURES</span>
            <ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
            {plan.note ? <p className="kr-plan-note">{plan.note}</p> : <p className="kr-plan-note">Future plan module · Not all features are live in Beta.</p>}
            <Link className="kr-plan-cta" href={plan.monthly === "Custom" ? "/contact" : "/signup"}>
              {plan.monthly === "Custom" ? "Discuss an enterprise pilot" : "Try current Beta for free"} <span aria-hidden="true">→</span>
            </Link>
          </article>
        ))}
      </div>
      <p className="kr-pricing-disclosure">Pricing shown is a planning preview, not a binding offer. Kyrqen does not collect payment during Global Beta. Existing Beta workspaces are not automatically moved to a paid plan.</p>
    </section>
  );
}
