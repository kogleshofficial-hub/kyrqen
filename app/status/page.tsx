import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";
import LiveHealthStatus from "@/components/LiveHealthStatus";

export const metadata: Metadata = {
  title: "System status",
  description: "A live check of the Kyrqen app and its Supabase Auth connection, with clear limits."
};

const cardClass = "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8";

export default function StatusPage() {
  return (
    <MarketingPage
      eyebrow="Status"
      title="Service health, with no made-up uptime numbers."
      description="Run a live check of the app and its Supabase Auth connection. This checks the service at one point in time. It is not a promise about past or future uptime."
    >
      <LiveHealthStatus />

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">No public uptime history</h2>
        <p className="leading-relaxed text-slate-700">Kyrqen does not publish an outside uptime report, a past uptime percentage or a guaranteed time to respond to an incident.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">What this check does not cover</h2>
        <p className="leading-relaxed text-slate-700">A healthy endpoint does not prove that document uploads, text reading services, database writes, private file access or every customer workflow is working. Check the workspace and compare results with the original files before taking action.</p>
      </article>
    </MarketingPage>
  );
}
