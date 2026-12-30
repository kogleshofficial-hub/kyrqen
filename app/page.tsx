import type { Metadata } from "next";
import Link from "next/link";
import { DemoVideoModal } from "@/components/DemoVideoModal";
import { PublicReviewWorkbench } from "@/components/PublicReviewWorkbench";
import { InstantCheckBar } from "@/components/InstantCheckBar";
import "./kyrqen-refresh.css";

export const metadata: Metadata = {
  title: "Kyrqen. Catch the mistake before the ship sails.",
  description: "Review freight documents, compare source evidence and catch shipment data issues before an operator approves the packet.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "https://kyrqenpro.vercel.app/",
    siteName: "Kyrqen",
    title: "Kyrqen. Catch the mistake before the ship sails.",
    description: "Check freight paperwork against source evidence. Fix the mismatch before an authorized operator approves the shipment."
  }
};

const liveCapabilities = [
  {
    number: "01",
    title: "Document intake and extraction",
    description: "Upload supported Bills of Lading, Commercial Invoices, Packing Lists and other trade documents. Review extracted values before they become shipment records."
  },
  {
    number: "02",
    title: "Container number checks",
    description: "Run the ISO 6346 check-digit calculation and inspect the supplied and calculated digits. A matching digit is not proof of physical equipment identity."
  },
  {
    number: "03",
    title: "Cross-document review",
    description: "Compare supported fields across the current packet and surface differences such as gross-weight gaps for an operator to investigate."
  },
  {
    number: "04",
    title: "Source evidence and human approval",
    description: "Keep extracted values tied to available page and line evidence. An authorized operator reviews, resolves and approves the shipment."
  }
];

const betaCapabilities = [
  {
    title: "Customs pre-flight and HS review",
    description: "Workspace users can review imported tariff references, configured trade-risk rules and document pre-flight findings. Results are decision support, not a customs ruling or guaranteed classification."
  },
  {
    title: "Financial and free-time protection",
    description: "Operators can record source-backed charges, review tariff and risk rules, and configure shipment free-time watches. Outcomes depend on verified source events, dates and customer configuration; Kyrqen does not waive charges."
  },
  {
    title: "Documentary-credit review",
    description: "Compare pasted SWIFT MT700 text with approved shipment evidence for supported fields. Missing or ambiguous evidence remains unassessed or requires review; this is not a UCP 600 opinion, bank examination or guarantee of acceptance."
  },
  {
    title: "Supplier evidence signals",
    description: "Workspace-local shipper profiles surface patterns from linked shipments, reviewed documents and open discrepancies. Signals are suppressed below the sample threshold and are not an independent supplier rating or certification."
  },
  {
    title: "Carrier invoice audit and cost recovery",
    description: "Compare a recorded quote with a vendor charge only when there is one unambiguous match, then prepare an unsent clarification. Pass-through amounts stay grouped by currency; an authorized operator may record a customer invoice reference. Kyrqen does not issue invoices or confirm payment."
  },
  {
    title: "Air freight and connected intake",
    description: "Air Waybill handling is partial. Inbound email routing requires a verified receiving domain and configured provider credentials; post-approval connections also need customer-specific setup and testing."
  }
];

const plannedCapabilities = [
  {
    title: "Kyrqen Trust Passport",
    description: "A shareable packet review summary with visible reasons, correction history and a supplier self-check link. Supplier-level scoring will wait for enough verified history."
  },
  {
    title: "One Truth Sheet and Booking Guard",
    description: "Create consistent document drafts from shared shipment data, then compare booking details with the final source documents."
  },
  {
    title: "Mistake Memory and Cost Clock",
    description: "Surface recurring supplier issues and configured carrier deadlines when reliable customer history and source times are available."
  },
  {
    title: "Kyrqen Seal and QR integrity check",
    description: "Verify whether a reviewed file changed after checking. File integrity is not proof that the physical cargo or its contents are genuine."
  }
];

const safeguards = [
  ["Role-based organization access", "Sign-in and organization membership checks control who can open workspace records."],
  ["PostgreSQL Row-Level Security", "Database policies isolate organization records from other workspaces."],
  ["Private source documents", "Uploaded PDFs are stored in a private Supabase Storage bucket and served through authenticated, short-lived links."],
  ["Transactional approval gate", "Server and database checks protect the approval step. Extraction alone does not commit a shipment."]
];

