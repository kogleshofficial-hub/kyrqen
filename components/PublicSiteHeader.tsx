import Link from "next/link";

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
          <Link href="/#roadmap">Roadmap</Link>
        </nav>
        <div className="kr-header-actions">
          <Link className="kr-signin-link" href="/login">Sign in</Link>
          <Link className="kr-button kr-button-primary kr-header-cta" href="/signup">Start free workspace <Arrow /></Link>
        </div>
      </div>
    </header>
  );
}
