import type { Metadata } from "next";
import Link from "next/link";
import PricingExperience from "@/components/PricingExperience";
import { getBillingMode } from "@/lib/billing/config";
import "../kyrqen-refresh.css";

export const metadata: Metadata = {
  title: "Pricing preview | Free Global Beta",
  description: "Use current Kyrqen workflows free during Global Beta. Compare transparent future plan prices and packet limits.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    title: "Kyrqen Pricing | Free Global Beta",
    description: "No credit card or billing during Global Beta. See the planned plans and clear future pricing.",
    url: "https://kyrqenpro.vercel.app/pricing",
    siteName: "Kyrqen",
    type: "website"
  }
};

function Brand() {
  return <Link className="kr-brand" href="/"><span className="kr-brand-mark" aria-hidden="true">K</span><span>Kyrqen</span></Link>;
}

export default function PricingPage() {
  const billingMode = getBillingMode();
  return (
    <main className="kyrqen-pricing-page">
      <header className="kr-site-header">
        <div className="kr-container kr-header-inner">
          <Brand />
          <nav className="kr-nav" aria-label="Pricing navigation">
            <Link href="/">Platform</Link>
            <Link href="/#product">Live sample</Link>
            <Link href="/security">Security</Link>
            <Link href="/login">Sign in</Link>
          </nav>
          <div className="kr-header-actions"><Link className="kr-button kr-button-primary" href="/signup">Start free <span aria-hidden="true">→</span></Link></div>
        </div>
      </header>
      <section className="kr-container kr-pricing-intro">
        <p className="kr-eyebrow">KYRQEN / PRICING</p>
        <h1>Free to test now.<br /><em>Clear prices for later.</em></h1>
        <p>Every workflow currently available in Global Beta can be tested for free, with no credit card or billing. The tiers below show the intended product packaging and future price points.</p>
      </section>
      <div className="kr-container"><PricingExperience billingMode={billingMode} /></div>
      <footer className="kr-pricing-footer">
        <div className="kr-container"><Link href="/">← Back to Kyrqen</Link><span>Catch it before it costs you.</span><Link href="/signup">Create a free workspace →</Link></div>
      </footer>
    </main>
  );
}
