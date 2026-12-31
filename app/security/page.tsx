import type { Metadata } from "next";
import Link from "next/link";
import { PublicSiteFooter, PublicSiteHeader } from "@/components/PublicSiteChrome";
import "../kyrqen-refresh.css";
import "../kyrqen-global.css";
import "../public-page-polish.css";

export const metadata: Metadata = {
  title: "Security architecture and data boundaries | Kyrqen",
  description: "How Kyrqen isolates organization workspaces, protects source shipping documents, and enforces role-checked operator sign-off.",
  alternates: { canonical: "/security" }
};

const safeguards = [
  { number: "01", icon: "◈", title: "Identity & Membership", description: "Supabase Auth provides email/password sign-in and server-validated sessions. Every workspace query verifies organization membership and operator role." },
  { number: "02", icon: "▦", title: "Tenant Isolation (PostgreSQL RLS)", description: "Database-level Row-Level Security policies enforce strict organization boundaries so one company can never read or modify another company's shipments." },
  { number: "03", icon: "▤", title: "Private Document Storage", description: "Original Bills of Lading, Commercial Invoices, and Packing Lists stay in private encrypted storage buckets and are served strictly via short-lived authenticated signed URLs." },
  { number: "04", icon: "✓", title: "Transactional Approval Boundary", description: "Extraction creates an unverified draft only. Database constraints verify required fields and ISO 6346 container check digits, and an authorized operator role must explicitly sign off before commit." },
  { number: "05", icon: "⌘", title: "Data Processing Boundaries", description: "PDF text is parsed deterministically in the browser/server. Optional structured extraction sends extracted text candidates—never raw customer PDF files—to configured providers, while low-confidence scans are flagged for mandatory manual review." },
  { number: "06", icon: "◎", title: "Honest Assurance & Scope", description: "Kyrqen does not claim SOC 2, ISO 27001, or third-party penetration-test certifications during Global Beta. Security controls are built directly into our database and application architecture." }
];

export default function SecurityPage() {
  return (
    <main className="kyrqen-home kr-security-page">
      <PublicSiteHeader />
      <section className="kr-container kr-security-hero" aria-labelledby="kr-security-title">
        <div className="kr-security-hero-inner">
          <p className="kr-eyebrow"><span className="kr-eyebrow-line" /> SECURITY ARCHITECTURE &amp; DATA BOUNDARIES</p>
          <h1 id="kr-security-title">Safeguards designed around explicit access and human review.</h1>
          <p>How Kyrqen isolates organization workspaces, protects source shipping documents, and enforces role-checked operator sign-off.</p>
        </div>
      </section>
      <section className="kr-container kr-security-content" aria-label="Architectural safeguards">
        <div className="kr-security-grid">
          {safeguards.map((item) => (
            <article className="kr-security-card" key={item.number}>
              <div className="kr-security-card-top">
                <span className="kr-security-icon" aria-hidden="true">{item.icon}</span>
                <span className="kr-security-number">{item.number}</span>
              </div>
              <h2>{item.title}</h2>
              <p>{item.description}</p>
            </article>
          ))}
        </div>
        <section className="kr-security-cta" aria-labelledby="kr-security-cta-title">
          <div>
            <span className="kr-label">DESIGNED FOR EXPLICIT HUMAN CONTROL</span>
            <h2 id="kr-security-cta-title">Review the architecture. Try the workflow.</h2>
            <p>Global Beta workspaces remain 100% free. No credit card is required to evaluate Kyrqen&apos;s current controls and review flow.</p>
          </div>
          <div className="kr-security-cta-actions">
            <Link className="kr-button kr-button-primary kr-button-large" href="/signup">Start free workspace <span aria-hidden="true">→</span></Link>
            <Link className="kr-button kr-button-secondary" href="https://github.com/kogleshofficial-hub/kyrqen" target="_blank">Review Technical Architecture ↗</Link>
            <a className="kr-security-contact" href="mailto:koglesh.kyrqen@gmail.com">Contact Security · koglesh.kyrqen@gmail.com</a>
          </div>
        </section>
      </section>
      <PublicSiteFooter />
    </main>
  );
}
