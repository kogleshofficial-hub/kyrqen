import type { Metadata } from "next";
import Link from "next/link";
import { PacketWindow, PublicUtilities } from "@/components/public-packet-demo";
import PricingExperience from "@/components/PricingExperience";
import { getBillingMode } from "@/lib/billing/config";
import "./landing.css";
import "./pricing.css";

export const metadata: Metadata = {
  title: "Freight document verification before shipment commit",
  description: "Review Bills of Lading, Commercial Invoices and Packing Lists with source-line evidence, ISO 6346 checks and an explicit human approval gate.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "https://kyrqenpro.vercel.app/",
    siteName: "Kyrqen",
    title: "Kyrqen — Freight document verification",
    description: "Catch shipment-document discrepancies before an authorized operator commits a shipment record."
  }
};

const workflow = [
  { number: "01", title: "Upload the packet", description: "Bring Bills of Lading, invoices and packing lists into one organization review lane." },
  { number: "02", title: "Review flagged exceptions", description: "Check container identifiers and cross-document values, with source page and line evidence where matched." },
  { number: "03", title: "Approve and commit", description: "An authorized operator verifies the source record and approves it before the shipment ledger is written." }
];

const safeguards = [
  { title: "Role-based organization access", description: "Supabase Auth sessions and organization membership checks govern access to workspace records." },
  { title: "Database tenant isolation", description: "PostgreSQL Row-Level Security policies scope records to the authenticated organization." },
  { title: "Private source documents", description: "PDFs are stored in a private Supabase Storage bucket and served through authenticated, short-lived signed URLs." },
  { title: "Transactional approval gate", description: "The server and database re-check required fields and ISO 6346 container digits before an approval writes a shipment." }
];

function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Kyrqen home">
      <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
      <span>Kyrqen</span>
    </Link>
  );
}

