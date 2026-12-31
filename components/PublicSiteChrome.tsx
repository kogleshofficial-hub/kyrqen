import Link from "next/link";

function Brand() {
  return (
    <Link className="kr-brand" href="/" aria-label="Kyrqen home">
      <span className="kr-brand-mark" aria-hidden="true"><i /><i /><i /></span>
      <span className="kr-brand-word">Kyrqen</span>
    </Link>
  );
}

export function PublicSiteHeader() {
  return (
    <header className="kr-site-header">
      <div className="kr-container kr-header-inner">
        <div className="kr-header-brand">
          <Brand />
          <span className="kr-global-badge"><i /> GLOBAL BETA</span>
        </div>
        <nav className="kr-nav" aria-label="Main navigation">
          <Link href="/#how-it-works">How It Works</Link>
          <Link href="/#interactive-workbench">Interactive Workbench</Link>
          <Link href="/#capabilities">Capabilities</Link>
          <Link href="/security">Security</Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/roadmap">Roadmap</Link>
        </nav>
        <div className="kr-header-actions">
          <Link className="kr-signin-link" href="/login">Sign in</Link>
          <Link className="kr-button kr-button-primary kr-header-cta" href="/signup">Start free workspace <span aria-hidden="true">→</span></Link>
        </div>
      </div>
    </header>
  );
}

export function PublicSiteFooter() {
  return (
    <footer className="kr-footer">
      <div className="kr-container kr-footer-inner">
        <div className="kr-footer-brand">
          <Brand />
          <small>Global maritime &amp; cross-border trade verification.</small>
        </div>
        <p className="kr-operational-notice">
          <strong>Operational Notice:</strong> Kyrqen provides deterministic verification and decision-support tooling for international trade documentation. It does not issue customs rulings, execute carrier VGM filings, or replace licensed brokerage review. All shipment approvals require authorized human sign-off.
        </p>
        <nav aria-label="Footer navigation">
          <Link href="/pricing">Pricing</Link>
          <Link href="/security">Security</Link>
          <Link href="/roadmap">Roadmap</Link>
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
  );
}
