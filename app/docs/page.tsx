import type {Metadata} from "next";
import {MarketingPage} from "@/components/marketing-page";
export const metadata:Metadata={title:"Documentation and methodology",description:"How Kyrqen parses freight documents, validates fields and handles human approval."};
const references=[
 ["ISO 6346 : Freight container coding, identification and marking","https://www.iso.org/standard/6346"],
 ["BIC container owner-code register","https://www.bic-code.org/bic-codes/"],
 ["BIC BoxTech container database","https://www.bic-code.org/boxtech/"],
 ["UNECE UN/LOCODE","https://unece.org/trade/uncefact/unlocode"],
 ["IMO : Verified Gross Mass","https://www.imo.org/en/ourwork/safety/pages/verification-of-the-gross-mass.aspx"],
 ["ICC Incoterms® rules","https://iccwbo.org/business-solutions/incoterms-rules/"],
 ["World Customs Organization Data Model","https://www.wcoomd.org/datamodel"],
 ["Royal Malaysian Customs Department","https://www.customs.gov.my/en/"],
 ["Port Klang Authority","https://www.pka.gov.my/index.php/en/component/sppagebuilder/page/121"],
 ["Singapore Customs TradeNet","https://www.customs.gov.sg/doing-business/quick-links-for-traders/tradenet/"]
];
export default function DocsPage(){return <MarketingPage eyebrow="Documentation" title="How a packet becomes a reviewable draft." description="Kyrqen combines local document parsing, deterministic freight checks and optional structured extraction. The source document remains the authority; the application prepares evidence for an operator to verify.">
 <h2>1. Document intake</h2><p>An authenticated user submits a PDF to an organization workspace. The application checks file signature and size, stores the original in private storage, calculates a SHA-256 fingerprint and registers a pending document in the workspace.</p>
 <h2>2. Text extraction and field evidence</h2><p>Embedded PDF text is parsed locally first. Freight-specific rules identify candidate document types and fields such as references, parties, ports, container numbers, weights, packages and trade terms. Where a local match is available, Kyrqen retains page and line evidence alongside the extracted field.</p>
 <p>Optional provider-based extraction can send extracted PDF text-not the original PDF bytes-to a configured provider. Provider results are suggestions and remain subject to schema checks and operator verification. If no provider is configured or extraction fails, the deterministic local result remains available.</p>
 <p>Scanned or image-only PDFs may not contain a text layer. They must not be treated as successfully parsed merely because the file uploaded. A separate OCR or manual review step may be required.</p>
 <h2>3. Deterministic checks</h2><p>Kyrqen checks container-number format and ISO 6346 check digits, then compares selected fields across linked documents. A discrepancy is a review signal: it does not establish which source is correct. Port identifiers, Incoterms and other trade references must be verified against the applicable authority, contract or source record.</p>
 <h2>4. Human review and approval</h2><p>Extraction does not create a shipment. An authorized owner, admin or operations user reviews the draft, checks missing fields and resolves blocking issues. The database approval function re-validates required fields and container check digits before the shipment record is created or linked transactionally.</p>
 <h2>5. Data and operational limits</h2><p>The current upload route limits PDFs to 4 MiB. Text extraction has page and text-length bounds. This beta is not an authoritative customs declaration, carrier system, container registry, cargo weighing system or clearance service.</p>
 <h2>External standards and authority references</h2><p>These links are reference material for operator research. Their presence does not imply Kyrqen is certified, endorsed or integrated with the organizations behind each standard or authority.</p>
 <ul>{references.map(([label,url])=><li key={url}><a href={url} target="_blank" rel="noopener noreferrer">{label}</a></li>)}</ul>
 <h2>Related pages</h2><p>Read the <a href="/security">security safeguards</a>, <a href="/privacy">privacy notice</a> and <a href="/terms">beta terms</a> before evaluating the platform with non-synthetic documents.</p>
 </MarketingPage>}
