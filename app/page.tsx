import type { Metadata } from "next";
import Link from "next/link";
import { PublicReviewWorkbench } from "@/components/PublicReviewWorkbench";
import { InstantCheckBar } from "@/components/InstantCheckBar";
import "./kyrqen-refresh.css";
import "./kyrqen-global.css";

export const metadata: Metadata = {
  title: "Kyrqen | Global Trade Document Verification",
  description: "Cross-check Bills of Lading, Commercial Invoices and Packing Lists. Trace every flag to source-line evidence and keep shipment approval with an authorized operator.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "https://kyrqenpro.vercel.app/",
    siteName: "Kyrqen",
    title: "Kyrqen | Global Trade Document Verification",
    description: "Catch shipment mismatches before the vessel sails. Draft first. Verify next. Commit last."
  }
};

const liveCapabilities = [
  {
    number: "01",
    title: "Multi-Document Packet Intake",
    description: "Ingest Bills of Lading, Commercial Invoices and Packing Lists into isolated organization workspaces."
  },
  {
    number: "02",
    title: "ISO 6346 Container Integrity",
    description: "Run deterministic check-digit mathematics and owner-code format validation across equipment identifiers."
  },
  {
    number: "03",
    title: "Cross-Document Variance Engine",
    description: "Reconcile gross and net weights, package counts, KG/LB/MT units and shipment reference fields across a packet."
  },
  {
    number: "04",
    title: "Source-Cited Human Approval Gate",
    description: "Keep extracted values anchored to page and line evidence until an authorized operator reviews and signs off."
  }
];

const safeguards = [
  {
    number: "01",
    title: "Role-Based Org Isolation",
    description: "Membership and role checks scope workspace access to the operator's organization."
  },
  {
    number: "02",
    title: "PostgreSQL Row-Level Security",
    description: "Database policies enforce tenant boundaries at the data layer."
  },
  {
    number: "03",
    title: "Private Signed-URL Storage",
    description: "Source PDFs remain in private storage and are delivered through short-lived authenticated links."
  },
  {
    number: "04",
    title: "Transactional Commit Gate",
    description: "Shipment approval is guarded by server-side and database checks; extraction alone never commits a record."
  }
];

function Brand() {
  return (
    <Link className="kr-brand" href="/" aria-label="Kyrqen home">
      <span className="kr-brand-mark" aria-hidden="true"><i /><i /><i /></span>
      <span className="kr-brand-word">Kyrqen</span>
    </Link>
  );
}

function Arrow() {
  return <span aria-hidden="true">→</span>;
}

