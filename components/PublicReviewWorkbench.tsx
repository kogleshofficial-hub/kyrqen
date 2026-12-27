"use client";

import { useMemo, useState } from "react";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";

type DocumentId = "bl" | "invoice" | "packing";
type Language = "en" | "ms" | "zh" | "es";

const documents: Array<{
  id: DocumentId;
  type: string;
  name: string;
  status: "Amber" | "Green" | "Red";
  statusLabel: string;
  pageLine: string;
  excerpt: string;
  note: string;
}> = [
  {
    id: "bl",
    type: "B/L",
    name: "master-bill-of-lading.pdf",
    status: "Amber",
    statusLabel: "Review",
    pageLine: "Page 1 · Line 18",
    excerpt: "GROSS WEIGHT: 18,450.00 KG\nCONTAINER: MSKU9048215\nFREIGHT: PREPAID",
    note: "The container number needs a check-digit review. The gross weight is the reference value used in the sample comparison."
  },
  {
    id: "invoice",
    type: "CI",
    name: "commercial-invoice.pdf",
    status: "Green",
    statusLabel: "No sample flag",
    pageLine: "Page 1 · Line 16",
    excerpt: "INVOICE TOTAL: USD 42,800.00\nCURRENCY: USD\nTRADE TERM: FOB PORT KLANG",
    note: "The sample invoice values shown here have no displayed exception. This is not a live customer document."
  },
  {
    id: "packing",
    type: "PL",
    name: "packing-list.pdf",
    status: "Red",
    statusLabel: "Variance",
    pageLine: "Page 1 · Line 14",
    excerpt: "GROSS WEIGHT: 18,570.00 KG\nNET WEIGHT: 17,900.00 KG\nCONTAINER: MSKU9048215",
    note: "The gross weight differs from the Bill of Lading by 120.00 KG. Confirm the authoritative value with the shipper before making any change."
  }
];

const findings = [
  {
    id: "container",
    docId: "bl" as DocumentId,
    title: "Container check digit needs review",
    severity: "Red",
    summary: "MSKU9048215 has a supplied check digit of 5. The ISO 6346 calculation returns 1.",
    explanation: "A container number has a built-in check digit at the end. It helps catch typing mistakes, but it does not prove that the physical container exists or belongs to the shipment.",
    lesson: "The check digit is a quick arithmetic check over the first ten characters. Always compare the printed identifier with the source document or equipment plate before requesting an amendment."
  },
  {
    id: "weight",
    docId: "packing" as DocumentId,
    title: "Gross weight does not match",
    severity: "Amber",
    summary: "The Bill of Lading shows 18,450.00 KG. The Packing List shows 18,570.00 KG. Difference: +120.00 KG.",
    explanation: "Two documents describe the same shipment but give different total weights. Kyrqen can point out the difference; your team must confirm which document contains the correct figure.",
    lesson: "Gross weight includes the cargo and its packaging. Do not change a shipping document just to make two numbers match. Ask the responsible party to confirm the source value first."
  },
  {
    id: "confidence",
    docId: "invoice" as DocumentId,
    title: "Not sure — verify unclear scans",
    severity: "Not sure",
    summary: "Example uncertainty state: a blurry stamp or unclear scan should be sent to a person for review, not guessed.",
    explanation: "When a scan is difficult to read, an extraction system should say that it is uncertain. It should not turn a blurry character into a confident-looking value.",
    lesson: "Check the original page at readable zoom. Record the value only when the source is clear; otherwise keep it marked for manual verification."
  }
];

