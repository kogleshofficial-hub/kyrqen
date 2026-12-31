import type { Metadata } from "next";
import PricingExperience from "@/components/PricingExperience";
import { PublicSiteFooter, PublicSiteHeader } from "@/components/PublicSiteChrome";
import { getBillingMode } from "@/lib/billing/config";
import "../kyrqen-refresh.css";
import "../kyrqen-global.css";
import "../public-page-polish.css";

export const metadata: Metadata = {
  title: "Global Beta pricing | Kyrqen",
  description: "Kyrqen is 100% free during Global Beta. Compare accessible planned shipment verification plans and model your team's operational savings.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    title: "Kyrqen Pricing | Free Global Beta",
    description: "100% free during Global Beta. No credit card required. Transparent planned Founder pricing.",
    url: "https://kyrqenpro.vercel.app/pricing",
    siteName: "Kyrqen",
    type: "website"
  }
};

export default function PricingPage() {
  const billingMode = getBillingMode();
  return (
    <main className="kyrqen-home kyrqen-pricing-page">
      <PublicSiteHeader />
      <section className="kr-container kr-pricing-intro">
        <p className="kr-eyebrow">GLOBAL PRICING · FREIGHT DOCUMENT VERIFICATION</p>
        <h1>Clear pricing.<br /><em>Zero-risk Global Beta.</em></h1>
        <p>Start with a free workspace today. Planned post-Beta tiers are designed for independent shippers, growing forwarders, and multi-branch broker operations.</p>
      </section>
      <div className="kr-container">
        <PricingExperience billingMode={billingMode} />
      </div>
      <PublicSiteFooter />
    </main>
  );
}
