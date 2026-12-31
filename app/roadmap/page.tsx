import type { Metadata } from "next";
import Link from "next/link";
import "./../kyrqen-refresh.css";
import "./../kyrqen-global.css";

export const metadata: Metadata = {
  title: "Global Roadmap | Kyrqen",
  description: "A transparent view of Kyrqen's planned trade-document and cross-border workflow development."
};

const roadmapItems = [
  {
    stage: "Under development",
    title: "Customs Pre-Flight · HS Rules",
    description: "Expand source-backed pre-flight checks around configured tariff references and trade-risk rules. Findings remain advisory and require qualified human review."
  },
  {
    stage: "Planned",
    title: "SWIFT MT700 · Letter of Credit Review",
    description: "Extend documentary-credit comparisons against approved shipment evidence, with explicit treatment of missing, ambiguous and non-matching fields."
  },
  {
    stage: "Planned",
    title: "Demurrage Free-Time Watches",
    description: "Add evidence-aware watches for configured free-time and carrier milestones where source events and customer setup are available."
  },
  {
    stage: "Planned",
    title: "Kyrqen Trust Passports",
    description: "Develop shareable packet review records with visible evidence, correction history and clear boundaries between packet status and supplier reputation."
  }
];

export default function RoadmapPage() {
  return (
    <main className="kyrqen-home">
      <header className="kr-site-header">
        <div className="kr-container kr-header-inner">
          <Link className="kr-brand" href="/">
            <span className="kr-brand-mark" aria-hidden="true"><i /><i /><i /></span>
            <span className="kr-brand-word">Kyrqen</span>
          </Link>
          <nav className="kr-nav" aria-label="Roadmap navigation">
            <Link href="/">Home</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/security">Security</Link>
            <Link href="/changelog">Changelog</Link>
          </nav>
          <div className="kr-header-actions">
            <Link className="kr-signin-link" href="/login">Sign in</Link>
            <Link className="kr-button kr-button-primary kr-header-cta" href="/signup">Start free workspace →</Link>
          </div>
        </div>
      </header>
      <section className="kr-hero">
        <div className="kr-container kr-hero-copy">
          <p className="kr-eyebrow"><span className="kr-eyebrow-line" /> GLOBAL PRODUCT ROADMAP</p>
          <h1>Built around <em>evidence, not promises.</em></h1>
          <p className="kr-hero-lede">This roadmap separates current product workflows from planned capabilities. Dates and release commitments are not published until scope, validation and operational readiness are confirmed.</p>
        </div>
      </section>
      <section className="kr-section kr-capabilities-section">
        <div className="kr-container">
          <div className="kr-section-heading">
            <div><p className="kr-eyebrow">NEXT DEVELOPMENT AREAS</p><h2>What comes <em>after packet verification.</em></h2></div>
            <p>Each workstream will be introduced with clear scope, evidence requirements and human approval boundaries.</p>
          </div>
          <div className="kr-roadmap-list">
            {roadmapItems.map((item, index) => (
              <article className="kr-roadmap-item" key={item.title}>
                <span className="kr-roadmap-index">0{index + 1}</span>
                <div><span className="kr-roadmap-stage">{item.stage}</span><h3>{item.title}</h3><p>{item.description}</p></div>
              </article>
            ))}
          </div>
          <div className="kr-roadmap-banner">
            <div><span className="kr-label">CURRENT PRODUCT PRINCIPLE</span><p><strong>Draft first. Verify next. Commit last.</strong> Planned capability does not mean a feature is available in the current workspace.</p></div>
            <Link className="kr-roadmap-link" href="/signup">Explore Global Beta <span aria-hidden="true">→</span></Link>
          </div>
        </div>
      </section>
      <footer className="kr-footer">
        <div className="kr-container kr-footer-inner">
          <div className="kr-footer-brand"><Link className="kr-brand" href="/"><span className="kr-brand-word">Kyrqen</span></Link><small>Global maritime &amp; cross-border trade verification.</small></div>
          <nav aria-label="Footer navigation">
            <Link href="/">Home</Link><Link href="/pricing">Pricing</Link><Link href="/security">Security</Link><Link href="/docs">Documentation</Link><Link href="/changelog">Changelog</Link><Link href="/contact">Contact</Link>
          </nav>
          <span className="kr-copyright">© {new Date().getFullYear()} Kyrqen</span>
        </div>
      </footer>
    </main>
  );
}
