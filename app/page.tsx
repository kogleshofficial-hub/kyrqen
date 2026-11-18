import Link from "next/link";
import { LandingCommandDemo } from "@/components/landing-command-demo";

const capabilities = [
  {
    number: "01",
    title: "Read the paperwork",
    description: "Bring Bills of Lading, commercial invoices and packing lists into one controlled document workflow."
  },
  {
    number: "02",
    title: "Structure the shipment",
    description: "Extract shipment identifiers, parties, ports, containers, weights and trade terms into an evidence-backed draft for operator review."
  },
  {
    number: "03",
    title: "Keep operations aligned",
    description: "Give authorized teams one place to review document status and the shipment information they rely on."
  }
];

export default function HomePage() {
  return (
    <main className="marketing-shell">
      <header className="site-header container">
        <Link className="wordmark" href="/" aria-label="Kyrqen home">
          <span className="brand-symbol">K</span>
          <span>kyrqen</span>
        </Link>
        <nav className="site-nav" aria-label="Main navigation">
          <a href="#platform">Platform</a>
          <a href="#workflow">Workflow</a>
          <a href="#security">Security</a>
        </nav>
        <div className="header-actions">
          <Link className="button button-quiet" href="/login">Sign in</Link>
          <Link className="button button-primary" href="/signup">Start workspace <span aria-hidden="true">↗</span></Link>
        </div>
      </header>

      <section className="hero container">
        <div className="hero-copy">
          <div className="eyebrow"><span className="status-dot" /> DETERMINISTIC INTELLIGENCE FOR GLOBAL TRADE</div>
          <h1>Freight paperwork.<br /><span>Made operational.</span></h1>
          <p className="hero-lede">
            Turn freight documents into structured, evidence-backed shipment drafts. Every extraction remains reviewable; no shipment record is created or linked until an authorized operator approves it.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary button-large" href="/signup">Create your workspace <span aria-hidden="true">↗</span></Link>
            <Link className="button button-secondary button-large" href="#workflow">Explore the workflow <span aria-hidden="true">↓</span></Link>
          </div>
          <p className="hero-footnote">Built for freight forwarders, customs brokers and logistics operators.</p>
        </div>

        <div className="hero-visual" aria-label="Illustration of a shipment intelligence workspace">
          <div className="visual-topline"><span>KYRQEN / OPERATIONS</span><span className="visual-live"><i /> WORKSPACE VIEW</span></div>
          <div className="visual-heading"><div><span className="muted-label">DOCUMENT INTELLIGENCE</span><h2>Shipment record</h2></div><span className="visual-pill">REVIEW READY</span></div>
          <div className="route-card">
            <div className="route-point"><span className="route-kicker">ORIGIN</span><strong>— — —</strong><span>Awaiting document</span></div>
            <div className="route-track"><span /><span /><span /><span /><span /></div>
            <div className="route-point route-point-right"><span className="route-kicker">DESTINATION</span><strong>— — —</strong><span>Awaiting document</span></div>
          </div>
          <div className="visual-fields">
            <div><span>Carrier</span><strong>Not yet extracted</strong></div>
            <div><span>Tracking reference</span><strong>Awaiting source file</strong></div>
            <div><span>Container numbers</span><strong>—</strong></div>
            <div><span>Trade terms</span><strong>—</strong></div>
          </div>
          <div className="visual-bottom"><span className="visual-file-icon">PDF</span><div><strong>Start with the source document</strong><small>Upload a file inside your authenticated workspace.</small></div><span className="visual-arrow">↗</span></div>
          <div className="visual-caption">PRODUCT INTERFACE CONCEPT · NO SAMPLE SHIPMENT DATA</div>
        </div>
      </section>

      <section className="hero-command container" aria-label="Interactive product preview">
        <LandingCommandDemo />
      </section>

      <section className="trust-strip container" id="platform">
        <span>DOCUMENT-FIRST OPERATIONS</span><span>ORGANIZATION DATA ISOLATION</span><span>HUMAN APPROVAL BEFORE SHIPMENT WRITES</span><span>PRIVATE FILE STORAGE</span>
      </section>

      <section className="section container" id="workflow">
        <div className="section-heading">
          <div><div className="eyebrow">FROM DOCUMENT TO DECISION</div><h2>Make freight information<br /><span>work like a system.</span></h2></div>
          <p>Trade operations run on documents. Kyrqen gives those documents a structured place in the operational workflow, without pretending uncertain data is confirmed.</p>
        </div>
        <div className="capability-grid">
          {capabilities.map((item) => (
            <article className="capability-card" key={item.number}>
              <span className="capability-number">{item.number}</span>
              <div className="capability-mark">{item.number === "01" ? "▤" : item.number === "02" ? "⌘" : "↗"}</div>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="security-section" id="security">
        <div className="container security-inner">
          <div><div className="eyebrow">BUILT WITH BOUNDARIES</div><h2>Your data belongs<br />to your organization.</h2></div>
          <div className="security-copy">
            <p>Kyrqen uses authenticated access, organization membership checks, PostgreSQL row-level security and a private document bucket as the foundation for tenant separation.</p>
            <p>A transactional review gate separates extraction from operational writes. Only authorized owner, admin or operations members can approve or reject a document, and approval repeats key completeness and container check-digit validations. These controls do not constitute a security certification or independent audit.</p>
            <Link href="/signup" className="text-link">Set up a workspace <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </section>

      <section className="closing-cta container">
        <div className="eyebrow">THE NEXT OPERATING LAYER FOR GLOBAL TRADE</div>
        <h2>Start with the documents.<br /><span>Build toward intelligence.</span></h2>
        <Link className="button button-primary button-large" href="/signup">Create your Kyrqen workspace <span aria-hidden="true">↗</span></Link>
      </section>

      <footer className="site-footer container"><Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link><span>Deterministic Intelligence for Global Trade.</span><span>© {new Date().getFullYear()} Kyrqen</span></footer>
    </main>
  );
}
