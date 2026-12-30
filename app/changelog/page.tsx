import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";

export const metadata: Metadata = {
  title: "Product changelog",
  description: "Verified Kyrqen product capabilities, workflow boundaries and engineering milestones."
};

export default function ChangelogPage() {
  return (
    <MarketingPage
      eyebrow="Changelog"
      title="Product notes, not vanity metrics."
      description="The current public application is an early beta. These notes describe implemented workflows and their boundaries; they do not imply that every capability is enabled for every account or that Kyrqen is a certified enterprise freight platform."
    >
      <div className="page-card-grid">
        <article className="page-card">
          <p className="eyebrow">Document review</p>
          <h3>Source-backed freight extraction</h3>
          <p>Local PDF text parsing, deterministic freight-field extraction, page and line evidence, document classification and explicit pending review states.</p>
        </article>
        <article className="page-card">
          <p className="eyebrow">Validation</p>
          <h3>Container and cross-document checks</h3>
          <p>ISO 6346 container check-digit validation, selected weight and package comparisons, party and port checks, and review findings that retain their source evidence.</p>
        </article>
        <article className="page-card">
          <p className="eyebrow">Financial protection</p>
          <h3>Documentary-credit review</h3>
          <p>Operators can compare a pasted SWIFT MT700 message with approved shipment evidence, including supported party, amount and tolerance, currency, port, shipment-date, document-type and Incoterms fields. Missing evidence remains unassessed; uncertain differences require human review.</p>
        </article>
        <article className="page-card">
          <p className="eyebrow">Supplier intelligence</p>
          <h3>Workspace-scoped evidence signals</h3>
          <p>Shipper profiles use linked shipment and operator-reviewed document records within the same workspace. Signals are suppressed below the published sample threshold and are not a supplier rating, manufacturer identity check or legal conclusion.</p>
        </article>
        <article className="page-card">
          <p className="eyebrow">Carrier invoice audit</p>
          <h3>Conservative quote-to-invoice comparison</h3>
          <p>Operators can record carrier invoice charges and compare them with a compatible quote only when the shipment, workspace, category, currency and normalized description produce an unambiguous one-to-one match. Clarification text remains an unsent draft.</p>
        </article>
        <article className="page-card">
          <p className="eyebrow">Pass-through recovery</p>
          <h3>Currency-separated operator records</h3>
          <p>Authorized operators can record a customer invoice reference against a pass-through charge. Unbilled amounts remain grouped by ISO currency; this workflow does not issue an invoice, confirm settlement, move money or decide contractual recoverability.</p>
        </article>
        <article className="page-card">
          <p className="eyebrow">Operations</p>
          <h3>Human-controlled workspace workflows</h3>
          <p>Authenticated workspace routes support role-aware access, operational queues, shipment records and explicit approval steps. Extraction and comparison do not themselves approve a document, submit a bank presentation, change a payable or move money.</p>
        </article>
      </div>

      <h2>Important boundaries</h2>
      <p>
        Kyrqen provides operational decision support. Its documentary-credit checker is not a UCP 600 compliance opinion, bank examination, guarantee or legal advice. Supplier evidence is not an independent audit or a judgement of supplier quality. Carrier invoice variances do not adjudicate an invoice, block payment or send a dispute automatically. Operators remain responsible for checking original documents, contracts, amendments and applicable requirements.
      </p>
      <p>
        The global trade network page is a strategic roadmap. Any capability labelled as a roadmap concept is not represented as a live service until its integrations, permissions, testing and release gates are completed.
      </p>

      <h2>Engineering transparency</h2>
      <p>
        The source repository contains application code, regression tests and migration history. For exact changes and dates, consult the{" "}
        <a href="https://github.com/kogleshofficial-hub/kyrqen/commits/main" target="_blank" rel="noopener noreferrer">public commit history</a>.
      </p>
      <p>Release notes describe implemented code paths, not uptime, adoption, savings, regulatory approval or service-level commitments.</p>
    </MarketingPage>
  );
}
