import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Security and data handling",
  description: "Current security controls, data handling boundaries and open configuration items for Kyrqen."
};

const controls = [
  {
    number: "01",
    title: "Workspace separation",
    status: "Configured",
    description: "Row Level Security is enabled on the inspected public-schema tables. Workspace routes also check organization membership and operator roles before sensitive actions."
  },
  {
    number: "02",
    title: "Private source storage",
    status: "Configured",
    description: "The shipment-documents storage bucket is private. The configured object size limit is 4 MB. Authenticated document downloads use short-lived signed access after workspace authorization."
  },
  {
    number: "03",
    title: "Shipment-scoped partner intake",
    status: "Configured",
    description: "Supplier intake links use random bearer tokens. The database stores token hashes, links are scoped to one shipment, and operators can revoke them or set an expiry. Uploads remain pending review."
  },
  {
    number: "04",
    title: "Deterministic document checks",
    status: "Configured",
    description: "The current intake path uses local PDF text parsing, browser-side OCR evidence and freight validation rules. It does not send extracted document text to an external structured extraction provider."
  },
  {
    number: "05",
    title: "Operator approval gate",
    status: "Configured",
    description: "Document intake creates a pending record. An authorized owner, admin or operations user must approve it before the database creates or links an operational shipment record."
  },
  {
    number: "06",
    title: "Source and review history",
    status: "Configured with limits",
    description: "Document SHA-256 fingerprints, field-level source evidence and append-only review events are recorded. The current event ledger is not a cryptographic hash chain and is not presented as independently tamper-proof."
  }
];

const openItems = [
  {
    title: "Compromised-password screening",
    detail: "Supabase leaked-password protection is disabled in the current Auth configuration. Enable it before processing confidential customer accounts."
  },
  {
    title: "Database function grants",
    detail: "The Supabase security review flags three callable SECURITY DEFINER wrappers for manual privilege review. They delegate to private implementation functions and use an empty search_path. Their access decisions still require a complete code review."
  },
  {
    title: "Automatic source retention",
    detail: "A workspace retention_days setting exists, but no active scheduled source deletion job was verified. Do not assume that documents are automatically purged when a retention period ends."
  },
  {
    title: "Independent assurance",
    detail: "No SOC 2 report, ISO 27001 certification, independent penetration test or external security audit has been verified. Kyrqen does not claim those certifications."
  }
];

export default function SecurityPage() {
  return (
    <main className="security-center">
      <header className="security-topbar">
        <Link className="security-brand" href="/">
          <span className="security-brand-mark">K</span>
          <span>kyrqen</span>
        </Link>
        <nav aria-label="Security navigation">
          <Link href="/">Platform</Link>
          <Link href="/login">Sign in</Link>
          <Link href="/signup" className="security-nav-cta">Start workspace</Link>
        </nav>
      </header>

      <div className="security-content">
        <div className="security-status-row">
          <span className="security-beta-status">GLOBAL FREE BETA | FOUNDING PARTNER ACCESS</span>
          <span className="security-reviewed">Configuration review: 9 December 2026</span>
        </div>

        <section className="security-hero">
          <span className="security-kicker">SECURITY AND DATA HANDLING</span>
          <h1>Clear controls. Visible boundaries.</h1>
          <p>
            Kyrqen handles freight documents as private source records. This page separates controls observed in the current configuration from work that remains open. It is an operational disclosure, not a security certification.
          </p>
        </section>

        <section className="security-controls" aria-labelledby="security-controls-title">
          <div className="security-section-heading">
            <div>
              <span className="security-kicker">CURRENT CONFIGURATION</span>
              <h2 id="security-controls-title">Controls in place</h2>
            </div>
            <span className="security-count">06 CONTROL AREAS</span>
          </div>
          <div className="security-control-grid">
            {controls.map((item) => (
              <article className="security-control-card" key={item.number}>
                <div className="security-card-topline">
                  <span>{item.number}</span>
                  <span className="security-state">{item.status}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="security-open-section" aria-labelledby="security-open-title">
          <div className="security-section-heading">
            <div>
              <span className="security-kicker">FOLLOW-UP REQUIRED</span>
              <h2 id="security-open-title">Items not yet closed</h2>
            </div>
            <span className="security-count security-count-review">04 OPEN ITEMS</span>
          </div>
          <div className="security-open-list">
            {openItems.map((item, index) => (
              <article key={item.title}>
                <span className="security-open-index">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.detail}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="security-data-note">
          <span className="security-kicker">DOCUMENT PROCESSING BOUNDARY</span>
          <h2>Where freight data is handled</h2>
          <p>
            The upload route currently uses deterministic parsing and does not call an external text-extraction API. Original source files are stored in Supabase Storage and the application runs on Vercel. Those infrastructure providers still process and host data under their own service terms.
          </p>
          <p>
            Kyrqen does not train its own document model on workspace files. A blanket statement about every infrastructure provider&apos;s use of service metadata or telemetry has not been independently verified, so no broader no-training guarantee is made here.
          </p>
          <p className="security-disclaimer">
            Do not upload confidential customer documents until your organization has approved the applicable hosting, storage, access and retention arrangements.
          </p>
        </section>

        <footer className="security-footer">
          <Link className="security-brand" href="/">
            <span className="security-brand-mark">K</span>
            <span>kyrqen</span>
          </Link>
          <span>Deterministic freight document verification | Operator sign-off required</span>
          <Link href="/signup">Founding partner access</Link>
        </footer>
      </div>
    </main>
  );
}
