import type { Metadata } from "next";
import PricingExperience from "@/components/PricingExperience";
import { PublicSiteHeader } from "@/components/PublicSiteHeader";
import { PublicSiteFooter } from "@/components/PublicSiteFooter";

export const metadata: Metadata = {
  title: "Global Beta Pricing | Kyrqen",
  description: "Try available Kyrqen workflows for free during Global Beta. Compare planned post-Beta prices and clear Kyrqen Helper AI usage limits.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    title: "Kyrqen Pricing | Free Global Beta",
    description: "No credit card and no billing during Global Beta. Compare planned future prices and Helper AI usage limits.",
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
        <p>All currently available Global Beta workflows are $0 today, with no credit card and no payment collected. Planned post-Beta packages are shown below. Final features and terms will be confirmed before paid billing opens.</p>
      </section>
      <div className="kr-container">
        <PricingExperience />
      </div>
      <PublicSiteFooter />
    </main>
  );
}