export default function HomePage() {
  const billingMode = getBillingMode();
  return (
    <main className="marketing-shell">
      <header className="site-header">
        <div className="site-header-inner">
          <Brand />
          <nav className="site-nav" aria-label="Main navigation">
            <a href="#product">Product</a>
            <a href="#how-it-works">How it works</a>
            <Link href="/security">Security</Link>
            <Link href="/pricing">Pricing</Link>
          </nav>
          <div className="header-actions">
            <Link className="header-pricing" href="/pricing">Pricing</Link>
            <Link className="header-signin" href="/login">Sign in</Link>
            <Link className="button button-dark button-small" href="/signup">Open workspace</Link>
          </div>
        </div>
      </header>

      <section className="hero-wrap">
        <div className="hero container">
          <div className="hero-copy">
            <p className="eyebrow">Freight Document Verification</p>
            <h1>Catch shipment errors before the container sails.</h1>
            <p className="hero-lede">
              Kyrqen cross-checks Bills of Lading, Commercial Invoices and Packing Lists line-by-line—flagging container check-digit errors and weight discrepancies before your team commits a shipment.
            </p>
            <div className="hero-actions">
              <Link className="button button-dark button-large" href="/signup">Start free workspace</Link>
              <a className="button button-light button-large" href="#how-it-works">See how it works</a>
            </div>
            <p className="trust-line">Built for freight forwarders and customs brokers <span>·</span> Source-line evidence <span>·</span> Human sign-off before commit</p>
          </div>
          <div className="hero-aside" aria-label="Product summary">
            <div className="hero-aside-rule" />
            <p className="hero-aside-label">A controlled review path</p>
            <div className="hero-aside-row"><span>01</span><div className="hero-aside-row-content"><strong>Source documents</strong><small><span aria-hidden="true">·</span> PDF intake</small></div></div>
            <div className="hero-aside-row"><span>02</span><div className="hero-aside-row-content"><strong>Field evidence</strong><small><span aria-hidden="true">·</span> Page and line</small></div></div>
            <div className="hero-aside-row"><span>03</span><div className="hero-aside-row-content"><strong>Operator decision</strong><small><span aria-hidden="true">·</span> Approve or reject</small></div></div>
            <p className="hero-aside-note">Extraction creates a reviewable draft. It does not create a shipment by itself.</p>
          </div>
        </div>
      </section>

      <section className="section product-section" id="product">
        <div className="container">
          <div className="section-heading section-heading-wide">
            <div><p className="eyebrow">Product proof</p><h2>One packet. One review window.</h2></div>
            <p>Explore fictional shipment data to see how source documents, extracted fields and review exceptions stay connected.</p>
          </div>
          <PacketWindow />
          <p className="demo-disclaimer">Illustrative sample only. The figures and documents below are fictional; validation is a data-quality aid, not proof of equipment identity, customs compliance or cargo clearance.</p>
        </div>
      </section>

      <section className="section workflow-section" id="how-it-works">
        <div className="container">
          <div className="section-heading"><div><p className="eyebrow">How it works</p><h2>One controlled path from PDF to shipment record.</h2></div></div>
          <div className="workflow-grid">
            {workflow.map((item) => (
              <article className="workflow-item" key={item.number}>
                <span className="step-number">{item.number}</span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section utility-section" id="utilities">
        <div className="container">
          <div className="section-heading">
            <div><p className="eyebrow">Operational utilities</p><h2>Check a container. Estimate review effort.</h2></div>
            <p>Validate a container number on the spot or estimate your team&apos;s monthly manual review hours.</p>
          </div>
          <PublicUtilities />
        </div>
      </section>

      <PricingExperience billingMode={billingMode} variant="home" />

      <section className="section security-section" id="security">
        <div className="container security-layout">
          <div className="security-intro">
            <p className="eyebrow">Built for regulated trade</p>
            <h2>Clear boundaries. Explicit responsibility.</h2>
            <p>Kyrqen uses layered product safeguards to protect organization records and keep shipment approval in the hands of an authorized operator.</p>
            <Link className="text-link" href="/security">Read the technical safeguards <span aria-hidden="true">→</span></Link>
          </div>
          <div className="safeguard-grid">
            {safeguards.map((item, index) => (
              <article className="safeguard-card" key={item.title}>
                <span className="safeguard-index">0{index + 1}</span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </div>
        <div className="container">
          <p className="security-disclosure">These are product safeguards, not a claim of SOC 2 certification, ISO certification or an independent security audit. Organizations should complete their own security and procurement review before using real customer documents.</p>
        </div>
      </section>

      <section className="proof-strip-section" aria-label="Freight workflow credibility">
        <div className="container proof-strip">
          <div className="proof-strip-copy">
            <p className="eyebrow">Built for freight operators</p>
            <h2>Designed around ASEAN and global FCL/Air documentation workflows.</h2>
            <p>Container check-digit validation and Bill of Lading-to-Packing List weight comparisons surface discrepancies for operator review ahead of carrier cut-off.</p>
          </div>
          <div className="proof-points" aria-label="Product principles">
            <div className="proof-point"><strong>Zero</strong><span>automated ledger writes</span></div>
            <div className="proof-point"><strong>Source-line</strong><span>PDF evidence where matched</span></div>
            <div className="proof-point"><strong>Free beta</strong><span>workspace evaluation</span></div>
          </div>
        </div>
      </section>

      <section className="section closing-section">
        <div className="container closing-panel">
          <div>
            <p className="eyebrow">A clearer review lane</p>
            <h2>Eliminate manual cross-checking on your next shipment.</h2>
            <p>Start with a sample packet, inspect the evidence and keep the final decision with your operations team.</p>
          </div>
          <div className="closing-actions"><Link className="button button-dark button-large" href="/signup">Start free workspace <span aria-hidden="true">→</span></Link><p className="closing-microcopy">No credit card required · Test with sample packets in 30 seconds</p></div>
        </div>
      </section>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div className="footer-brand"><Brand /><span>Freight document verification</span></div>
          <nav className="footer-links" aria-label="Footer">
            <Link href="/pricing">Pricing</Link><Link href="/security">Security</Link><Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link><Link href="/dpa">DPA</Link><Link href="/docs">Documentation</Link>
            <Link href="/changelog">Changelog</Link><Link href="/status">Status</Link><Link href="/contact">Contact</Link>
          </nav>
          <span className="footer-copyright">© 2026 Kyrqen</span>
        </div>
      </footer>
    </main>
  );
}
