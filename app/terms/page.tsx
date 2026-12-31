import type { Metadata } from "next";
import { PublicPageCard, PublicPageShell } from "@/components/PublicPageShell";

export const metadata: Metadata = {
  title: "Terms of service",
  description: "Beta terms and operator responsibilities for using Kyrqen."
};

export default function TermsPage() {
  return (
    <PublicPageShell
      eyebrow="Terms"
      title="Terms for trying the Kyrqen beta."
      description="This draft explains the intended limits of the early access product. It is not legal advice and does not replace a customer agreement."
    >
      <PublicPageCard>
        <h2>Beta terms</h2>
        <p>These terms are a working product notice. They need legal review before they are used as a binding agreement with customers.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>1. What the service does</h2>
        <p>Kyrqen provides document intake, extraction drafts, freight checks, cross-document review signals and organization workspaces. Features may change during beta. Availability, processing limits and support are not guaranteed unless agreed in writing.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>2. Operator responsibility</h2>
        <p>Kyrqen is a tool to help review documents and records. It is not a customs broker, carrier, port authority, freight forwarder, lawyer, tax adviser or customs declaration system. The customer and its authorized operators must check source documents, classifications, declarations, weights, tariffs, Incoterms, export controls and other rules that apply.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>3. Drafts and automatic checks</h2>
        <p>Extraction results and AI suggestions are drafts. A passing format check or container check digit does not prove that a container exists, that an identifier is registered, that cargo details are correct or that a shipment has cleared. An operator must compare the details with trusted records before approval.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>4. Customer data and permission</h2>
        <p>You must have the right to upload and process all information submitted to Kyrqen. Do not upload another party&apos;s private information or personal data without the required permission and legal safeguards.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>5. Fair use</h2>
        <p>Do not try to access another organization&apos;s records, disrupt the service, bypass access rules, upload unlawful content or use Kyrqen as the only basis for a customs, safety or financial decision.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>6. Beta status and future prices</h2>
        <p>The current beta does not start paid subscriptions or automatic billing. Any future prices, service levels, availability promises, liability terms and support terms must be written down before a paid service begins.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>7. Changes</h2>
        <p>These draft terms may change as the service develops. A customer agreement should state its start date, the legal names of the parties, the law that applies and how disputes will be handled.</p>
      </PublicPageCard>
    </PublicPageShell>
  );
}
