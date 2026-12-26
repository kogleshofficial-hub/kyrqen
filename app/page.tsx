import type { Metadata } from "next";
import Link from "next/link";
import "./landing.css";
import "./landing-enhancements.css";
import "./landing-executive.css";
import HeroPacketPreview, { InteractiveDemoLink } from "@/components/HeroPacketPreview";
import MarketingMotion from "@/components/MarketingMotion";
import MarketingCommandPalette from "@/components/MarketingCommandPalette";
import MarketingProofModules from "@/components/MarketingProofModules";
import OperationalImpactBar from "@/components/OperationalImpactBar";
import TradeCorridorBackdrop from "@/components/TradeCorridorBackdrop";
import TradeRiskMarginCalculator from "@/components/TradeRiskMarginCalculator";
import ExecutiveComparisonMatrix from "@/components/ExecutiveComparisonMatrix";

export const metadata: Metadata = {
  title: "Deterministic Freight Document Verification & Operational Review",
  description: "Kyrqen helps freight forwarders, customs brokers and trade operations teams review Bills of Lading, Commercial Invoices and Packing Lists with freight-specific checks, source evidence and authorized human approval.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "https://kyrqenpro.vercel.app/",
    siteName: "Kyrqen",
    title: "Kyrqen — Freight Document Verification",
    description: "Review freight-document discrepancies with deterministic checks, source references where available, and a human approval gate before shipment records are committed."
  },
  twitter: {
    card: "summary",
    title: "Kyrqen — Freight Document Verification",
    description: "Freight-specific document checks, source references and human approval before shipment commit."
  }
};

const workflow = [
  {
    number: "01",
    label: "RECEIVE THE PACKET",
    title: "Bring the source records together.",
    description: "Collect Bills of Lading, Commercial Invoices, Packing Lists, Consignment Notes and supporting records inside an organization workspace."
  },
  {
    number: "02",
    label: "BUILD A REVIEWABLE DRAFT",
    title: "Keep each matched value accountable.",
    description: "Local parsing and deterministic freight rules organize fields for comparison. Optional AI-assisted candidates remain suggestions. Page and line references are retained for locally matched evidence when available."
  },
  {
    number: "03",
    label: "RESOLVE BEFORE COMMIT",
    title: "Make the decision explicit.",
    description: "Surface ISO 6346 check-digit errors and cross-document variances. An authorized operator verifies the original source and approves the record before shipment creation."
  }
];

const governance = [
  {
    number: "A",
    label: "IDENTITY",
    title: "Authenticated organization access",
    detail: "Users sign in through Supabase Auth. Workspace access is governed by organization membership and role checks."
  },
  {
    number: "B",
    label: "DATABASE",
    title: "PostgreSQL Row-Level Security",
    detail: "RLS policies provide database-level tenant boundaries for organization-scoped records."
  },
  {
    number: "C",
    label: "DOCUMENTS",
    title: "Private document storage",
    detail: "Uploaded source PDFs are held in private Supabase Storage and downloaded through authenticated, short-lived access."
  },
  {
    number: "D",
    label: "APPROVAL",
    title: "Transactional review gate",
    detail: "Approval rechecks required fields and ISO 6346 container check digits at the database boundary before creating or linking a shipment."
  }
];

