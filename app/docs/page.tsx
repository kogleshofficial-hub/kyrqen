import type { Metadata } from "next";
import { PublicPageCard, PublicPageShell } from "@/components/PublicPageShell";

export const metadata: Metadata = {
  title: "Documentation and methodology",
  description: "How Kyrqen parses freight documents, checks fields and handles human approval."
};

const references: Array<[string, string]> = [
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
    <PublicPageShell
      eyebrow="Documentation"
      title="How a packet becomes a reviewable draft."
      description="Kyrqen combines local document parsing, freight checks and optional text extraction. The source document remains the authority. Kyrqen prepares evidence for an operator to check."
    >
      <PublicPageCard>
        <h2>1. Document intake</h2>
        <p>An authenticated user submits a PDF to an organization workspace. The application checks the file type and size, stores the original in private storage, calculates a SHA-256 fingerprint and registers a pending document in the workspace.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>2. Text extraction and field evidence</h2>
        <p>Text inside the PDF is read locally first. Freight rules look for document types and fields such as references, parties, ports, container numbers, weights, packages and trade terms. When a local match is found, Kyrqen keeps page and line evidence with the extracted field.</p>
        <p className="mt-4">Optional provider-based extraction can send extracted PDF text, not the original PDF file, to a provider chosen by the workspace. Provider results are suggestions. They are checked against the expected data format and must be reviewed by an operator. If no provider is set up or extraction fails, the local result remains available.</p>
        <p className="mt-4">Scanned or image-only PDFs may not contain readable text. They must not be treated as successfully read just because the file uploaded. A separate OCR or manual review step may be needed.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>3. Freight checks</h2>
        <p>Kyrqen checks container number format and ISO 6346 check digits, then compares selected fields across linked documents. A mismatch is a reason to review the file. It does not prove which source is correct. Port identifiers, Incoterms and other trade details must be checked against the right authority, contract or source record.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>4. Human review and approval</h2>
        <p>Extraction does not create a shipment. An authorized owner, admin or operations user reviews the draft, checks missing fields and resolves blocking issues. The database approval step checks required fields and container check digits again before it creates or links a shipment record.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>5. Data and product limits</h2>
        <p>The current upload route accepts PDFs up to 4 MiB. Text extraction also has page and text-length limits. This beta is not an official customs declaration, carrier system, container register, cargo weighing system or cargo clearance service.</p>
      </PublicPageCard>
      <PublicPageCard>
        <h2>External standards and authority links</h2>
        <p>These links are reference material for operator research. Their presence does not mean Kyrqen is certified, approved or connected to the organizations behind each standard or authority.</p>
        <ul className="mt-4">
          {references.map(([label, url]) => (
            <li key={url}><a href={url} target="_blank" rel="noopener noreferrer">{label}</a></li>
          ))}
        </ul>
      </PublicPageCard>
      <PublicPageCard>
        <h2>Related pages</h2>
        <p>Read the <a href="/security">security safeguards</a>, <a href="/privacy">privacy notice</a> and <a href="/terms">beta terms</a> before testing the platform with real documents.</p>
      </PublicPageCard>
    </PublicPageShell>
  );
}
