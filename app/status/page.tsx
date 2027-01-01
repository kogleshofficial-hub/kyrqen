import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";
import LiveHealthStatus from "@/components/LiveHealthStatus";

export const metadata: Metadata = {
  title: "System status",
  description: "A live check of the Kyrqen app and its Supabase Auth connection."
};

export default function StatusPage() {
  return (
    <MarketingPage
      eyebrow="Status"
      title="Check the service before you use it."
      description="Run a live check of the app and its Supabase Auth connection. This check shows the current response only. It is not a record of past uptime."
    >
      <LiveHealthStatus />

      <article className="public-page-card">
        <h2>Monitoring limits</h2>
        <p>Kyrqen does not yet publish an independent uptime monitor, past uptime percentage or guaranteed response time for incidents.</p>
      </article>

      <article className="public-page-card">
        <h2>What a healthy check means</h2>
        <p>A healthy response does not prove that PDF uploads, AI services, database writes, private file access or every team workflow is working. Check the workspace and the original files before making a work decision.</p>
      </article>
    </MarketingPage>
  );
}
