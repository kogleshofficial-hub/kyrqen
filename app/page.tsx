import Link from "next/link";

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

const sampleDocuments = [
  { code: "BL", name: "master-bill-of-lading.pdf", status: "Source text found" },
  { code: "CI", name: "commercial-invoice.pdf", status: "Source text found" },
  { code: "PL", name: "packing-list.pdf", status: "Source text found" }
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
            <Link className="button button-secondary button-large" href="#workflow">Explore the workflow <span aria-hidden="true">↓</span></Link>
          </div>
          <p className="hero-footnote">For freight forwarders, customs brokers and logistics operations teams.</p>
        </div>

        <div className="hero-visual" aria-label="Illustrative Kyrqen shipment review workspace using fictional sample data">
          <div className="visual-topline">
            <span>KYRQEN / REVIEW WORKSPACE</span>
            <span className="visual-demo-label">ILLUSTRATIVE · FICTIONAL DATA</span>
          </div>
          <div className="visual-heading">
            <div><span className="muted-label">DOCUMENT INTELLIGENCE / DRAFT 0148</span><h2>Shipment packet review</h2></div>
            <span className="visual-pill visual-pill-draft">AI DRAFT · UNVERIFIED</span>
          </div>
          <div className="route-card">
            <div className="route-point">
              <span className="route-kicker">PORT OF LOADING</span>
              <strong>MYPKG</strong>
              <span>Port Klang, Malaysia</span>
            </div>
            <div className="route-track" aria-hidden="true"><span /><span /><span /><span /><span /></div>
            <div className="route-point route-point-right">
              <span className="route-kicker">PORT OF DISCHARGE</span>
              <strong>SGSIN</strong>
              <span>Singapore</span>
            </div>
          </div>
          <div className="visual-fields">
            <div><span>Bill of Lading</span><strong>DEMO-BL-2026-0148</strong></div>
            <div><span>Carrier</span><strong>Example Ocean Line</strong></div>
            <div><span>Container count</span><strong>01 × 40&apos; GP</strong></div>
            <div><span>Declared value</span><strong>USD 42,800.00</strong></div>
          </div>
          <div className="visual-documents" aria-label="Three fictional sample source documents">
            <div className="visual-documents-heading"><span>SOURCE PACKET</span><span>3 FILES</span></div>
            <div className="visual-document-list">
              {sampleDocuments.map((document) => (
                <div className="visual-document" key={document.code}>
                  <span className="visual-document-code">{document.code}</span>
                  <span className="visual-document-name">{document.name}</span>
                  <span className="visual-document-status">{document.status}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="visual-review-alert">
            <div className="visual-review-alert-heading"><span className="visual-warning-dot" /> REVIEW SIGNAL</div>
            <strong>Gross-weight difference · 120 KG</strong>
            <span>Bill of Lading: 18,450 KG · Packing List: 18,570 KG</span>
            <small>Illustrative discrepancy only. Confirm both original documents before deciding.</small>
          </div>
          <div className="visual-bottom">
            <span className="visual-file-icon">HOLD</span>
            <div><strong>Human approval required</strong><small>No shipment record is created from this draft.</small></div>
            <span className="visual-arrow">↗</span>
          </div>
          <div className="visual-caption">FICTIONAL SAMPLE PACKET · NOT A LIVE SHIPMENT OR CUSTOMER RECORD</div>
        </div>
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