const emailCopy: Record<Language, (expected: string) => string> = {
  en: (expected) =>
    "Subject: Please verify shipment document details | DEMO-OCEAN-0148\n\nHello,\n\nPlease check the following sample shipment details against your original records before any amendment is made.\n\n1. Container number: the Bill of Lading shows MSKU9048215. Its supplied check digit is 5; the ISO 6346 calculation returns " + expected + ". Please verify the printed container identifier.\n2. Gross weight: the Bill of Lading shows 18,450.00 KG, while the Packing List shows 18,570.00 KG. Please confirm the correct gross weight and provide revised source documents if needed.\n\nNo document has been changed by this request. Please confirm the authoritative values.\n\nThank you,\nOperations Team\n\nIllustrative sample text only.",
  ms: (expected) =>
    "Subjek: Sila sahkan butiran dokumen penghantaran | DEMO-OCEAN-0148\n\nSalam,\n\nSila semak butiran sampel berikut dengan rekod asal sebelum sebarang pindaan dibuat.\n\n1. Nombor kontena: Bil Muatan menunjukkan MSKU9048215. Digit semakan yang dibekalkan ialah 5; pengiraan ISO 6346 memberikan " + expected + ". Sila sahkan nombor pada kontena atau dokumen asal.\n2. Berat kasar: Bil Muatan menunjukkan 18,450.00 KG, manakala Senarai Pembungkusan menunjukkan 18,570.00 KG. Sila sahkan berat kasar yang betul dan berikan dokumen sumber yang dikemas kini jika perlu.\n\nTiada dokumen diubah melalui permintaan ini. Sila sahkan nilai yang tepat.\n\nTerima kasih,\nPasukan Operasi\n\nTeks sampel ilustrasi sahaja.",
  zh: (expected) =>
    "主题：请核实货运文件资料 | DEMO-OCEAN-0148\n\n您好，\n\n在修改任何文件之前，请先根据原始记录核实以下示例货运资料。\n\n1. 集装箱号码：提单显示 MSKU9048215。提供的校验位为 5；ISO 6346 计算结果为 " + expected + "。请核对集装箱标识或原始文件。\n2. 毛重：提单显示 18,450.00 KG，装箱单显示 18,570.00 KG。请确认正确毛重；如有需要，请提供修订后的原始文件。\n\n本请求不会自动修改任何文件。请确认权威数值。\n\n谢谢，\n运营团队\n\n仅供演示的示例文本。",
  es: (expected) =>
    "Asunto: Verificación de los documentos del envío | DEMO-OCEAN-0148\n\nHola:\n\nAntes de modificar cualquier documento, comprueben estos datos de ejemplo con los registros originales.\n\n1. Número de contenedor: el conocimiento de embarque muestra MSKU9048215. El dígito de control indicado es 5; el cálculo ISO 6346 devuelve " + expected + ". Verifiquen el identificador impreso del contenedor.\n2. Peso bruto: el conocimiento de embarque indica 18.450,00 KG y la lista de empaque indica 18.570,00 KG. Confirmen el peso bruto correcto y envíen documentos fuente revisados si corresponde.\n\nEsta solicitud no modifica ningún documento. Confirmen los valores originales correctos.\n\nGracias,\nEquipo de Operaciones\n\nTexto de ejemplo ilustrativo."
};

