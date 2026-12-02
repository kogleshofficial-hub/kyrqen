import Link from "next/link";
import HeroPacketPreview, { InteractiveDemoLink } from "@/components/HeroPacketPreview";

const capabilities = [
  {
    number: "01",
    title: "Receive the packet",
    description: "Bring Bills of Lading, commercial invoices and packing lists into one controlled document workflow."
  },
  {
    number: "02",
    title: "Build a reviewable draft",
    description: "Structure shipment references, parties, ports, containers, weights and trade terms. Locally parsed fields retain source-line evidence where available."
  },
  {
    number: "03",
    title: "Resolve before committing",
    description: "Surface container check-digit and cross-document review signals. An authorized operator decides whether a shipment can be created or linked."
  }
];

const reviewPrinciples = [
  {
    number: "01",
    title: "Evidence stays close",
    description: "Where deterministic parsing identifies a field, Kyrqen retains its matching source-line evidence so an operator can check the value against the original document."
  },
  {
    number: "02",
    title: "Checks are signals",
    description: "Container check digits and document-to-document comparisons flag values that deserve attention. A check result is not proof of cargo identity or customs compliance."
  },
  {
    number: "03",
    title: "People control the commit",
    description: "Extraction remains a pending draft. An authorized owner, admin or operations member must approve it before the database creates or links a shipment."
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
          <div className="eyebrow"><span className="status-dot" /> FREIGHT DOCUMENT INTELLIGENCE</div>
          <h1>Freight paperwork.<br /><span>Made operational.</span></h1>
          <p className="hero-lede">
            Turn freight documents into structured shipment drafts. Review the source, resolve discrepancies and keep the final shipment decision with an authorized operator.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary button-large" href="/signup">Create your workspace <span aria-hidden="true">↗</span></Link>
            <InteractiveDemoLink />
          </div>
          <p className="hero-footnote">Draft first. Verify next. Commit last. Zero customs surprises.</p>
          <p className="hero-footnote">For freight forwarders, customs brokers and logistics operations teams.</p>
        </div>

        <HeroPacketPreview />
      </section>

      <section className="trust-strip container" id="platform">
        <span>DOCUMENT-FIRST OPERATIONS</span>
        <span>ORGANIZATION DATA ISOLATION</span>
        <span>HUMAN APPROVAL BEFORE SHIPMENT WRITES</span>
        <span>PRIVATE FILE STORAGE</span>
      </section>

      <section className="section container" id="workflow">
        <div className="section-heading">
          <div><div className="eyebrow">FROM DOCUMENT TO DECISION</div><h2>Make freight information<br /><span>work like a system.</span></h2></div>
          <p>Trade operations run on documents. Kyrqen gives each packet a structured review path while keeping uncertain values visibly separate from approved operational data.</p>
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

      <section className="review-principles-section">
        <div className="container review-principles-inner">
          <div className="review-principles-heading">
            <div className="eyebrow">A CONTROLLED DECISION PATH</div>
            <h2>Draft first.<br /><span>Verify next. Commit last.</span></h2>
            <p>Automation can organize the paperwork. It does not get the authority to finalize a shipment.</p>
          </div>
          <div className="review-principles-list">
            {reviewPrinciples.map((item) => (
              <article className="review-principle" key={item.number}>
                <span>{item.number}</span>
                <div><h3>{item.title}</h3><p>{item.description}</p></div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="security-section" id="security">
        <div className="container security-inner">
          <div><div className="eyebrow">BUILT WITH BOUNDARIES</div><h2>Your data belongs<br />to your organization.</h2></div>
          <div className="security-copy">
            <p>Kyrqen uses authenticated access, organization membership checks, PostgreSQL row-level security and a private document bucket as the foundation for tenant separation.</p>
            <p>A transactional review gate separates extraction from operational writes. Only authorized owner, admin or operations members can approve or reject a document, and the database repeats key completeness and container check-digit validations. These controls do not constitute a security certification or independent audit.</p>
            <p>Kyrqen is designed to surface document issues before submission. It does not guarantee customs clearance, prevent every fee or delay, or replace customs authorities and qualified trade professionals.</p>
            <Link href="/signup" className="text-link">Set up a workspace <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </section>

      <section className="closing-cta container">
        <div className="eyebrow">THE NEXT OPERATING LAYER FOR GLOBAL TRADE</div>
        <h2>Start with the documents.<br /><span>Build toward intelligence.</span></h2>
        <Link className="button button-primary button-large" href="/signup">Create your Kyrqen workspace <span aria-hidden="true">↗</span></Link>
      </section>

      <footer className="site-footer container">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <span>Freight paperwork, made operational.</span>
        <span>© {new Date().getFullYear()} Kyrqen</span>
      </footer>
    </main>
  );
}
