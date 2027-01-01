import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What information Kyrqen handles and how the current beta uses it."
};

export default function PrivacyPage() {
  return (
    <MarketingPage
      eyebrow="Privacy"
      title="A clear privacy notice for the Kyrqen beta."
      description="This page explains the types of information handled by the current app. It is a product notice for an early beta. Get legal advice and complete your vendor review before using the app with real customer records."
    >
      <article className="public-page-card">
        <h2>Important beta limits</h2>
        <p>Kyrqen does not yet publish a full data retention plan, a complete list of service providers or a privacy add-on for each country. Do not upload private customer files or personal details until your organization has approved the use and completed its legal and vendor checks.</p>
      </article>

      <article className="public-page-card">
        <h2>1. Information the app handles</h2>
        <ul>
          <li><strong>Account details:</strong> email address and sign-in information needed to provide access.</li>
          <li><strong>Organization details:</strong> workspace names, team access, roles and shipment references added by users.</li>
          <li><strong>Freight files:</strong> PDF files sent by approved users, file fingerprints and file details.</li>
          <li><strong>Read details:</strong> fields found in documents, page and line notes, flagged differences, review choices and activity records.</li>
          <li><strong>App records:</strong> service and security logs used to run and fix the app.</li>
        </ul>
      </article>

      <article className="public-page-card">
        <h2>2. Why information is used</h2>
        <p>Information is used to sign users in, keep workspaces separate, store source files, read freight details, run checks, show possible differences and record review choices made by approved users.</p>
      </article>

      <article className="public-page-card">
        <h2>3. Service providers and optional AI help</h2>
        <p>The app uses Supabase for sign-in, the database and private file storage. Vercel hosts the app. When a workspace owner sets up a Groq or OpenRouter key, extracted PDF text may be sent to that service for document field suggestions. The original PDF file is not sent through this optional step.</p>
        <p>When a workspace owner sets up a Groq or OpenRouter key, Kyrqen Helper may send a question and a limited workspace summary to that service. The summary may include file names, review flags and fields read from documents. Without a provider key, the helper uses local rules and does not send the question to an outside AI text service.</p>
      </article>

      <article className="public-page-card">
        <h2>4. Access and responsibility</h2>
        <p>Workspace access uses sign-in, team membership, role checks and database rules. The organization that sends a file is responsible for having the right to share it and for checking all results against the original record.</p>
      </article>

      <article className="public-page-card">
        <h2>5. Storage, removal and privacy requests</h2>
        <p>A full storage and deletion plan, privacy request process and response time have not yet been published for this beta. These details must be agreed and written down before the app is used for live personal or commercially private customer records.</p>
      </article>

      <article className="public-page-card">
        <h2>6. Updates and contact</h2>
        <p>This notice may change as the app and its hosting setup change. The public source code is on <a href="https://github.com/kogleshofficial-hub/kyrqen" target="_blank" rel="noopener noreferrer">GitHub</a>. For a pilot question, use the <a href="/contact">contact page</a>.</p>
      </article>
    </MarketingPage>
  );
}
