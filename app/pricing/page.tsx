import type { Metadata } from "next";
import Link from "next/link";
import PricingExperience from "@/components/PricingExperience";
import { getBillingMode } from "@/lib/billing/config";
import "../pricing.css";

export const metadata: Metadata = {
  title: "Pricing & Packet Plans",
  description: "Use Kyrqen free during Global Beta. Compare clear future plan prices for freight teams and shipment volumes.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    title: "Kyrqen Pricing | Free Global Beta",
    description: "Global Beta is free with no billing or credit card. See what each future plan includes and what it may cost.",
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
        <span className="pricing-kicker">KYRQEN PRICING</span>
        <h1>Free to test now. Clear prices for later.</h1>
        <p>Use the workflows currently available during Global Beta at no cost. Compare the future plans below before paid billing begins.</p>
      </div>
      <PricingExperience billingMode={billingMode} variant="full" />
      <footer className="pricing-page-footer">
        <Link href="/">← Kyrqen home</Link>
        <span>Shipment documents, checked before approval.</span>
        <Link href="/signup">Start free workspace ↗</Link>
      </footer>
    </main>
  );
}
