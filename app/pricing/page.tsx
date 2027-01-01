import type { Metadata } from "next";
import PricingExperience from "@/components/PricingExperience";
import { PublicSiteHeader } from "@/components/PublicSiteHeader";
import { PublicSiteFooter } from "@/components/PublicSiteFooter";

export const metadata: Metadata = {
  title: "Global Beta Pricing | Kyrqen",
  description: "Try available Kyrqen workflows free during Global Beta. Compare planned post-Beta packages and Kyrqen Helper AI usage.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    title: "Kyrqen Pricing | Free Global Beta",
    description: "No credit card and no billing during Global Beta. Compare planned future pricing and Kyrqen Helper AI usage.",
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
        <section className="mt-8 grid gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:grid-cols-3 sm:p-8" aria-labelledby="helper-limits-title">
          <div className="md:col-span-3">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Kyrqen Helper AI</p>
            <h2 id="helper-limits-title" className="mt-2 text-xl font-bold text-slate-900">Clear daily usage limits</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">$0 due today during Global Beta. The usage levels below are planned post-Beta package limits.</p>
          </div>
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-5">
            <h3 className="font-semibold text-slate-900">Starter Shipper</h3>
            <p className="mt-2 text-lg font-bold text-slate-900">$0 / month forever</p>
            <p className="mt-3 text-sm leading-relaxed text-slate-700">Kyrqen Helper AI: 15 questions per day. Container math, weight checks, and quick email or WhatsApp drafts.</p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-5">
            <h3 className="font-semibold text-slate-900">Growth Forwarder</h3>
            <p className="mt-2 text-lg font-bold text-slate-900">$29 / month post-beta lock-in</p>
            <p className="mt-1 text-sm text-slate-600">$0 today during Global Beta.</p>
            <p className="mt-3 text-sm leading-relaxed text-slate-700">Kyrqen Helper AI: Unlimited questions. Full packet Q&amp;A, instant supplier fix drafts in 4 languages, and invoice checks.</p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-5">
            <h3 className="font-semibold text-slate-900">Multi-Branch &amp; Broker Pro</h3>
            <p className="mt-2 text-lg font-bold text-slate-900">$99 / month post-beta lock-in</p>
            <p className="mt-1 text-sm text-slate-600">$0 today during Global Beta.</p>
            <p className="mt-3 text-sm leading-relaxed text-slate-700">Kyrqen Helper AI: Unlimited questions plus custom company SOP rules.</p>
          </article>
        </section>
      </div>
      <PublicSiteFooter />
    </main>
  );
}
