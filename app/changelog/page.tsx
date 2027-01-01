import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";

export const metadata: Metadata = {
  title: "Product changelog",
  description: "A clear record of Kyrqen features, limits and product changes."
};

const entries = [
  {
    label: "Document review",
    title: "Freight document reading with source details",
    description: "Local PDF text reading, freight-field checks, page and line evidence, document type checks and clear pending review states."
  },
  {
    label: "Validation",
    title: "Container and document checks",
    description: "ISO 6346 container check digits, selected weight and package checks, party and port checks, with review findings linked to source details."
  },
  {
    label: "Financial checks",
    title: "Documentary credit review",
    description: "Operators can compare a pasted SWIFT MT700 message with approved shipment evidence. Checks cover supported parties, amounts and limits, currency, ports, shipment dates, document types and Incoterms. Missing details remain unassessed, and uncertain differences need human review."
  },
  {
    label: "Supplier information",
    title: "Workspace-based evidence",
    description: "Shipper profiles use linked shipment and operator-reviewed document records in the same workspace. Signals are hidden below the published sample limit. They are not a supplier score, identity check or legal finding."
  },
  {
    label: "Carrier invoice review",
    title: "Quote and invoice comparison",
    description: "Operators can compare a carrier invoice with a matching quote only when the shipment, workspace, charge type, currency and description make a clear one-to-one match. Any message asking for more detail stays as an unsent draft."
  },
  {
    label: "Cost records",
    title: "Pass-through charge records",
    description: "Approved operators can record a customer invoice reference against a pass-through charge. Unbilled amounts stay grouped by currency. This does not issue an invoice, confirm payment, move money or decide whether a charge can be recovered."
  },
  {
    label: "Operations",
    title: "Human-controlled workspace tools",
    description: "Signed-in workspace pages support role-based access, work queues, shipment records and clear approval steps. Reading and comparing files does not approve a document, send a bank request, change a payable or move money."
  }
];

const cardClass = "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8";

export default function ChangelogPage() {
  return (
    <MarketingPage
      eyebrow="Changelog"
      title="Product updates you can check."
      description="Kyrqen is an early beta. These notes describe what the app can do today and where a person must still check the work. They do not mean every feature is turned on for every account."
    >
      <div className="grid gap-6 sm:grid-cols-2">
        {entries.map((entry) => (
          <article className={cardClass} key={entry.title}>
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-blue-700">{entry.label}</p>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">{entry.title}</h2>
            <p className="leading-relaxed text-slate-700">{entry.description}</p>
          </article>
        ))}
      </div>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Important limits</h2>
        <div className="space-y-3 text-slate-700">
          <p className="leading-relaxed">Kyrqen helps people review freight records. Its documentary credit checker is not a UCP 600 compliance opinion, bank check, guarantee or legal advice. Supplier evidence is not an independent audit or a judgement of supplier quality. Carrier invoice differences do not decide an invoice, block payment or send a dispute by themselves. Operators must check original files, contracts, changes and the rules that apply.</p>
          <p className="leading-relaxed">The global trade network page is a long-term plan. A feature is not a live service until its connections, access rules, tests and release checks are complete.</p>
        </div>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Engineering history</h2>
        <p className="leading-relaxed text-slate-700">The public source repository contains app code, tests and change history. For exact changes and dates, see the <a className="font-semibold text-blue-700 underline underline-offset-2" href="https://github.com/kogleshofficial-hub/kyrqen/commits/main" target="_blank" rel="noopener noreferrer">public commit history</a>.</p>
        <p className="mt-3 leading-relaxed text-slate-700">Release notes do not make claims about uptime, customer use, money saved, legal approval or service levels.</p>
      </article>
    </MarketingPage>
  );
}
