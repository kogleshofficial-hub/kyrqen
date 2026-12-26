import type { Metadata } from "next";
import Link from "next/link";
import PricingExperience from "@/components/PricingExperience";
import { getBillingMode } from "@/lib/billing/config";
import "../pricing.css";

export const metadata: Metadata = {
  title: "Pricing & Packet Plans",
  description: "Compare Kyrqen's packet-aligned freight verification plans, estimate monthly packet costs and review enterprise scope.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    title: "Kyrqen Pricing — Freight Verification by Shipment Packet",
    description: "Packet-aligned pricing for freight forwarders, customs brokers and trade operations teams.",
    url: "https://kyrqenpro.vercel.app/pricing",
    siteName: "Kyrqen",
    type: "website"
  }
};

export default function PricingPage() {
  const billingMode = getBillingMode();
  return (
    <main className="pricing-page-shell">
      <header className="pricing-page-header">
        <Link className="pricing-page-wordmark" href="/"><span>K</span><strong>kyrqen</strong></Link>
        <nav aria-label="Pricing navigation">
          <Link href="/">Platform</Link>
          <Link href="/#product">Live X-Ray</Link>
          <Link href="/login">Sign in</Link>
          <Link className="pricing-header-cta" href="/signup">Open Free Workspace ↗</Link>
        </nav>
      </header>
      <div className="pricing-page-intro">
        <span className="pricing-kicker">COMMERCIAL ARCHITECTURE / 2026</span>
        <h1>One packet. One accountable unit.</h1>
        <p>Pricing designed around shipment throughput, reviewable evidence and the people responsible for the final decision.</p>
      </div>
      <PricingExperience billingMode={billingMode} variant="full" />
      <footer className="pricing-page-footer">
        <Link href="/">← Kyrqen home</Link>
        <span>Freight paperwork. Made operational.</span>
        <Link href="/signup">Start free workspace ↗</Link>
      </footer>
    </main>
  );
}
