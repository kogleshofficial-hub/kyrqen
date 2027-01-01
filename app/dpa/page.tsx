import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";

export const metadata: Metadata = {
  title: "Data processing addendum",
  description: "A beta-stage outline of data processing points that need legal review."
};

export default function DpaPage() {
  return (
    <MarketingPage
      eyebrow="Data Processing Addendum"
      title="A starting point for a data agreement."
      description="This page lists data handling terms that a customer and Kyrqen would need to agree on before personal or private business records are uploaded."
    >
      <article className="public-page-card">
        <h2>Not ready to sign</h2>
        <p>This outline is not a signed agreement. It does not name a verified legal company or registered address for Kyrqen, and it does not complete the rules for data transfers, security or service providers. Get legal advice and complete the schedules before using the app with live customer records.</p>
      </article>

      <article className="public-page-card">
        <h2>1. Parties and roles</h2>
        <p>The customer would usually act as the controller, or the business deciding why personal data is used, for details inside freight records. Kyrqen would act as the processor only when it handles that data on the customer&apos;s written instructions. The legal names and addresses still need to be added.</p>
      </article>

      <article className="public-page-card">
        <h2>2. What processing covers</h2>
        <ul>
          <li><strong>Purpose:</strong> freight file intake, reading, checking, review and shipment record keeping.</li>
          <li><strong>Length:</strong> the agreed service period and a stated time for return or removal.</li>
          <li><strong>Data types:</strong> account details, contact details in trade files, shipment references, cargo and sales details, and activity records.</li>
          <li><strong>People:</strong> customer staff and people whose details appear in submitted trade files.</li>
          <li><strong>Actions:</strong> collection, storage, reading, formatting, comparison, display, review and removal as agreed.</li>
        </ul>
      </article>

      <article className="public-page-card">
        <h2>3. Security measures to review</h2>
        <p>The current app uses signed-in access, team membership checks, PostgreSQL Row-Level Security, private file storage, short-lived download links and a server and database approval check. Customers must review these controls. They are not an independent audit or certificate.</p>
      </article>

      <article className="public-page-card">
        <h2>4. Service providers and data transfers</h2>
        <p>Hosting and app services may include Supabase and Vercel. Optional AI reading may use Groq or OpenRouter when a workspace owner sets them up. The live service setup, data locations, service provider list, transfer rules, notice process and objection rights must be checked and agreed in the signed document.</p>
      </article>

      <article className="public-page-card">
        <h2>5. Help, incidents and removal</h2>
        <p>Response times for privacy requests, security reports, audits, data return, removal, backups and access after service ends have not yet been promised. Add these details as written terms before live customer data is processed.</p>
      </article>

      <article className="public-page-card">
        <h2>6. Before signing</h2>
        <ul>
          <li>Add the correct legal names and contact details.</li>
          <li>Check data locations and the current service provider list.</li>
          <li>Attach the security measures list.</li>
          <li>Agree on storage, removal, incident notices and response times.</li>
          <li>Complete any required cross-border transfer terms and governing law.</li>
        </ul>
      </article>
    </MarketingPage>
  );
}
