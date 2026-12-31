import type { Metadata } from "next";
import { PublicPageCard, PublicPageShell } from "@/components/PublicPageShell";

export const metadata: Metadata = {
  title: "Product changelog",
  description: "Kyrqen product updates, current workflows and their limits."
};

export default function ChangelogPage() {
  return (
    <PublicPageShell
      eyebrow="Changelog"
      title="Product notes, not vanity numbers."
      description="Kyrqen is an early beta. These notes describe features in the code and the limits around them. They do not mean every feature is turned on for every account or that Kyrqen is a certified freight platform."
    >
      <PublicPageCard>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Document review</p>
        <h2>Freight document extraction with source evidence</h2>
        <p>Local PDF text reading, freight field extraction, page and line evidence, document type checks and clear pending review states.</p>
      </PublicPageCard>
      <PublicPageCard>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Validation</p>
        <h2>Container and cross-document checks</h2>
        <p>ISO 6346 container check digits, selected weight and package comparisons, party and port checks, and review findings linked to their source evidence.</p>
      </PublicPageCard>
      <PublicPageCard>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Financial protection</p>
        <h2>Documentary credit review</h2>
        <p>Operators can compare a pasted SWIFT MT700 message with approved shipment evidence. Supported checks include parties, amount and tolerance, currency, port, shipment date, document type and Incoterms. Missing evidence stays unassessed. Unclear differences need human review.</p>
      </PublicPageCard>
      <PublicPageCard>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Supplier records</p>
        <h2>Workspace-only evidence signals</h2>
        <p>Shipper profiles use linked shipment and operator-reviewed document records within the same workspace. Signals are hidden below the stated sample limit. They are not a supplier rating, a manufacturer identity check or a legal conclusion.</p>
      </PublicPageCard>
      <PublicPageCard>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Carrier invoice audit</p>
        <h2>Quote and invoice comparison</h2>
        <p>Operators can record carrier invoice charges and compare them with a matching quote only when shipment, workspace, charge type, currency and description produce one clear match. Clarification text stays as an unsent draft.</p>
      </PublicPageCard>
      <PublicPageCard>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Pass-through costs</p>
        <h2>Currency-based records</h2>
        <p>Authorized operators can record a customer invoice reference against a pass-through charge. Unbilled amounts stay grouped by currency. This does not issue an invoice, confirm payment, move money or decide whether a cost can be charged back.</p>
      </PublicPageCard>
      <PublicPageCard>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Operations</p>
        <h2>Human-controlled workspace steps</h2>
        <p>Signed-in workspace pages support role-based access, work queues, shipment records and clear approval steps. Extraction and comparison do not approve a document, submit a bank presentation, change a payable or move money.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>Important limits</h2>
        <p>Kyrqen helps operators review records. Its documentary credit checker is not a UCP 600 compliance opinion, bank examination, guarantee or legal advice. Supplier evidence is not an independent audit or a judgement of supplier quality. Carrier invoice differences do not decide an invoice, block payment or send a dispute automatically. Operators remain responsible for checking source documents, contracts, amendments and the rules that apply to each shipment.</p>
        <p className="mt-4">The global trade network page describes future plans. A feature shown as a plan is not a live service until its connections, permissions, tests and release checks are complete.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>Engineering changes</h2>
        <p>The source repository contains the application code, tests and database migration history. For exact changes and dates, see the <a href="https://github.com/kogleshofficial-hub/kyrqen/commits/main" target="_blank" rel="noopener noreferrer">public commit history</a>.</p>
        <p className="mt-4">Release notes describe code changes. They are not uptime figures, customer counts, savings results, regulatory approval or service promises.</p>
      </PublicPageCard>
    </PublicPageShell>
  );
}
