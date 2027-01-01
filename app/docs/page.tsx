import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";

export const metadata: Metadata = {
  title: "Documentation and methodology",
  description: "How Kyrqen reads freight documents, checks fields and keeps approval with people."
};

const references = [
  ["ISO 6346: Freight container coding, identification and marking", "https://www.iso.org/standard/6346"],
  ["BIC container owner-code register", "https://www.bic-code.org/bic-codes/"],
  ["BIC BoxTech container database", "https://www.bic-code.org/boxtech/"],
  ["UNECE UN/LOCODE", "https://unece.org/trade/uncefact/unlocode"],
  ["IMO: Verified Gross Mass", "https://www.imo.org/en/ourwork/safety/pages/verification-of-the-gross-mass.aspx"],
  ["ICC Incoterms rules", "https://iccwbo.org/business-solutions/incoterms-rules/"],
  ["World Customs Organization Data Model", "https://www.wcoomd.org/datamodel"],
  ["Royal Malaysian Customs Department", "https://www.customs.gov.my/en/"],
  ["Port Klang Authority", "https://www.pka.gov.my/index.php/en/component/sppagebuilder/page/121"],
  ["Singapore Customs TradeNet", "https://www.customs.gov.sg/doing-business/quick-links-for-traders/tradenet/"]
];

export default function DocsPage() {
  return (
    <MarketingPage
      eyebrow="Documentation"
      title="How a packet becomes a reviewable draft."
      description="Kyrqen reads freight documents, runs set checks and prepares details for a person to review. The original document remains the source of truth."
    >
      <article className="public-page-card">
        <h2>1. Document intake</h2>
        <p>A signed-in user sends a PDF to an organization workspace. The app checks the file type and size, stores the original in private storage, creates a SHA-256 file fingerprint and adds a draft document to the workspace.</p>
      </article>

      <article className="public-page-card">
        <h2>2. Text reading and field evidence</h2>
        <p>Kyrqen first reads text stored inside the PDF. Freight rules look for document types and details such as references, parties, ports, container numbers, weights, packages and trade terms. When a match is found, the app keeps the page and line beside the field.</p>
        <p>When a model provider is set up, extracted PDF text can be sent to that provider for a second look. The original PDF file is not sent through this optional step. Model results are suggestions and must be checked by a person. If no provider is set up, or a provider is unavailable, the local result stays available.</p>
        <p>A scanned PDF may have no text to read. A successful upload does not mean the document was read. It may need a separate text-reading or manual review step.</p>
      </article>

      <article className="public-page-card">
        <h2>3. Set checks</h2>
        <p>Kyrqen checks container number format and ISO 6346 check digits, then compares selected fields across linked documents. A flagged difference does not tell you which document is right. Check ports, Incoterms and other trade details against the correct authority, contract or source record.</p>
      </article>

      <article className="public-page-card">
        <h2>4. Human review and approval</h2>
        <p>Reading a document does not create a shipment. An authorized owner, admin or operations user reviews the draft, checks missing fields and resolves issues. The database checks required fields and container digits again before the shipment record is created or linked.</p>
      </article>

      <article className="public-page-card">
        <h2>5. Data and service limits</h2>
        <p>The current upload route accepts PDFs up to 4 MiB. Text reading has page and text length limits. This beta is not a customs declaration system, carrier system, container register, cargo weighing system or shipment clearance service.</p>
      </article>

      <article className="public-page-card">
        <h2>External standards and authority links</h2>
        <p>These links help operators check source material. Their presence does not mean Kyrqen is certified by, approved by or connected to the groups behind them.</p>
        <ul>
          {references.map(([label, url]) => (
            <li key={url}><a href={url} target="_blank" rel="noopener noreferrer">{label}</a></li>
          ))}
        </ul>
      </article>

      <article className="public-page-card">
        <h2>Related pages</h2>
        <p>Read the <a href="/security">security page</a>, <a href="/privacy">privacy notice</a> and <a href="/terms">beta terms</a> before testing the app with real customer records.</p>
      </article>
    </MarketingPage>
  );
}
