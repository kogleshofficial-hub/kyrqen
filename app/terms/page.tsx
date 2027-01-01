import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";

export const metadata: Metadata = {
  title: "Terms of service",
  description: "Beta terms and user responsibilities for Kyrqen."
};

export default function TermsPage() {
  return (
    <MarketingPage
      eyebrow="Terms"
      title="Terms for trying the Kyrqen beta."
      description="These draft terms explain the current limits of the early access app. They are not legal advice or a replacement for a signed customer agreement."
    >
      <article className="public-page-card">
        <h2>Important beta notice</h2>
        <p>These terms are a working product notice. They need legal review before they are used as a binding agreement with customers.</p>
      </article>

      <article className="public-page-card">
        <h2>1. What the service does</h2>
        <p>Kyrqen provides document intake, draft extraction, freight checks, review notes and organization workspaces. Features may change during beta. Service hours, file limits and support promises apply only when agreed in writing.</p>
      </article>

      <article className="public-page-card">
        <h2>2. Your team&apos;s responsibility</h2>
        <p>Kyrqen is a tool for document review. It is not a customs broker, carrier, port authority, freight forwarder, lawyer, tax adviser or customs declaration system. Your team remains responsible for checking source files, product codes, declarations, weights, tariffs, Incoterms, export rules and other legal duties.</p>
      </article>

      <article className="public-page-card">
        <h2>3. Drafts and automatic checks</h2>
        <p>Fields read from a file and AI suggestions are drafts. A format check or a passing container digit check does not prove that a container exists, that its details are registered, that cargo details are correct or that a shipment has cleared. A person must compare the result with trusted records before approval.</p>
      </article>

      <article className="public-page-card">
        <h2>4. Customer files and permission</h2>
        <p>You must have permission to upload and use all information sent to Kyrqen. Do not upload another party&apos;s private files or personal details without the needed approval and written safeguards.</p>
      </article>

      <article className="public-page-card">
        <h2>5. Fair use</h2>
        <p>Do not try to open another team&apos;s records, disrupt the service, get around access rules, upload unlawful material or use the app as the only basis for a customs, safety or financial decision.</p>
      </article>

      <article className="public-page-card">
        <h2>6. Beta access and future prices</h2>
        <p>The current beta does not start paid plans or automatic billing. Any future fees, service promises, support terms and limits must be written down before a paid service begins.</p>
      </article>

      <article className="public-page-card">
        <h2>7. Changes to these terms</h2>
        <p>These draft terms may change as the app grows. A customer agreement should state its start date, legal names, governing law and how disputes will be handled.</p>
      </article>
    </MarketingPage>
  );
}
