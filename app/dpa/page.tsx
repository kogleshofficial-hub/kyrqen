import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";

export const metadata: Metadata = {
  title: "Data processing addendum",
  description: "A beta-stage outline of data processing terms that need legal review and completion."
};

const cardClass = "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8";

export default function DpaPage() {
  return (
    <MarketingPage
      eyebrow="Data Processing Addendum"
      title="A procurement outline, not a signed DPA."
      description="This page lists data terms that a customer and Kyrqen would need to agree before personal or private records are uploaded."
    >
      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Not ready to sign</h2>
        <p className="leading-relaxed text-slate-700">This outline is not a signed agreement. It does not name a verified legal company or registered address for Kyrqen, and it does not finish the local data transfer, security or service provider terms. Get legal advice and complete the schedules before production use.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">1. Parties and roles</h2>
        <p className="leading-relaxed text-slate-700">The customer would usually be the controller (or equivalent business) for personal data in freight records. The Kyrqen service provider would be the processor (or service provider) only when it handles that data under the customer&apos;s written instructions. The legal names and addresses still need to be added.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">2. What is being processed</h2>
        <ul className="list-disc space-y-2 pl-5 text-slate-700">
          <li className="leading-relaxed"><strong>Purpose:</strong> freight document intake, reading, checks, review and shipment record management.</li>
          <li className="leading-relaxed"><strong>Duration:</strong> the agreed service period plus a written return or deletion period.</li>
          <li className="leading-relaxed"><strong>Data types:</strong> account IDs, contact details in trade files, shipment references, cargo and business details, and audit records.</li>
          <li className="leading-relaxed"><strong>People:</strong> customer staff and people whose details appear in submitted trade files.</li>
          <li className="leading-relaxed"><strong>Actions:</strong> collection, storage, access, reading, structuring, comparison, display, review and deletion as agreed.</li>
        </ul>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">3. Security steps to list</h2>
        <p className="leading-relaxed text-slate-700">The current app uses sign-in, organization membership checks, PostgreSQL Row-Level Security, private file storage, short-lived download links and server and database approval checks. Customers should verify these steps. They are not an outside audit or certification.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">4. Service providers and data transfers</h2>
        <p className="leading-relaxed text-slate-700">Hosting and infrastructure may involve Supabase and Vercel. Optional AI text reading may involve Groq or OpenRouter when set up. The live service setup, data locations, service provider list, transfer method, notice process and objection rights must be checked and agreed in the signed DPA.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">5. Help, incidents and deletion</h2>
        <p className="leading-relaxed text-slate-700">Kyrqen has not yet promised response times for privacy requests, security incidents, audit help, file return and deletion, backups or access after a service ends. These details must be added before customer production data is processed.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">6. Completion checklist</h2>
        <ul className="list-disc space-y-2 pl-5 text-slate-700">
          <li className="leading-relaxed">Add the correct legal companies and contact details.</li>
          <li className="leading-relaxed">Confirm data locations and the live service provider setup.</li>
          <li className="leading-relaxed">Attach a list of technical and company security steps.</li>
          <li className="leading-relaxed">Agree how long data is kept, how it is deleted and when incidents are reported.</li>
          <li className="leading-relaxed">Complete any cross-border data transfer terms and governing law.</li>
        </ul>
      </article>
    </MarketingPage>
  );
}
