import type { Metadata } from "next";
import Link from "next/link";
import HeroPacketPreview, { InteractiveDemoLink } from "@/components/HeroPacketPreview";

export const metadata: Metadata = {
  title: "Freight Document Verification & Risk Intelligence",
  description: "Kyrqen helps freight forwarders, customs brokers and logistics teams review bills of lading, invoices and packing lists with source-linked evidence, cross-document checks and human approval controls.",
  alternates: {
    canonical: "/"
  },
  openGraph: {
    type: "website",
    url: "https://kyrqenpro.vercel.app/",
    siteName: "Kyrqen",
    title: "Kyrqen — Freight Document Verification & Risk Intelligence",
    description: "A review lane for freight documents: source evidence, cross-document checks and human approval before shipment records are committed."
  },
  twitter: {
    card: "summary",
    title: "Kyrqen — Freight Document Verification",
    description: "Source-linked freight document review, cross-document checks and human approval controls for logistics operations."
  }
};

const capabilities = [
  {
    number: "01",
    title: "Receive the packet",
    description: "Bring Bills of Lading, commercial invoices, packing lists, consignment notes and supporting records into one private document workflow."
  },
  {
    number: "02",
    title: "Build a reviewable draft",
    description: "Compare references, parties, ports, containers, weights, package counts and trade terms. Source-linked fields keep page and line evidence close to each value."
  },
  {
    number: "03",
    title: "Resolve before committing",
    description: "Surface ISO 6346 and cross-document review signals, then keep shipment creation behind an authorized operator decision."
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
          <div className="beta-badge"><span className="beta-badge-dot" /> FREE GLOBAL BETA <span>EARLY PARTNER ACCESS</span></div>
          <div className="eyebrow"><span className="status-dot" /> FREIGHT DOCUMENT &amp; RISK INTELLIGENCE</div>
          <h1>Freight paperwork.<br /><span>Made operational.</span></h1>
          <p className="hero-lede">
            One review lane for freight documents: structured extraction, source evidence, cross-document checks and a human approval gate before shipment records are committed.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary button-large" href="/signup">Open a free beta workspace <span aria-hidden="true">↗</span></Link>
            <InteractiveDemoLink />
          </div>
          <p className="hero-footnote">For freight forwarders, customs brokers and logistics operations teams.</p>
        </div>

        <HeroPacketPreview />
      </section>

      <section className="trust-strip container" id="platform">
        <span>DOCUMENT-FIRST OPERATIONS</span>
        <span>ORGANIZATION-LEVEL ACCESS CONTROL</span>
        <span>HUMAN APPROVAL BEFORE SHIPMENT WRITES</span>
        <span>FREE GLOBAL BETA</span>
      </section>

      <section className="section container" id="workflow">
        <div className="section-heading">
          <div><div className="eyebrow">FROM DOCUMENT TO DECISION</div><h2>Put every shipment packet<br /><span>through one control path.</span></h2></div>
          <p>Trade operations run on documents. Kyrqen brings evidence, data-quality checks, operator decisions and downstream controls into one traceable workflow.</p>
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
        <div className="eyebrow">DETERMINISTIC FREIGHT DOCUMENT VERIFICATION</div>
        <h2>Start with the documents.<br /><span>Build on verified records.</span></h2>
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
