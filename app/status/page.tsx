import type { Metadata } from "next";
import LiveHealthStatus from "@/components/LiveHealthStatus";
import { PublicPageCard, PublicPageShell } from "@/components/PublicPageShell";

export const metadata: Metadata = {
  title: "System status",
  description: "A live check of the Kyrqen application and Supabase Auth, with clear limits."
};

export default function StatusPage() {
  return (
    <PublicPageShell
      eyebrow="Status"
      title="Service health, with no made-up uptime numbers."
      description="Run a live check of the application and its Supabase Auth connection. This is a check at one point in time, not a record of past uptime."
    >
      <LiveHealthStatus />
      <PublicPageCard>
        <h2>No public uptime history</h2>
        <p>No independent status monitor, past uptime percentage or guaranteed incident response time is published at this stage.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>What this check does not cover</h2>
        <p>A healthy response does not prove that document uploads, extraction providers, database writes, private storage access or every customer workflow is working. Check the workspace and verify original source documents before taking action.</p>
      </PublicPageCard>
    </PublicPageShell>
  );
}