function Brand() {
  return (
    <Link className="kr-brand" href="/" aria-label="Kyrqen home">
      <span className="kr-brand-mark" aria-hidden="true">K</span>
      <span>Kyrqen</span>
    </Link>
  );
}

export default function HomePage() {
  const linkedinUrl = process.env.NEXT_PUBLIC_LINKEDIN_URL;

  return (
    <main className="kyrqen-home">
      <header className="kr-site-header">
        <div className="kr-container kr-header-inner">
          <Brand />
          <nav className="kr-nav" aria-label="Main navigation">
            <a href="#how-it-works">How It Works</a>
            <a href="#review-workbench">Live Sample</a>
            <Link href="/security">Security</Link>
            <Link href="/pricing">Pricing</Link>
          </nav>
          <div className="kr-header-actions">
            <Link className="kr-signin-link" href="/login">Sign in</Link>
            <Link className="kr-button kr-button-primary kr-header-cta" href="/signup">Start free workspace <span aria-hidden="true">→</span></Link>
          </div>
        </div>
      </header>

      <section className="kr-hero">
        <div className="kr-container kr-hero-grid">
          <div className="kr-hero-copy">
            <p className="kr-eyebrow"><span className="kr-eyebrow-line" /> Kyrqen. Catch the mistake before the ship sails.</p>
            <h1>Catch the mistake <em>before the ship sails.</em></h1>
            <p className="kr-hero-lede">Upload a Bill of Lading, Commercial Invoice and Packing List. Kyrqen checks supported shipment fields across the packet, then links available flags to source evidence for an operator to verify before approval.</p>
            <div className="kr-hero-actions">
              <a className="kr-button kr-button-primary kr-button-large" href="#review-workbench">Try a sample, no signup <span aria-hidden="true">↓</span></a>
              <DemoVideoModal videoUrl={process.env.NEXT_PUBLIC_DEMO_VIDEO_URL} />
            <InstantCheckBar />
            </div>
            <p className="kr-trust-strip">Built for freight forwarders, customs brokers and export clerks <span>·</span> Source evidence where available <span>·</span> Human sign-off before commit</p>
          </div>
          <aside className="kr-hero-aside" aria-label="Kyrqen review sequence">
            <div className="kr-aside-top"><span className="kr-label">THE REVIEW LOOP</span><span className="kr-live-indicator"><i /> HUMAN-LED</span></div>
            <div className="kr-aside-sequence">
              <div><span>01</span><strong>Check</strong><small>Compare source documents</small></div>
              <b aria-hidden="true">↓</b>
              <div><span>02</span><strong>Score</strong><small>Show the reason behind each signal</small></div>
              <b aria-hidden="true">↓</b>
              <div><span>03</span><strong>Fix</strong><small>Prepare a correction request</small></div>
              <b aria-hidden="true">↓</b>
              <div><span>04</span><strong>Share</strong><small>Keep the decision with an operator</small></div>
            </div>
            <div className="kr-aside-footer"><strong>Draft first. Verify next. Commit last.</strong><span>The demo illustrates a review path. It does not approve a live shipment.</span></div>
          </aside>
        </div>
      </section>

      <section className="kr-section kr-product-section" id="product">
        <div className="kr-container">
          <div className="kr-section-heading">
            <div><p className="kr-eyebrow">PRODUCT PROOF / INTERACTIVE SAMPLE</p><h2>One screen. Three jobs.<br /><em>No mystery status.</em></h2></div>
            <p>Open a sample file, see the source excerpt behind a finding, then draft a correction request. Every value below is fictional and stays inside this browser demo.</p>
          </div>
          <div id="review-workbench" className="kr-workbench-anchor"><PublicReviewWorkbench /></div>
          <p className="kr-disclaimer">DEMO-OCEAN-0148 is an illustrative sample, not a live shipment. The public workbench performs no document upload, supplier scoring, message delivery, approval or production database write.</p>
        </div>
      </section>

      <section className="kr-section kr-workflow-section" id="how-it-works">
        <div className="kr-container">
          <div className="kr-section-heading kr-section-heading-tight">
            <div><p className="kr-eyebrow">THE OPERATIONAL PATH</p><h2>From loose files<br /><em>to a reviewed packet.</em></h2></div>
            <p>Automation prepares the evidence. People resolve uncertainty and make the shipment decision.</p>
          </div>
          <div className="kr-steps-grid">
            <article><span>01 / INTAKE</span><h3>Bring the documents together.</h3><p>Upload supported PDFs into a workspace with organization-level access controls.</p></article>
            <article><span>02 / REVIEW</span><h3>Follow each flag to its source.</h3><p>Inspect extracted fields, document differences and available page or line evidence.</p></article>
            <article><span>03 / DECIDE</span><h3>Approve only after verification.</h3><p>Resolve the findings and let an authorized operator approve the record.</p></article>
          </div>
        </div>
      </section>

      <section className="kr-section kr-capabilities-section" id="capabilities">
        <div className="kr-container">
          <div className="kr-section-heading">
            <div><p className="kr-eyebrow">PRODUCT CAPABILITIES</p><h2>What works now.<br /><em>What is still being built.</em></h2></div>
            <p>Each module is labelled by its current maturity. A roadmap item is not presented as a working feature.</p>
          </div>
          <div className="kr-capability-group">
            <div className="kr-capability-group-head"><span className="kr-state-label kr-state-live">LIVE IN BETA</span><p>Available workflows in the current product.</p></div>
            <div className="kr-capability-grid">
              {liveCapabilities.map((item) => <article className="kr-capability-card" key={item.number}><span>{item.number}</span><h3>{item.title}</h3><p>{item.description}</p></article>)}
            </div>
          </div>
          <div className="kr-capability-group">
            <div className="kr-capability-group-head"><span className="kr-state-label kr-state-rollout">ROLLING OUT IN BETA</span><p>Available in parts of the product; coverage is still being expanded.</p></div>
            <div className="kr-capability-grid kr-capability-grid-three">
              {betaCapabilities.map((item, index) => <article className="kr-capability-card" key={item.title}><span>0{index + 5}</span><h3>{item.title}</h3><p>{item.description}</p></article>)}
            </div>
          </div>
          <div className="kr-capability-group">
            <div className="kr-capability-group-head"><span className="kr-state-label kr-state-planned">PLANNED MODULES</span><p>Roadmap concepts; not represented as live functionality.</p></div>
            <div className="kr-capability-grid kr-capability-grid-four">
              {plannedCapabilities.map((item, index) => <article className="kr-capability-card kr-capability-card-muted" key={item.title}><span>{String(index + 11).padStart(2, "0")}</span><h3>{item.title}</h3><p>{item.description}</p></article>)}
            </div>
          </div>
          <div className="kr-passport-explainer">
            <div><span className="kr-label">THE KYRQEN TRUST PASSPORT</span><h3>Check → Score → Fix → Share.</h3><p>The planned Passport will explain packet-level Green, Amber or Red signals and let a supplier share the reviewed packet. A supplier-level score will only appear when there is enough verified history to support it — no invented reputation number.</p></div>
            <span className="kr-passport-preview"><i className="kr-status-dot kr-dot-amber" /> Passport preview<br /><strong>AMBER / SAMPLE</strong><small>Reason visible · Supplier score not issued</small></span>
          </div>
        </div>
      </section>

      <section className="kr-pilot-section">
        <div className="kr-container kr-pilot-panel">
          <div><p className="kr-eyebrow">MALAYSIA ↔ SINGAPORE PILOT</p><h2>Free for shippers.<br /><em>Built with five forwarders.</em></h2><p>Test Kyrqen free during Global Beta. Shippers can check their own papers free; forwarders get hands-on pilot setup in exchange for direct, honest feedback.</p></div>
          <div className="kr-pilot-actions"><Link className="kr-button kr-button-primary kr-button-large" href="/signup">Start free workspace <span aria-hidden="true">→</span></Link><Link className="kr-text-link" href="/pricing">View planned pricing <span aria-hidden="true">↗</span></Link><small>Five Malaysia–Singapore forwarder pilot setups are being opened.</small></div>
        </div>
      </section>

      <section className="kr-section kr-trust-section" id="trust">
        <div className="kr-container">
          <div className="kr-section-heading">
            <div><p className="kr-eyebrow">TRUST, TRANSPARENCY & ACCOUNTABILITY</p><h2>Show the evidence.<br /><em>Publish the numbers later.</em></h2></div>
            <p>No synthetic accuracy claims, invented customer stories or unverified savings figures. Pilot benchmark results will be published when the underlying packets have been audited.</p>
          </div>
          <div className="kr-ledger">
            <div className="kr-ledger-top"><div><span className="kr-label">PUBLIC ACCURACY TEST LEDGER</span><h3>Pilot benchmark in progress</h3></div><span className="kr-ledger-status">NOT YET PUBLISHED</span></div>
            <div className="kr-ledger-grid">
              <div><span>Packets checked</span><strong>—</strong><small>Awaiting verified pilot set</small></div>
              <div><span>Errors caught</span><strong>—</strong><small>Awaiting source adjudication</small></div>
              <div><span>Errors missed</span><strong>—</strong><small>Awaiting independent review</small></div>
            </div>
            <p>Real audit counts from the Malaysia–Singapore pilot will appear here once the test set, reviewer decisions and calculation method are documented.</p>
          </div>

          <div className="kr-about-grid">
            <article className="kr-about-card">
              <span className="kr-label">WHO IS BEHIND KYRQEN</span>
              <h3>Built independently in Malaysia.</h3>
              <p>Kyrqen is an independent freight-tech platform built in Negeri Sembilan, Malaysia, focused first on the MYPKG Port Klang ↔ SGSIN Singapore corridor and wider trade workflows.</p>
              <a href={"mailto:" + (process.env.NEXT_PUBLIC_CONTACT_EMAIL || "koglesh.kyrqen@gmail.com")}>{process.env.NEXT_PUBLIC_CONTACT_EMAIL || "koglesh.kyrqen@gmail.com"}</a>
              {linkedinUrl ? <a href={linkedinUrl} target="_blank" rel="noreferrer">Founder profile on LinkedIn ↗</a> : <small>Founder LinkedIn link will be added when the public profile URL is configured.</small>}
            </article>
            <article className="kr-about-card kr-security-card">
              <span className="kr-label">SECURITY SAFEGUARDS</span>
              <h3>Controls that protect the review path.</h3>
              <div className="kr-safeguard-list">
                {safeguards.map((item) => <div key={item[0]}><strong>{item[0]}</strong><p>{item[1]}</p></div>)}
              </div>
              <p className="kr-certification-note">These are product safeguards, not a claim of SOC 2, ISO certification or an independent security audit.</p>
              <Link className="kr-text-link" href="/security">Read the security overview <span aria-hidden="true">→</span></Link>
            </article>
          </div>
        </div>
      </section>

      <section className="kr-closing-section">
        <div className="kr-container kr-closing-panel">
          <div><p className="kr-eyebrow">BEFORE THE NEXT SHIPMENT</p><h2>Catch the mismatch.<br /><em>Keep the decision human.</em></h2><p>Start with the sample, or create a free workspace to test the workflows available during Global Beta.</p></div>
          <div><Link className="kr-button kr-button-primary kr-button-large" href="/signup">Open a free workspace <span aria-hidden="true">→</span></Link><small>No credit card. No billing during Global Beta.</small></div>
        </div>
      </section>

      <footer className="kr-footer">
        <div className="kr-container kr-footer-inner">
          <div><Brand /><small>Freight paperwork. Reviewed before commit.</small></div>
          <nav aria-label="Footer navigation">
            <Link href="/pricing">Pricing</Link><Link href="/security">Security</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/dpa">DPA</Link><Link href="/docs">Docs</Link><Link href="/network">Trade network</Link><Link href="/changelog">Changelog</Link><Link href="/status">Status</Link><Link href="/contact">Contact</Link>
          </nav>
          <span>© 2026 Kyrqen</span>
        </div>
      </footer>
    </main>
  );
}
