import type { ReactNode } from "react";
import Link from "next/link";

export function MarketingPage({eyebrow,title,description,children}:{eyebrow:string;title:string;description:string;children:ReactNode}) {
  return (
    <main className="public-page-shell">
      <header className="site-header"><div className="site-header-inner">
        <Link className="brand" href="/" aria-label="Kyrqen home"><span className="brand-mark" aria-hidden="true"><i/><i/><i/></span><span>Kyrqen</span></Link>
        <nav className="site-nav" aria-label="Main navigation"><Link href="/#product">Product</Link><Link href="/#how-it-works">How it works</Link><Link href="/security">Security</Link><Link href="/pricing">Pricing</Link></nav>
        <div className="header-actions"><Link className="header-signin" href="/login">Sign in</Link><Link className="button button-dark button-small" href="/signup">Open workspace</Link></div>
      </div></header>
      <section className="public-page-hero container"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{description}</p></section>
      <section className="public-page-content container">{children}</section>
      <footer className="site-footer"><div className="container footer-inner">
        <div className="footer-brand"><Link className="brand" href="/"><span className="brand-mark" aria-hidden="true"><i/><i/><i/></span><span>Kyrqen</span></Link><span>Freight document verification</span></div>
        <nav className="footer-links" aria-label="Footer">
          <Link href="/pricing">Pricing</Link><Link href="/security">Security</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/dpa">DPA</Link><Link href="/docs">Documentation</Link><Link href="/changelog">Changelog</Link><Link href="/status">Status</Link><Link href="/contact">Contact</Link>
        </nav><span className="footer-copyright">© 2026 Kyrqen</span>
      </div></footer>
    </main>
  );
}
