import type { Metadata } from "next";
import Link from "next/link";
import "./landing.css";
import HeroPacketPreview, { InteractiveDemoLink } from "@/components/HeroPacketPreview";
import MarketingMotion from "@/components/MarketingMotion";
import MarketingCommandPalette from "@/components/MarketingCommandPalette";
import MarketingProofModules from "@/components/MarketingProofModules";

export const metadata: Metadata = {
  title: "Freight Document Verification & Operational Risk Intelligence",
  description: "Kyrqen helps freight forwarders, customs brokers and trade operations teams review Bills of Lading, invoices and packing lists with source-linked evidence, deterministic checks and human approval controls.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "https://kyrqenpro.vercel.app/",
    siteName: "Kyrqen",
    title: "Kyrqen — Freight Document Verification",
    description: "A controlled review lane for freight paperwork: source evidence, cross-document checks and human approval before shipment records are committed."
  },
  twitter: {
    card: "summary",
    title: "Kyrqen — Freight Document Verification",
    description: "Source-linked document review, deterministic checks and human approval for logistics operations."
  }
};

const workflow = [
  {
    number: "01",
    label: "RECEIVE",
    title: "Bring the packet together.",
    description: "Collect Bills of Lading, commercial invoices, packing lists, consignment notes and supporting records inside an organisation workspace."
  },
  {
    number: "02",
    label: "REVIEW",
    title: "Keep every value accountable.",
    description: "Build a structured draft, compare the fields that are present and retain source evidence so operators can inspect the original document."
  },
  {
    number: "03",
    label: "AUTHORISE",
    title: "Resolve before the write.",
    description: "Surface data-quality signals, review the source and keep shipment creation behind an authorised human decision."
  }
];

const governance = [
  {
    number: "A",
    title: "Authenticated access",
    detail: "Workspace access begins with an authenticated account and organisation membership."
  },
  {
    number: "B",
    title: "Tenant boundaries",
    detail: "PostgreSQL Row-Level Security supports organisation-level data separation."
  },
  {
    number: "C",
    title: "Private documents",
    detail: "Private document storage keeps source files within the intended workspace boundary."
  },
  {
    number: "D",
    title: "Review before commit",
    detail: "Authorised roles approve or reject reviewed documents; key validations are repeated at the database boundary."
  }
];

export default function HomePage() {
  return (
    <main className="marketing-shell">
      <MarketingMotion />

      <header className="site-header container">
        <Link className="wordmark" href="/" aria-label="Kyrqen home">
          <span className="brand-symbol">K</span>
          <span>kyrqen</span>
        </Link>
        <nav className="site-nav" aria-label="Main navigation">
          <a href="#verification">Platform</a>
          <a href="#workflow">Workflow</a>
          <a href="#governance">Governance</a>
          <a href="#security">Security</a>
        </nav>
        <div className="header-actions">
          <MarketingCommandPalette />
          <Link className="button button-quiet" href="/login">Sign in</Link>
          <Link className="button button-primary" href="/signup">Open free workspace <span aria-hidden="true">↗</span></Link>
        </div>
      </header>

      <section className="hero container" aria-labelledby="landing-title">
        <div className="hero-copy">
          <div className="beta-badge">
            <span className="beta-badge-dot" />
            FREE GLOBAL BETA
            <span>FREIGHT DOCUMENT VERIFICATION</span>
          </div>
          <div className="eyebrow"><span className="status-dot" /> SOURCE EVIDENCE · DETERMINISTIC CHECKS · HUMAN CONTROL</div>
          <h1 id="landing-title">Catch freight document discrepancies <span>before the shipment is committed.</span></h1>
          <p className="hero-lede">
            Kyrqen helps freight forwarders, customs brokers and trade operations teams turn
            Bills of Lading, Commercial Invoices and Packing Lists into reviewable records —
            with source evidence, cross-document checks and an authorised human decision before commit.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary button-large" href="/signup">Open a free beta workspace <span aria-hidden="true">↗</span></Link>
            <InteractiveDemoLink />
          </div>
          <p className="hero-footnote">Built for document review workflows. Kyrqen does not replace customs authorities, carrier instructions or an operator&apos;s source-document checks.</p>
        </div>

        <HeroPacketPreview />
      </section>

      <section className="trust-strip container" id="platform" aria-label="Platform principles">
        <span>SOURCE-LINE EVIDENCE</span>
        <span>ISO 6346 CHECK-DIGIT VALIDATION</span>
        <span>CROSS-DOCUMENT REVIEW</span>
        <span>HUMAN APPROVAL BEFORE SHIPMENT WRITES</span>
        <span>ORGANISATION-LEVEL ACCESS CONTROLS</span>
      </section>

      <section className="landing-section landing-workflow-section" id="workflow" aria-labelledby="landing-workflow-title">
        <div className="landing-section-heading landing-reveal">
          <div>
            <div className="landing-kicker">FROM PAPERWORK TO DECISION</div>
            <h2 id="landing-workflow-title">One controlled path.<br /><span>Evidence at every handoff.</span></h2>
          </div>
          <p>
            Freight paperwork moves between teams, systems and counterparties. Kyrqen gives
            the review process a consistent place to collect the packet, inspect the differences
            and decide what is ready to move forward.
          </p>
        </div>
        <div className="landing-workflow-grid">
          {workflow.map((item) => (
            <article className="landing-workflow-card landing-reveal" key={item.number}>
              <div className="landing-workflow-top"><span>{item.number}</span><small>{item.label}</small></div>
              <div className="landing-workflow-rail" aria-hidden="true"><i /></div>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      <MarketingProofModules />

      <section className="security-section" id="security" tabIndex={-1} aria-labelledby="landing-security-title">
        <div className="container security-inner">
          <div className="landing-reveal">
            <div className="landing-kicker">BUILT WITH BOUNDARIES</div>
            <h2 id="landing-security-title">Your organisation&apos;s records deserve clear boundaries.</h2>
          </div>
          <div className="security-copy landing-reveal">
            <p>
              Kyrqen is built around authenticated access, organisation membership checks,
              PostgreSQL Row-Level Security and private document storage. A transactional
              review gate separates extraction from operational writes.
            </p>
            <div className="landing-governance-grid">
              {governance.map((item) => (
                <article className="landing-governance-item" key={item.number}>
                  <span>{item.number}</span>
                  <div className="landing-governance-copy"><strong className="landing-governance-title">{item.title}</strong><small className="landing-governance-detail">{item.detail}</small></div>
                </article>
              ))}
            </div>
            <p className="landing-security-disclosure">
              These controls are product safeguards, not a claim of a formal security certification
              or independent audit. Organisations should complete their own security and procurement review.
            </p>
            <Link href="/signup" className="text-link">Set up a workspace <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </section>

      <section className="closing-cta container">
        <div className="eyebrow">KYRQEN / FREIGHT DOCUMENT VERIFICATION</div>
        <h2>Start with the documents.<br /><span>Build on reviewable records.</span></h2>
        <p className="landing-closing-copy">Bring your packet into one review lane. Keep the evidence close. Keep the commit under human control.</p>
        <Link className="button button-primary button-large" href="/signup">Create your Kyrqen workspace <span aria-hidden="true">↗</span></Link>
      </section>

      <footer className="site-footer container">
        <Link className="wordmark" href="/" aria-label="Kyrqen home">
          <span className="brand-symbol">K</span>
          <span>kyrqen</span>
        </Link>
        <span>Freight paperwork. Made operational.</span>
        <span>© {new Date().getFullYear()} Kyrqen</span>
      </footer>
    </main>
  );
}