export default function HomePage() {
  return (
    <main className="kyrqen-home">
      <header className="kr-site-header">
        <div className="kr-container kr-header-inner">
          <div className="kr-header-brand">
            <Brand />
            <span className="kr-global-badge"><i /> GLOBAL BETA</span>
          </div>
          <nav className="kr-nav" aria-label="Main navigation">
            <a href="#how-it-works">How It Works</a>
            <a href="#interactive-workbench">Interactive Workbench</a>
            <a href="#capabilities">Capabilities</a>
            <a href="#security">Security</a>
            <Link href="/pricing">Pricing</Link>
            <a href="#roadmap">Roadmap</a>
          </nav>
          <div className="kr-header-actions">
            <Link className="kr-signin-link" href="/login">Sign in</Link>
            <Link className="kr-button kr-button-primary kr-header-cta" href="/signup">Start free workspace <Arrow /></Link>
          </div>
        </div>
      </header>

      <section className="kr-hero" aria-labelledby="kr-hero-title">
        <div className="kr-container kr-hero-grid">
          <div className="kr-hero-copy">
            <p className="kr-eyebrow"><span className="kr-eyebrow-line" /> GLOBAL TRADE DOCUMENT VERIFICATION · OCEAN, AIR &amp; CUSTOMS PACKETS</p>
            <h1 id="kr-hero-title">Catch shipment mismatches <em>before the vessel sails.</em></h1>
            <p className="kr-hero-lede">Cross-check Bills of Lading, Commercial Invoices, and Packing Lists in seconds. Every flag links directly to source line evidence so operations teams resolve costly discrepancies before carrier cut-off.</p>
            <div className="kr-hero-actions">
              <Link className="kr-button kr-button-primary kr-button-large" href="/signup">Start free workspace <Arrow /></Link>
              <a className="kr-button kr-button-secondary kr-button-large" href="#interactive-workbench">Launch interactive sample <span aria-hidden="true">↓</span></a>
            </div>
            <div className="kr-trust-strip" aria-label="Verification capabilities">
              <span><i className="kr-trust-check">✓</i> ISO 6346 Check-Digit Engine</span>
              <span><i className="kr-trust-check">✓</i> Multi-Currency &amp; Multi-Unit Math</span>
              <span><i className="kr-trust-check">✓</i> Line-Level Source Evidence</span>
            </div>
          </div>
          <aside className="kr-hero-aside" aria-label="Kyrqen's human-led review sequence">
            <div className="kr-aside-top">
              <span className="kr-label">OPERATIONAL CONTROL LOOP</span>
              <span className="kr-live-indicator"><i /> HUMAN-LED</span>
            </div>
            <div className="kr-aside-sequence">
              <div><span>01 · Check</span><strong>Compare source documents</strong><small>Bring the packet into one review view.</small></div>
              <div><span>02 · Score</span><strong>Show the reason behind each signal</strong><small>Keep each finding tied to source evidence.</small></div>
              <div><span>03 · Fix</span><strong>Prepare a correction request</strong><small>Draft the request; do not amend silently.</small></div>
              <div><span>04 · Share</span><strong>Keep the decision with an operator</strong><small>Human approval remains the final gate.</small></div>
            </div>
            <div className="kr-aside-footer">
              <strong>Draft first. Verify next. Commit last.</strong>
              <span>Evidence-led decision support for international freight operations.</span>
            </div>
          </aside>
        </div>
      </section>

      <section className="kr-utility-section" aria-label="Quick Check utility">
        <div className="kr-container">
          <InstantCheckBar />
        </div>
      </section>

      <section className="kr-section kr-product-section" id="interactive-workbench">
        <div className="kr-container">
          <div className="kr-section-heading">
            <div>
              <p className="kr-eyebrow">INTERACTIVE WORKBENCH · GLOBAL-OCEAN-0148</p>
              <h2>See the source.<br /><em>Understand the flag.</em></h2>
            </div>
            <p>Switch trade lanes, open the cited source line, prepare a multilingual correction request and simulate the operator acknowledgement gate. Sample data stays in this browser.</p>
          </div>
          <PublicReviewWorkbench />
          <p className="kr-sample-note">GLOBAL-OCEAN-0148 is an illustrative workbench. It does not load customer PDFs, send email, amend documents or write to a production shipment ledger.</p>
        </div>
      </section>

      <section className="kr-section kr-workflow-section" id="how-it-works">
        <div className="kr-container kr-process-band">
          <div>
            <p className="kr-eyebrow">AN EXPLICIT OPERATIONAL SEQUENCE</p>
            <h2>Draft first. Verify next. <em>Commit last.</em></h2>
          </div>
          <p>Automation assembles and compares evidence. Operators investigate discrepancies, request corrections and retain responsibility for the final shipment decision.</p>
          <Link className="kr-text-link" href="/docs">Read the workflow documentation <Arrow /></Link>
        </div>
      </section>

      <section className="kr-section kr-capabilities-section" id="capabilities">
        <div className="kr-container">
          <div className="kr-section-heading">
            <div>
              <p className="kr-eyebrow">CORE PRODUCT · LIVE IN BETA</p>
              <h2>Four operational workflows.<br /><em>One evidence trail.</em></h2>
            </div>
            <p>Kyrqen's public product story stays focused on the freight-document verification workflow that teams can evaluate today.</p>
          </div>
          <div className="kr-capability-group-head">
            <span className="kr-state-label kr-state-live"><i /> LIVE IN BETA</span>
            <span>Current production workflows</span>
          </div>
          <div className="kr-capability-grid">
            {liveCapabilities.map((item) => (
              <article className="kr-capability-card" key={item.number}>
                <span className="kr-card-number">{item.number}</span>
                <div className="kr-card-mark" aria-hidden="true">{item.number === "01" ? "↗" : item.number === "02" ? "⌗" : item.number === "03" ? "⇄" : "✓"}</div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
          <div className="kr-roadmap-banner" id="roadmap">
            <div>
              <span className="kr-label">ENGINEERING ROADMAP</span>
              <p>Building toward end-to-end trade compliance: <strong>Customs Pre-Flight (HS Rules), SWIFT MT700 L/C Review, Demurrage Free-Time Watches, and Kyrqen Trust Passports.</strong></p>
            </div>
            <Link className="kr-roadmap-link" href="/changelog">View Global Roadmap <Arrow /></Link>
          </div>
        </div>
      </section>

      <section className="kr-section kr-pilot-section">
        <div className="kr-container kr-pilot-ledger-grid">
          <article className="kr-pilot-panel">
            <p className="kr-eyebrow">GLOBAL FORWARDER &amp; BROKER DESIGN PARTNER PROGRAM</p>
            <h2>Built alongside working freight teams <em>worldwide.</em></h2>
            <p>Test Kyrqen free during Global Beta. Shippers can verify packets at zero cost; freight forwarders and customs brokers receive hands-on onboarding and custom workflow setup in exchange for direct operational feedback.</p>
            <div className="kr-pilot-actions">
              <Link className="kr-button kr-button-primary kr-button-large" href="/signup">Apply for Global Beta Workspace <Arrow /></Link>
              <span>International trade lanes welcome · No paid API required for homepage tools</span>
            </div>
          </article>
          <article className="kr-ledger">
            <div className="kr-ledger-top">
              <div>
                <span className="kr-label">PUBLIC ACCURACY TEST LEDGER</span>
                <h3>Transparent by default.</h3>
              </div>
              <span className="kr-ledger-status"><i /> LIVE BENCHMARK IN PROGRESS</span>
            </div>
            <div className="kr-ledger-grid">
              <div><strong>—</strong><span>Packets Audited</span><small>Pending audit</small></div>
              <div><strong>—</strong><span>Discrepancies Flagged</span><small>Pending audit</small></div>
              <div><strong>—</strong><span>Human Overrides</span><small>Pending audit</small></div>
            </div>
            <p>No synthetic accuracy claims or invented case studies. Counts will be published only after the underlying packet set and reviewer decisions have been audited.</p>
          </article>
        </div>
      </section>

      <section className="kr-section kr-trust-section" id="security">
        <div className="kr-container">
          <div className="kr-section-heading">
            <div>
              <p className="kr-eyebrow">SECURITY ARCHITECTURE &amp; ENGINEERING ORIGIN</p>
              <h2>Built to protect the <em>review boundary.</em></h2>
            </div>
            <p>Organization isolation, private source storage and explicit approval controls are part of the product architecture—not a certification claim.</p>
          </div>
          <div className="kr-safeguard-grid">
            {safeguards.map((item) => (
              <article className="kr-safeguard-card" key={item.number}>
                <span>{item.number}</span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
          <div className="kr-about-grid">
            <article className="kr-about-card kr-origin-card">
              <span className="kr-label">ENGINEERING ORIGIN</span>
              <h3>Engineered in Malaysia.<br /><em>Built for global trade.</em></h3>
              <p>Independently engineered in Malaysia for global maritime and air cargo operations.</p>
              <a className="kr-origin-email" href="mailto:koglesh.kyrq@gmail.com">koglesh.kyrq@gmail.com</a>
              <a className="kr-linkedin-button" href="https://www.linkedin.com/in/koglesh-murugan" target="_blank" rel="noopener noreferrer">Founder on LinkedIn <span aria-hidden="true">↗</span></a>
            </article>
            <article className="kr-about-card kr-security-note">
              <span className="kr-label">HUMAN CONTROL, BY DESIGN</span>
              <h3>Verification is not authorization.</h3>
              <p>Deterministic checks can identify format errors and cross-document differences. They cannot establish physical cargo identity, issue customs rulings or decide which source document is authoritative.</p>
              <p>Every production shipment approval remains a separate, role-checked action by an authorized human operator.</p>
              <Link className="kr-text-link" href="/security">Review the security overview <Arrow /></Link>
            </article>
          </div>
        </div>
      </section>

      <footer className="kr-footer">
        <div className="kr-container kr-footer-inner">
          <div className="kr-footer-brand">
            <Brand />
            <small>Global maritime &amp; cross-border trade verification.</small>
          </div>
          <p className="kr-operational-notice"><strong>Operational Notice:</strong> Kyrqen provides deterministic verification and decision-support tooling for international trade documentation. It does not issue customs rulings, execute carrier VGM filings, or replace licensed brokerage review. All shipment approvals require authorized human sign-off.</p>
          <nav aria-label="Footer navigation">
            <Link href="/pricing">Pricing</Link>
            <Link href="/security">Security</Link>
            <a href="#roadmap">Roadmap</a>
            <Link href="/docs">Documentation</Link>
            <Link href="/changelog">Changelog</Link>
            <Link href="/status">Status</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/dpa">DPA</Link>
            <Link href="/contact">Contact</Link>
          </nav>
          <span className="kr-copyright">© {new Date().getFullYear()} Kyrqen</span>
        </div>
      </footer>
    </main>
  );
}
