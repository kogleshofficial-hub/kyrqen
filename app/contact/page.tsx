import type { Metadata } from "next";
import Link from "next/link";
import { MarketingPage } from "@/components/marketing-page";
import DirectContactCard from "@/components/DirectContactCard";

export const metadata: Metadata = { title: "Contact Kyrqen", description: "Contact the Kyrqen founder about freight document checks and workspace pilots." };

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const query = await searchParams;
  const plan = query.plan === "pro" ? "Pro workspace question" : query.plan === "operations" ? "Operations pilot question" : "General question";
  return (
    <MarketingPage eyebrow="Contact" title="Talk through a real freight workflow." description="Send a question about checking shipping files, setting up a workspace or testing Kyrqen with sample documents.">
      <div className="grid gap-5 md:grid-cols-2">
        <article className="rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Selected topic</p>
          <h2 className="mt-2 text-xl font-bold text-slate-900">{plan}</h2>
          <p className="mt-2">Creating an account does not start paid billing.</p>
          <Link className="mt-4 inline-flex rounded-lg bg-slate-900 px-4 py-2.5 font-semibold text-white no-underline" href="/signup?plan=operations">Create a free workspace</Link>
        </article>
        <DirectContactCard />
      </div>
    </MarketingPage>
  );
}
