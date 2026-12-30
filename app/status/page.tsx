import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";
import LiveHealthStatus from "@/components/LiveHealthStatus";

export const metadata: Metadata = {
  title: "System status",
  description: "Live Kyrqen application and Supabase Auth health check, with clear monitoring limits."
};

export default function StatusPage() {
  return (
    <MarketingPage
      eyebrow="Status"
      title="Service health, with no invented uptime numbers."
      description="Run a live check of the application and its Supabase Auth dependency. This is a point-in-time health check, not a historical uptime guarantee."
    >
      <div className="page-card-grid">
        <LiveHealthStatus />
        <article className="page-card">
          <p className="eyebrow">Monitoring</p>
          <h3>No public uptime history</h3>
          <p>No independent status monitor, historical uptime percentage or guaranteed incident response window is currently published.</p>
        </article>
      </div>
      <div className="notice-panel">
        <p>A healthy endpoint does not guarantee that document uploads, extraction providers, database writes, private storage permissions or every customer workflow are functioning correctly. Check the workspace UI and verify original source documents before taking operational action.</p>
      </div>
    </MarketingPage>
  );
}
