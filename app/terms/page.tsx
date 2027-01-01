import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";

export const metadata: Metadata = {
  title: "Terms of service",
  description: "Beta terms for using Kyrqen and clear rules for operator review."
};

const cardClass = "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8";

export default function TermsPage() {
  return (
    <MarketingPage
      eyebrow="Terms"
      title="Terms for using the Kyrqen beta."
      description="This draft explains the limits of the early access product. It is not legal advice and does not replace a customer agreement."
    >
      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Beta terms</h2>
        <p className="leading-relaxed text-slate-700">These terms are a working product notice. They need legal review before they are used as a binding agreement with customers.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">1. Service scope</h2>
        <p className="leading-relaxed text-slate-700">Kyrqen provides document intake, draft extraction, freight checks, cross-document review and organization workspaces. Features may change during beta. Availability, processing limits and support are not guaranteed unless agreed in writing.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">2. Operator responsibility</h2>
        <p className="leading-relaxed text-slate-700">Kyrqen is a tool that helps people review documents and records. It is not a customs broker, carrier, port authority, freight forwarder, legal adviser, tax adviser or customs declaration system. Customers and approved users remain responsible for checking source files, classifications, declarations, weights, tariffs, Incoterms, export controls and all rules that apply.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">3. Drafts and automatic checks</h2>
        <p className="leading-relaxed text-slate-700">Extracted details and AI suggestions are drafts. A successful format or check-digit test does not prove that a container exists, that an ID is registered, that cargo details are correct or that a shipment is cleared. An approved user must check the data against trusted records before approval.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">4. Customer data and permission</h2>
        <p className="leading-relaxed text-slate-700">You must have the right to upload and process all information sent to Kyrqen. Do not upload another party&apos;s private information or personal data without the needed permission and contract terms.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">5. Fair use</h2>
        <p className="leading-relaxed text-slate-700">Do not try to open another organization&apos;s records, disrupt the service, get around access rules, upload unlawful content or use the app as the only basis for a customs, safety or money decision.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">6. Beta status and prices</h2>
        <p className="leading-relaxed text-slate-700">The current beta does not start paid plans or automatic billing. Any future fees, service levels, uptime promises, limits on responsibility and support terms must be written down before a paid plan starts.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">7. Changes</h2>
        <p className="leading-relaxed text-slate-700">These draft terms may change as the service grows. A customer agreement should state its start date, the legal names of both sides, the law that applies and how disputes will be handled.</p>
      </article>
    </MarketingPage>
  );
}
