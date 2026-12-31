import type { Metadata } from "next";
import { PublicPageCard, PublicPageShell } from "@/components/PublicPageShell";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What information Kyrqen handles and the current limits of its beta data practices."
};

export default function PrivacyPage() {
  return (
    <PublicPageShell
      eyebrow="Privacy"
      title="A practical privacy notice for the Kyrqen beta."
      description="This notice describes the types of information handled by the current application. It is a product notice for an early beta. Qualified legal advice is needed before using it as a full privacy policy for customer onboarding."
    >
      <PublicPageCard>
        <h2>Important beta limit</h2>
        <p>Kyrqen does not yet publish a full data retention schedule, a complete list of service providers or a privacy addendum for each region. Do not upload private customer documents or personal information until your organization has approved the use and completed its legal and provider checks.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>Information the application handles</h2>
        <ul>
          <li><strong>Account information:</strong> email address and sign-in session information.</li>
          <li><strong>Organization information:</strong> workspace names, members, roles and shipment references entered by operators.</li>
          <li><strong>Freight documents:</strong> PDFs uploaded by authorized users, along with file details and SHA-256 fingerprints.</li>
          <li><strong>Extracted information:</strong> document fields, source lines, mismatch findings, review choices and audit events.</li>
          <li><strong>Operational information:</strong> application and security logs used to run and fix the service.</li>
        </ul>
      </PublicPageCard>
      <PublicPageCard>
        <h2>Why information is used</h2>
        <p>Information is used to sign users in, keep workspaces separate, store source documents, read freight details, run checks, show differences and record review choices made by authorized users.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>Service providers and optional AI checks</h2>
        <p>The application uses Supabase for sign-in, database and private file storage. Vercel hosts the application. If an organization sets up an optional Groq or OpenRouter key, extracted PDF text may be sent to that provider for structured extraction. The original PDF file is not sent through the optional text extraction path described for this release.</p>
        <p className="mt-4">If a workspace owner adds a Groq or OpenRouter key, Kyrqen Helper may send a question and a limited workspace summary to that provider. The summary may include file names, review flags and extracted fields. Without a provider key, the helper uses local rules and does not send the question to an outside text service.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>Access and responsibility</h2>
        <p>Workspace access uses sign-in, organization membership, role checks and database rules. The organization that uploads a document must have the right to submit it for processing. Its operators must check extracted values against the original record.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>Retention, deletion and requests</h2>
        <p>A full retention and deletion schedule, privacy request process and response time have not yet been published for this beta. These must be agreed and written down before the service processes customer personal information or private business records.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>Updates and contact</h2>
        <p>This notice may change as the product and hosting setup change. The public product code is on <a href="https://github.com/kogleshofficial-hub/kyrqen" target="_blank" rel="noopener noreferrer">GitHub</a>. For a pilot discussion, use the <a href="/contact">contact page</a>.</p>
      </PublicPageCard>
    </PublicPageShell>
  );
}
