import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";

export const metadata: Metadata = {
  title: "Documentation and methodology",
  description: "How Kyrqen reviews freight documents, checks key details and keeps approval with a person."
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
] as const;

const cardClass = "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8";

export default function DocsPage() {
  return (
    <MarketingPage
      eyebrow="Documentation"
      title="How a packet becomes a reviewable draft."
      description="Kyrqen reads freight documents, checks key details and prepares evidence for a person to review. The original document remains the source of truth."
    >
      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">1. Document intake</h2>
        <p className="leading-relaxed text-slate-700">An approved user adds a PDF to an organization workspace. The app checks the file type and size, saves the original in private storage, makes a SHA-256 fingerprint and adds a pending document to the workspace.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">2. Text extraction and field evidence</h2>
        <div className="space-y-3 text-slate-700">
          <p className="leading-relaxed">Text inside the PDF is read locally first. Freight rules look for document types and fields such as references, parties, ports, container numbers, weights, package counts and trade terms. When a match is found, Kyrqen keeps the page and line that support the value.</p>
          <p className="leading-relaxed">Optional text services may receive text taken from the PDF, not the original PDF file. Their results are suggestions and still need checks and human review. If no service is set up or it fails, the local result stays available.</p>
          <p className="leading-relaxed">A scanned PDF may not contain readable text. It must not be treated as fully checked just because it uploaded. An OCR or manual review step may still be needed.</p>
        </div>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">3. Document checks</h2>
        <p className="leading-relaxed text-slate-700">Kyrqen checks container number format and ISO 6346 check digits, then compares selected details across linked files. A mismatch is a reason to review, not proof of which file is correct. Port codes, Incoterms and other trade details must be checked against the right authority, contract or source record.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">4. Human review and approval</h2>
        <p className="leading-relaxed text-slate-700">Reading a file does not create a shipment. An authorized owner, admin or operations user reviews the draft, checks missing details and resolves blocking issues. The approval step checks required fields and container digits again before the shipment record is created or linked.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">5. Data and operating limits</h2>
        <p className="leading-relaxed text-slate-700">The current upload route accepts PDFs up to 4 MiB. Text reading also has page and text-length limits. This beta is not a customs declaration system, carrier system, container register, cargo scale or cargo clearance service.</p>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">External standards and public references</h2>
        <p className="leading-relaxed text-slate-700">These links help operators check source rules. Their presence does not mean Kyrqen is certified, approved or connected to the groups behind them.</p>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-slate-700">
          {references.map(([label, url]) => (
            <li className="leading-relaxed" key={url}>
              <a className="font-semibold text-blue-700 underline underline-offset-2" href={url} target="_blank" rel="noopener noreferrer">{label}</a>
            </li>
          ))}
        </ul>
      </article>

      <article className={cardClass}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Related pages</h2>
        <p className="leading-relaxed text-slate-700">Read the <a className="font-semibold text-blue-700 underline underline-offset-2" href="/security">security safeguards</a>, <a className="font-semibold text-blue-700 underline underline-offset-2" href="/privacy">privacy notice</a> and <a className="font-semibold text-blue-700 underline underline-offset-2" href="/terms">beta terms</a> before testing with real documents.</p>
      </article>
    </MarketingPage>
  );
}