export function PublicReviewWorkbench() {
  const [selectedDocument, setSelectedDocument] = useState<DocumentId>("bl");
  const [selectedFinding, setSelectedFinding] = useState("container");
  const [explained, setExplained] = useState(false);
  const [language, setLanguage] = useState<Language>("en");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const containerCheck = useMemo(() => validateISO6346ContainerNumber("MSKU9048215"), []);
  const selectedSource = documents.find((document) => document.id === selectedDocument) ?? documents[0];
  const finding = findings.find((item) => item.id === selectedFinding) ?? findings[0];
  const expectedDigit = String(containerCheck.calculatedCheckDigit ?? "—");
  const correctionText = emailCopy[language](expectedDigit);
  const weightDifference = 18570 - 18450;

  function chooseFinding(id: string) {
    const next = findings.find((item) => item.id === id);
    setSelectedFinding(id);
    if (next) setSelectedDocument(next.docId);
    setExplained(false);
    setCopyState("idle");
  }

  async function copyCorrection() {
    try {
      await navigator.clipboard.writeText(correctionText);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <div className="kr-workbench" aria-label="Interactive fictional freight document review">
      <div className="kr-passport-bar">
        <div className="kr-passport-main">
          <span className="kr-label">SAMPLE TRUST PASSPORT</span>
          <strong><span className="kr-status-dot kr-dot-amber" /> Amber review state</strong>
          <small>Packet-level sample signal · Not a supplier rating</small>
        </div>
        <div className="kr-passport-detail">
          <span className="kr-label">SHIPMENT</span>
          <strong>DEMO-OCEAN-0148</strong>
          <small>MYPKG Port Klang → SGSIN Singapore</small>
        </div>
        <div className="kr-cutoff-detail">
          <span className="kr-label">CARRIER CUT-OFF</span>
          <strong>Not connected in this sample</strong>
          <small>Use the confirmed carrier booking and SI/VGM cut-off.</small>
        </div>
      </div>

      <div className="kr-column-headings" aria-hidden="true">
        <span>01 / SOURCE DOCUMENTS</span>
        <span>02 / REVIEW FINDINGS</span>
        <span>03 / CORRECTION & SIGN-OFF</span>
      </div>

      <div className="kr-workbench-grid">
        <section className="kr-workbench-panel kr-source-panel" aria-label="Source documents">
          <div className="kr-panel-heading">
            <div><span className="kr-label">DOCUMENTS LEFT</span><h3>Source files</h3></div>
            <span className="kr-count">03 files</span>
          </div>
          <p className="kr-panel-intro">Choose a file to inspect its illustrative source excerpt.</p>
          <div className="kr-document-list">
            {documents.map((document) => (
              <button
                className={"kr-document-row" + (selectedDocument === document.id ? " is-selected" : "")}
                key={document.id}
                type="button"
                onClick={() => { setSelectedDocument(document.id); setCopyState("idle"); }}
                aria-pressed={selectedDocument === document.id}
              >
                <span className="kr-file-type">{document.type}</span>
                <span className="kr-document-copy"><strong>{document.name}</strong><small>{document.statusLabel}</small></span>
                <span className={"kr-status-pill kr-status-" + document.status.toLowerCase()}>{document.status}</span>
              </button>
            ))}
          </div>
          <div className="kr-source-excerpt" aria-live="polite">
            <div className="kr-source-excerpt-head">
              <span className="kr-label">HIGHLIGHTED SOURCE EXCERPT</span>
              <span>{selectedSource.pageLine}</span>
            </div>
            <pre>{selectedSource.excerpt}</pre>
            <p>{selectedSource.note}</p>
          </div>
          <p className="kr-demo-note">Fictional file names and values. No customer PDF is loaded in this public demo.</p>
        </section>

        <section className="kr-workbench-panel kr-findings-panel" aria-label="Flagged mistakes">
          <div className="kr-panel-heading">
            <div><span className="kr-label">MISTAKES MIDDLE</span><h3>Review findings</h3></div>
            <span className="kr-count">2 checks + 1 example</span>
          </div>
          <p className="kr-panel-intro">Select a finding to jump to its source. Kyrqen flags; an operator verifies.</p>
          <div className="kr-findings-list">
            {findings.map((item) => (
              <article className={"kr-finding-card" + (selectedFinding === item.id ? " is-active" : "")} key={item.id}>
                <button className="kr-finding-select" type="button" onClick={() => chooseFinding(item.id)} aria-pressed={selectedFinding === item.id}>
                  <span className={"kr-status-pill kr-status-" + item.severity.toLowerCase().replaceAll(" ", "-")}>{item.severity}</span>
                  <strong>{item.title}</strong>
                  <span className="kr-finding-summary">{item.id === "container"
                    ? "MSKU9048215 · supplied 5 / calculated " + expectedDigit
                    : item.id === "weight"
                      ? "18,450.00 KG vs 18,570.00 KG · +" + weightDifference.toFixed(2) + " KG"
                      : "Illustrative low-confidence OCR handling"}</span>
                </button>
                <p>{item.summary}</p>
                <button className="kr-explain-button" type="button" onClick={() => { setSelectedFinding(item.id); setSelectedDocument(item.docId); setExplained(!explained || selectedFinding !== item.id); }}>
                  {explained && selectedFinding === item.id ? "Hide beginner explanation" : "Explain like I’m new"}
                  <span aria-hidden="true">{explained && selectedFinding === item.id ? "−" : "+"}</span>
                </button>
                {explained && selectedFinding === item.id ? (
                  <div className="kr-explanation" aria-live="polite">
                    <p>{item.explanation}</p>
                    <strong>1-minute lesson</strong>
                    <p>{item.lesson}</p>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
          <div className="kr-not-sure-callout">
            <span className="kr-status-pill kr-status-not-sure">Not sure</span>
            <p>When a scan is unclear, the right result is “Please verify manually” — not a confident guess.</p>
          </div>
        </section>

        <section className="kr-workbench-panel kr-fix-panel" aria-label="Correction email and approval checklist">
          <div className="kr-panel-heading">
            <div><span className="kr-label">FIX RIGHT</span><h3>Prepare the correction</h3></div>
            <span className="kr-count">Human-led</span>
          </div>
          <p className="kr-panel-intro">Create a clear request for the source owner. Nothing is sent or amended automatically.</p>
          <label className="kr-select-label" htmlFor="kr-language">Working language</label>
          <select id="kr-language" className="kr-language-select" value={language} onChange={(event) => { setLanguage(event.target.value as Language); setCopyState("idle"); }}>
            <option value="en">English</option>
            <option value="ms">Bahasa Melayu</option>
            <option value="zh">中文 · Mandarin</option>
            <option value="es">Español</option>
          </select>
          <div className="kr-email-preview">
            <span className="kr-label">CORRECTION EMAIL PREVIEW</span>
            <pre>{correctionText}</pre>
          </div>
          <button className="kr-copy-button" type="button" onClick={copyCorrection}>{copyState === "copied" ? "Copied correction text" : copyState === "failed" ? "Copy unavailable — select text above" : "Copy correction email"}</button>

          <div className="kr-checklist">
            <div className="kr-checklist-heading"><span className="kr-label">PILOT CHECKLIST</span><span className="kr-status-pill kr-status-red">Not ready</span></div>
            <div><span>Container number check</span><strong className="kr-check-fail">Review required</strong></div>
            <div><span>Gross weights aligned</span><strong className="kr-check-warn">Difference found</strong></div>
            <div><span>Bank details verified</span><strong>Not checked</strong></div>
            <div><span>Operator sign-off</span><strong>Required</strong></div>
          </div>
          <div className="kr-commit-gate"><strong>Commit gate stays closed.</strong><span>This sample cannot approve a shipment, update source files or write to a production ledger.</span></div>
        </section>
      </div>
      <div className="kr-workbench-foot">
        <span>CHECK → SCORE → FIX → SHARE</span>
        <span>Source evidence first · Human sign-off before commit</span>
        <span>Illustrative sample only</span>
      </div>
    </div>
  );
}
