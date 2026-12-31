import type { Metadata } from "next";
import { PublicPageCard, PublicPageShell } from "@/components/PublicPageShell";

export const metadata: Metadata = {
  title: "Data processing addendum",
  description: "A beta-stage data processing outline for review and legal completion."
};

export default function DpaPage() {
  return (
    <PublicPageShell
      eyebrow="Data Processing Addendum"
      title="A procurement outline, not a signed DPA."
      description="This page lists data processing terms a customer and Kyrqen would need to agree before personal or private business records are uploaded."
    >
      <PublicPageCard>
        <h2>Not ready to sign</h2>
        <p>This outline is not a signed agreement. It does not name a verified legal entity or registered address for Kyrqen, and it does not complete the legal terms for data transfers, security or service providers. Get legal advice and complete the schedules before production use.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>1. Parties and roles</h2>
        <p>The customer would usually act as the controller, or equivalent business, for personal information in freight records. Kyrqen would act as a processor or service provider only when it handles that information on the customer&apos;s written instructions. The legal names and addresses of both parties still need to be added.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>2. What processing covers</h2>
        <ul>
          <li><strong>Subject:</strong> freight document intake, extraction, checks, review and shipment records.</li>
          <li><strong>Duration:</strong> the agreed service period plus a written return or deletion period.</li>
          <li><strong>Information types:</strong> account details, contact details that appear in trade records, shipment references, cargo and business details, and audit records.</li>
          <li><strong>People:</strong> customer staff and people whose details appear in submitted trade records.</li>
          <li><strong>Actions:</strong> collection, storage, retrieval, extraction, structuring, comparison, display, review and deletion as agreed.</li>
        </ul>
      </PublicPageCard>
      <PublicPageCard>
        <h2>3. Security steps to describe</h2>
        <p>The current application uses sign-in, organization membership checks, PostgreSQL Row-Level Security, private document storage, short-lived download links and a separate approval step on the server and database. Customers should check these controls. They are not an independent audit or security certification.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>4. Service providers and data transfers</h2>
        <p>Hosting and infrastructure may use Supabase and Vercel. Optional text extraction may use Groq or OpenRouter when configured. The actual setup, data locations, transfer rules, provider list, notice process and objection rights must be checked for the live deployment and included in the signed DPA.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>5. Requests, incidents and deletion</h2>
        <p>Response times for privacy requests, security incidents, audit help, data return, deletion, backups and access after the service ends have not yet been agreed. These must be added as written terms before customer data is processed in production.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>6. Items to complete</h2>
        <ul>
          <li>Name the correct legal parties and contact people.</li>
          <li>Confirm where information is processed and which service providers are used.</li>
          <li>Attach a list of technical and organizational security steps.</li>
          <li>Agree time limits for retention, deletion, incident notices and support.</li>
          <li>Complete any cross-border data transfer clauses and governing law.</li>
        </ul>
      </PublicPageCard>
    </PublicPageShell>
  );
}
