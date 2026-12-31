import type { Metadata } from "next";
import { PricingExperience } from "@/components/PricingExperience";
import { PublicSiteHeader } from "@/components/PublicSiteHeader";
import { PublicSiteFooter } from "@/components/PublicSiteFooter";

export const metadata: Metadata = {
  title: "Global Beta Pricing | Kyrqen",
  description: "Try available Kyrqen workflows 100% free during Global Beta. Compare transparent planned post-Beta packages and model your own operating value.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    title: "Kyrqen Pricing | 100% Free Global Beta",
    description: "No credit card and no billing during Global Beta. Compare planned future pricing and model your own operating assumptions.",
    url: "https://kyrqenpro.vercel.app/pricing",
    siteName: "Kyrqen",
    type: "website"
  }
};

export default function PricingPage() {
  return (
    <main className="kyrqen-pricing-page">
      <PublicSiteHeader />
      <section className="kr-container kr-pricing-intro" aria-labelledby="kr-pricing-page-title">
        <p className="kr-eyebrow">KYRQEN / GLOBAL PRICING</p>
        <h1 id="kr-pricing-page-title">Free to evaluate now.<br /><em>Clear global rates for later.</em></h1>
        <p>All currently available Global Beta workflows are 100% free, with no credit card and no payment collected. Planned post-Beta packages are shown transparently below; future features and final terms will be confirmed before paid billing opens.</p>
      </section>
      <div className="kr-container">
        <PricingExperience />
      </div>
      <PublicSiteFooter />
    </main>
  );
}
