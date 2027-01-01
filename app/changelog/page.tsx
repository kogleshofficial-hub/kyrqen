import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";

export const metadata: Metadata = {
  title: "Product changelog",
  description: "Kyrqen product updates, current tools and important limits."
};

const entries = [
  {
    eyebrow: "Document review",
    title: "Freight document checks",
    description: "Read text from PDFs, find common freight fields, group documents by type and keep page and line details with each result for staff review."
  },
  {
    eyebrow: "Validation",
    title: "Container and document checks",
    description: "Check ISO 6346 container digits, compare selected weights and package counts, and flag differences between names, parties and ports."
  },
  {
    eyebrow: "Financial checks",
    title: "Letter of credit review",
    description: "Compare a pasted SWIFT MT700 message with approved shipment records. Missing details stay marked as not checked, and unclear differences need a person to review them."
  },
  {
    eyebrow: "Supplier records",
    title: "Workspace evidence notes",
    description: "Show shipper details based on linked shipment and reviewed document records inside the same workspace. These notes are not a supplier rating or an independent audit."
  },
  {
    eyebrow: "Carrier invoice checks",
    title: "Quote and invoice comparison",
    description: "Compare a carrier charge with a quote only when the shipment, workspace, charge type, currency and description match clearly. Any message asking for a correction stays as a draft."
  },
  {
    eyebrow: "Cost records",
    title: "Pass-through cost records",
    description: "Record a customer invoice reference beside a pass-through charge. Unbilled amounts stay grouped by currency. Kyrqen does not create invoices or move money."
  },
  {
    eyebrow: "Operations",
    title: "Workspace review steps",
    description: "Signed-in teams can use role-based access, work queues, shipment records and clear approval steps. A check or extraction does not approve a document or send a bank presentation."
  }
];

export default function ChangelogPage() {
  return (
    <MarketingPage
      eyebrow="Changelog"
      title="Product notes and updates."
      description="Kyrqen is an early beta. These notes describe tools in the current app and explain what they do not do."
    >
      <div className="grid gap-6 md:grid-cols-2">
        {entries.map((entry) => (
          <article className="public-page-card" key={entry.title}>
            <p className="public-page-eyebrow">{entry.eyebrow}</p>
            <h2>{entry.title}</h2>
            <p>{entry.description}</p>
          </article>
        ))}
      </div>

      <article className="public-page-card">
        <h2>Important limits</h2>
        <p>Kyrqen helps staff review trade documents. It does not give legal advice, make customs decisions, rate suppliers, decide whether a carrier invoice must be paid or send a dispute on its own. Staff must check the original files, contracts and current rules.</p>
        <p>The global trade network page is a plan for later work. A planned feature is not a live service until its setup, access rules and tests are complete.</p>
      </article>

      <article className="public-page-card">
        <h2>How to check changes</h2>
        <p>The public source repository includes app code, tests and migration history. Read the <a href="https://github.com/kogleshofficial-hub/kyrqen/commits/main" target="_blank" rel="noopener noreferrer">public commit history</a> for exact code changes and dates.</p>
        <p>Release notes do not promise uptime, savings, approval or service response times.</p>
      </article>
    </MarketingPage>
  );
}
