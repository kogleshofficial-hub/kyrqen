import Link from "next/link";

function Brand() {
  return (
    <Link className="kr-brand" href="/" aria-label="Kyrqen home">
      <span className="kr-brand-mark" aria-hidden="true"><i /><i /><i /></span>
      <span className="kr-brand-word">Kyrqen</span>
    </Link>
  );
}

export function PublicSiteFooter() {
  return (
    <footer className="kr-footer">
      <div className="kr-container kr-footer-inner">
        <div className="kr-footer-brand">
          <Brand />
          <small>Freight document checks for shipping teams.</small>
        </div>
        <p className="kr-operational-notice">Before sending a shipment, check the original files. Kyrqen points out possible mistakes, but your team must confirm the details and approve each shipment.</p>
        <nav aria-label="Footer navigation">
          <Link href="/pricing">Pricing</Link>
          <Link href="/security">Security</Link>
          <Link href="/roadmap">Roadmap</Link>
          <Link href="/documentation">Documentation</Link>
          <Link href="/changelog">Changelog</Link>
          <Link href="/status">Status</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/dpa">DPA</Link>
          <Link href="/contact">Contact</Link>
        </nav>
        <span className="kr-copyright">© 2027 Kyrqen</span>
      </div>
    </footer>
  );
}
