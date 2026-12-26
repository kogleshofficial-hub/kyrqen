import type {Metadata} from "next";
import {MarketingPage} from "@/components/marketing-page";
export const metadata:Metadata={title:"Product changelog",description:"A concise record of product capabilities and engineering milestones."};
export default function ChangelogPage(){return <MarketingPage eyebrow="Changelog" title="Product notes, not vanity metrics." description="The current public application is an early beta. This page records verified areas of shipped work without implying uptime, adoption or service-level commitments.">
 <div className="page-card-grid">
  <article className="page-card"><p className="eyebrow">Document review</p><h3>Source-backed extraction</h3><p>Local PDF text parsing, deterministic freight-field extraction, page/line evidence and explicit pending review states.</p></article>
  <article className="page-card"><p className="eyebrow">Validation</p><h3>Freight-specific checks</h3><p>ISO 6346 container check-digit validation and cross-document discrepancy review for selected shipment fields.</p></article>
  <article className="page-card"><p className="eyebrow">Governance</p><h3>Approval boundary</h3><p>Role-checked review decisions and database-side re-validation before a draft writes a shipment record.</p></article>
  <article className="page-card"><p className="eyebrow">Operations</p><h3>Integrations and review controls</h3><p>Additional integration, counterparty intake, review attestation and operational protection foundations are present in the repository migrations and workspace routes.</p></article>
 </div>
 <h2>Engineering transparency</h2><p>The source repository contains application code and migration history. For exact code-level changes and dates, consult the <a href="https://github.com/kogleshofficial-hub/kyrqen/commits/main" target="_blank" rel="noopener noreferrer">public commit history</a>.</p>
 <p>Release notes will become more granular as the beta stabilizes. This page does not imply that every capability is enabled for every account or production environment.</p>
 </MarketingPage>}