export default function HomePage() {
  return (
    <main className="marketing-shell">
      <MarketingMotion />

      <header className="site-header container">
        <Link className="wordmark" href="/" aria-label="Kyrqen home">
          <span className="brand-symbol">K</span>
          <span className="wordmark-copy">
            <strong>kyrqen</strong>
            <small><i aria-hidden="true" /> DETERMINISTIC ENGINE</small>
          </span>
        </Link>
        <span className="engine-online-pill"><i aria-hidden="true" /> DETERMINISTIC ENGINE · LOCAL VALIDATION READY</span>
        <nav className="site-nav" aria-label="Main navigation">
          <a href="#interactive-demo">Live X-Ray</a>
          <a href="#iso-6346-tester">ISO 6346</a>
          <a href="#roi-calculator">ROI Model</a>
          <a href="#governance">Governance</a>
          <a href="#security">Security</a>
        </nav>
        <div className="header-actions">
          <MarketingCommandPalette />
          <Link className="button button-quiet" href="/login">Sign in</Link>
          <Link className="button button-primary header-workspace-cta" href="/signup">Open Free Workspace <span aria-hidden="true">↗</span></Link>
        </div>
      </header>

      <section className="hero container" aria-labelledby="landing-title">
        <TradeCorridorBackdrop />
        <div className="hero-copy">
          <div className="beta-badge">
            <span className="beta-badge-dot" />
            <span>FREE BETA</span>
            <i aria-hidden="true">·</i>
            <span>DETERMINISTIC FREIGHT DOCUMENT &amp; RISK REVIEW</span>
          </div>
          <div className="eyebrow"><span className="status-dot" /> DETERMINISTIC FREIGHT DOCUMENT REVIEW</div>
          <h1 id="landing-title">Catch freight packet errors <span>before a single container sails.</span></h1>
          <p className="hero-lede">
            Kyrqen cross-checks Bills of Lading, Commercial Invoices and Packing Lists line-by-line, surfacing
            ISO 6346 check-digit mismatches and weight variances before your team commits a shipment.
            Source references remain attached where local evidence can be matched; an authorized operator
            retains control of the final decision.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary button-large" href="/signup">Open a free beta workspace <span aria-hidden="true">↗</span></Link>
            <InteractiveDemoLink />
          </div>
          <div className="hero-trust-notes hero-telemetry-strip">
            <span><b className="telemetry">MSKU9048215</b> · sample check-digit mismatch</span>
            <span><b className="telemetry">+120 KG / 0.65%</b> · sample weight variance</span>
            <span>Page / line source evidence where matched</span>
            <span>Human approval before shipment commit</span>
          </div>
          <p className="hero-footnote">
            Validation signals do not establish equipment identity, legal compliance or customs clearance.
            Operators must verify values against the original source documents.
          </p>
        </div>

        <HeroPacketPreview />
      </section>

      <div className="container"><OperationalImpactBar /></div>

      <section className="trust-strip container" id="platform" aria-label="Kyrqen product focus">
        <span>FREIGHT FORWARDERS</span>
        <span>CUSTOMS BROKERS</span>
        <span>TRADE OPERATIONS</span>
        <span>PAGE / LINE EVIDENCE WHEN AVAILABLE</span>
        <span>HUMAN APPROVAL BEFORE COMMIT</span>
      </section>

      <section className="landing-section landing-workflow-section" id="workflow" aria-labelledby="landing-workflow-title">
        <div className="landing-section-heading landing-reveal">
          <div>
            <div className="landing-kicker">FROM DOCUMENT TO DECISION</div>
            <h2 id="landing-workflow-title">Put every shipment packet through <span>one controlled path.</span></h2>
          </div>
          <p>
            Deterministic rules make review signals explainable. Where optional AI-assisted extraction is used,
            its output remains a draft for an operator to verify against the source.
          </p>
        </div>
        <div className="landing-progress-rail" aria-hidden="true" />
        <div className="landing-workflow-grid">
          {workflow.map((item, index) => (
            <article className="landing-workflow-card landing-reveal" key={item.number} data-spotlight data-control-step={index}>
              <div className="landing-workflow-top">
                <span className="telemetry">{item.number}</span>
                <small>{item.label}</small>
              </div>
              <div className="landing-workflow-rail" aria-hidden="true"><i /></div>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      <MarketingProofModules />
      <TradeRiskMarginCalculator />
      <ExecutiveComparisonMatrix />

      <section className="security-section" id="security" tabIndex={-1} aria-labelledby="landing-security-title">
        <div className="container security-inner">
          <div className="security-intro landing-reveal">
            <div className="landing-kicker">BUILT WITH BOUNDARIES</div>
            <h2 id="landing-security-title">Your data belongs to <span>your organization.</span></h2>
            <p>
              Kyrqen combines authenticated membership, database-level access policies, private source storage
              and a transactional approval boundary. These are product safeguards — not a formal security certification.
            </p>
          </div>
          <div className="security-copy">
            <div className="landing-governance-grid">
              {governance.map((item) => (
                <article className="landing-governance-item landing-reveal" key={item.number} data-spotlight>
                  <span className="landing-governance-index telemetry">{item.number}</span>
                  <div className="landing-governance-copy">
                    <small className="landing-governance-label">{item.label}</small>
                    <strong className="landing-governance-title">{item.title}</strong>
                    <small className="landing-governance-detail">{item.detail}</small>
                  </div>
                </article>
              ))}
            </div>
            <p className="landing-security-disclosure">
              Row-Level Security and private storage are important safeguards, but they do not guarantee security
              or constitute SOC 2 certification or an independent audit. Organizations should complete their own
              security and procurement review before using real customer documents.
            </p>
            <Link href="/signup" className="text-link">Set up an organization workspace <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </section>

      <section className="closing-cta container">
        <div className="closing-cta-mark" aria-hidden="true"><span>K</span><i /></div>
        <div className="eyebrow">KYRQEN / FREIGHT DOCUMENT VERIFICATION</div>
        <h2>Start with the documents.<br /><span>Build on reviewable records.</span></h2>
        <p className="landing-closing-copy">
          Bring a sample packet into one review lane. Inspect the evidence, test the checks and keep final
          shipment authority with your team.
        </p>
        <Link className="button button-primary button-large" href="/signup">Create your Kyrqen workspace <span aria-hidden="true">↗</span></Link>
      </section>

      <footer className="site-footer container">
        <Link className="wordmark" href="/" aria-label="Kyrqen home">
          <span className="brand-symbol">K</span>
          <span className="wordmark-copy">
            <strong>kyrqen</strong>
            <small><i aria-hidden="true" /> EARLY ACCESS / DEMO AVAILABLE</small>
          </span>
        </Link>
        <span className="footer-tagline">Freight paperwork, made operational.</span>
        <span className="footer-copyright">© {new Date().getFullYear()} Kyrqen</span>
      </footer>
    </main>
  );
}
