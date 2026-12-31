import type { Metadata } from "next";
import Link from "next/link";
import { PublicSiteHeader } from "@/components/PublicSiteHeader";
import { PublicSiteFooter } from "@/components/PublicSiteFooter";

export const metadata: Metadata = {
  title: "Security Architecture & Data Boundaries",
  description: "Kyrqen's browser-local PDF checks, authenticated workspace storage, organization isolation and human approval controls.",
  alternates: { canonical: "/security" }
};

const safeguards = [
  {
    number: "01",
    icon: "ID",
    title: "Identity & Membership",
    description: "Supabase Auth provides email/password sign-in and server-validated sessions. Workspace queries also verify organization membership and the operator role required for the requested action."
  },
  {
    number: "02",
    icon: "RLS",
    title: "Tenant Isolation (PostgreSQL RLS)",
    description: "PostgreSQL Row-Level Security policies scope organization data at the database layer. Application access checks add a second boundary; every new table and policy still requires review to preserve tenant isolation."
  },
  {
    number: "03",
    icon: "PDF",
    title: "Private Document Storage",
    description: "Original Bills of Lading, Commercial Invoices and Packing Lists are stored in a private Supabase Storage bucket. Downloads pass through authenticated routes and short-lived signed URLs rather than public file links."
  },
  {
    number: "04",
    icon: "✓",
    title: "Transactional Approval Boundary",
    description: "Extraction creates an unverified pending draft only. Server and database checks validate required fields and ISO 6346 check digits where applicable. An authorized workspace role must explicitly approve before the shipment record is committed."
  },
  {
    number: "05",
    icon: "TXT",
    title: "Browser-First Privacy Boundaries",
    description: "Local Mode reads PDF text in the browser and does not send the PDF to Kyrqen or store it in a workspace. Optional scanned-page OCR runs in the browser after the user enables it; the browser downloads the OCR script and language data. The separate authenticated workspace upload flow sends the chosen PDF to Kyrqen's private storage for an auditable draft. If hosted structuring is configured, it receives extracted text candidates rather than the original PDF bytes. Low-text scans still require operator review."
  },
  {
    number: "06",
    icon: "!",
    title: "Honest Assurance & Scope",
    description: "Kyrqen does not claim SOC 2, ISO 27001, independent security-audit or third-party penetration-test certification during Global Beta. Security controls are implemented in the application and database architecture; independent assurance remains a separate step."
  }
];

export default function SecurityPage() {
  return (
    <main className="kr-security-page">
      <PublicSiteHeader />
      <section className="kr-security-hero">
        <div className="kr-container kr-security-hero-inner">
          <span className="kr-security-eyebrow">SECURITY ARCHITECTURE &amp; DATA BOUNDARIES</span>
          <h1>Safeguards designed around explicit access and human review.</h1>
          <p>How Kyrqen isolates organization workspaces, protects source shipping documents, and enforces role-checked operator sign-off.</p>
        </div>
      </section>

      <section className="kr-container kr-security-content" aria-label="Architectural safeguards">
        <div className="kr-security-grid">
          {safeguards.map((item) => (
            <article className="kr-security-card" key={item.number}>
              <div className="kr-security-card-top">
                <span className="kr-security-icon" aria-hidden="true">{item.icon}</span>
                <span className="kr-security-number">{item.number} / 06</span>
              </div>
              <h2>{item.number} · {item.title}</h2>
              <p>{item.description}</p>
            </article>
          ))}
        </div>

        <aside className="kr-security-cta">
          <div>
            <span className="kr-security-eyebrow">GLOBAL BETA · OPEN TECHNICAL REVIEW</span>
            <h2>Questions about the architecture?</h2>
            <p>Review the public technical material or contact the engineering team about security scope and responsible disclosure. Do not email passwords, API keys or customer documents.</p>
          </div>
          <div className="kr-security-cta-actions">
            <Link className="kr-button kr-button-primary" href="/signup">Start free workspace <span aria-hidden="true">→</span></Link>
            <Link className="kr-button kr-button-secondary" href="/docs">Review Technical Architecture</Link>
            <a className="kr-security-email" href="mailto:koglesh.kyrqen@gmail.com">Contact Security · koglesh.kyrqen@gmail.com</a>
          </div>
        </aside>
      </section>
      <PublicSiteFooter />
    </main>
  );
}
