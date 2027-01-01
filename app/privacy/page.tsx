import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "A clear beta-stage guide to the information Kyrqen handles and its current data limits."
};

const cardClass = "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8";

export default function PrivacyPage() {
  return (
    <MarketingPage
      eyebrow="Privacy"
      title="A practical privacy notice for the Kyrqen beta."
      description="This notice explains the kinds of information the current app handles. It is written for an early beta and should be checked by a qualified lawyer before the app is used with production customer records."
    >
      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Important beta limit</h2>
        <p className="leading-relaxed text-slate-700"><strong>Do not upload confidential customer files or personal data yet.</strong> Kyrqen has not published a full data retention plan, a complete list of service providers or a local privacy addendum. Your organization should approve the use and complete its legal and supplier review first.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Information the app handles</h2>
        <ul className="list-disc space-y-2 pl-5 text-slate-700">
          <li className="leading-relaxed"><strong>Account details:</strong> email address and sign-in information needed to provide account access.</li>
          <li className="leading-relaxed"><strong>Organization details:</strong> workspace names, members, roles and shipment references created by users.</li>
          <li className="leading-relaxed"><strong>Freight files:</strong> PDF files uploaded by approved users, along with SHA-256 fingerprints and file details.</li>
          <li className="leading-relaxed"><strong>Details read from files:</strong> document fields, page and line evidence, mismatch findings, review choices and audit records.</li>
          <li className="leading-relaxed"><strong>App information:</strong> app and security logs needed to run and fix the service.</li>
        </ul>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Why information is used</h2>
        <p className="leading-relaxed text-slate-700">Information is used to sign users in, keep workspaces separate, save source files, read freight details, run checks, show possible mismatches and record approval choices made by authorized users.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Service providers and optional AI help</h2>
        <div className="space-y-3 text-slate-700">
          <p className="leading-relaxed">The app uses Supabase for sign-in, database and private file storage, and Vercel for hosting. If an organization sets up an optional Groq or OpenRouter key, text read from a PDF may be sent to that service for field extraction. The original PDF file is not sent through that optional text-reading path.</p>
          <p className="leading-relaxed">If a workspace owner adds a Groq or OpenRouter key, Kyrqen Helper may send a question and a limited workspace summary to that service. This can include file names, review flags and extracted fields. Without a provider key, the helper uses local rules and does not send the question to an outside text service.</p>
        </div>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Access and responsibility</h2>
        <p className="leading-relaxed text-slate-700">Workspace access uses sign-in, organization membership, role checks and database rules. The organization that uploads a file must have the right to submit it and must check all extracted details against the original record.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Keeping, deleting and requesting information</h2>
        <p className="leading-relaxed text-slate-700">A full data retention and deletion plan, a process for privacy requests and a promised response time have not yet been published for this beta. These must be agreed and written down before production use with personal or sensitive customer records.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Updates and contact</h2>
        <p className="leading-relaxed text-slate-700">This notice may change as the product and hosting setup change. The public source repository is <a className="font-semibold text-blue-700 underline underline-offset-2" href="https://github.com/kogleshofficial-hub/kyrqen" target="_blank" rel="noopener noreferrer">Kyrqen on GitHub</a>. For a pilot question, use the <a className="font-semibold text-blue-700 underline underline-offset-2" href="/contact">contact page</a>.</p>
      </article>
    </MarketingPage>
  );
}
