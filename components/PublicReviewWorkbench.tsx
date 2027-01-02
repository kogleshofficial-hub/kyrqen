"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import OperationsCopilot, { type OperationsCopilotContext } from "@/components/OperationsCopilot";

type DocumentId = "bl" | "invoice" | "packing";
type Language = "en" | "ms" | "zh" | "es";
type Pane = "source" | "findings" | "correction";

const routeOptions = [
  { id: "asia-europe", label: "SHA (Shanghai) → RTM (Rotterdam)" },
  { id: "intra-asia", label: "PKG (Port Klang) → SIN (Singapore)" },
  { id: "trans-pacific", label: "BUS (Busan) → LAX (Los Angeles)" }
] as const;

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
    pageLine: "Page 1 · Lines 18–20",
    excerpt: "GROSS WEIGHT: 18,450.00 KG\nCONTAINER: MSKU9048215\nFREIGHT: PREPAID",
    note: "The Bill of Lading is the comparison reference in this illustrative packet. The container check digit and gross-weight value both require source-owner confirmation."
  },
  {
    id: "invoice",
    type: "CI",
    name: "commercial-invoice.pdf",
    status: "Green",
    statusLabel: "No sample flag",
    pageLine: "Page 1 · Lines 14–16",
    excerpt: "INVOICE TOTAL: USD 42,800.00\nCURRENCY: USD\nTRADE TERM: FOB SHANGHAI",
    note: "The displayed invoice fields have no sample exception. A clean sample field is not a guarantee that every invoice field is complete or correct."
  },
  {
    id: "packing",
    type: "PL",
    name: "packing-list.pdf",
    status: "Red",
    statusLabel: "Variance",
    pageLine: "Page 1 · Lines 14–16",
    excerpt: "GROSS WEIGHT: 18,570.00 KG\nNET WEIGHT: 17,900.00 KG\nCONTAINER: MSKU9048215",
    note: "The Packing List gross weight differs from the Bill of Lading by 120.00 KG. Confirm the authoritative figure with the shipper before changing either document."
  }
];

const findings = [
  {
    id: "container",
    docId: "bl" as DocumentId,
    evidenceLine: "CONTAINER: MSKU9048215",
    title: "Container check digit needs review",
    severity: "Red",
    summary: "MSKU9048215 has a supplied check digit of 5. The ISO 6346 calculation returns 1.",
    explanation: "A container number ends with a check digit calculated from the preceding characters. It catches many typing errors, but it does not prove that a physical container exists or belongs to this shipment.",
    lesson: "Compare the printed equipment identifier with the source document and equipment plate. A mathematical pass is one validation signal, not proof of physical identity."
  },
  {
    id: "weight",
    docId: "bl" as DocumentId,
    evidenceLine: "GROSS WEIGHT: 18,450.00 KG",
    title: "Gross weight does not match",
    severity: "Amber",
    summary: "The Bill of Lading shows 18,450.00 KG. The Packing List shows 18,570.00 KG. Difference: +120.00 KG.",
    explanation: "Two documents describe the same shipment but give different total weights. Kyrqen can identify the variance and show the source line; your team must confirm which figure is authoritative.",
    lesson: "Do not change a document merely to make two values match. Ask the responsible source owner to confirm the correct gross weight and provide revised source documents where necessary."
  },
  {
    id: "confidence",
    docId: "invoice" as DocumentId,
    evidenceLine: null,
    title: "Unclear source — verify manually",
    severity: "Not sure",
    summary: "Example uncertainty state: an unclear scan or stamp should be reviewed by a person, not silently guessed.",
    explanation: "An extraction process should preserve uncertainty when the source is difficult to read. A confident-looking value is not a substitute for legible source evidence.",
    lesson: "Open the original page at readable zoom. Record a value only when the source supports it; otherwise keep the field marked for manual verification."
  }
];

const activeFindings = findings.filter((item) => item.id !== "confidence");

const emailCopy: Record<Language, (expected: string, route: string) => string> = {
  en: (expected, route) =>
    "Subject: Please verify shipment document details | GLOBAL-OCEAN-0148\n\nHello,\n\nPlease check the following sample shipment details for " + route + " against your original records before any amendment is made.\n\n1. Container number: the Bill of Lading shows MSKU9048215. Its supplied check digit is 5; the ISO 6346 calculation returns " + expected + ". Please verify the printed container identifier.\n2. Gross weight: the Bill of Lading shows 18,450.00 KG, while the Packing List shows 18,570.00 KG. Please confirm the correct gross weight and provide revised source documents if needed.\n\nNo document has been changed by this request. Please confirm the authoritative values.\n\nThank you,\nOperations Team\n\nIllustrative sample text only.",
  ms: (expected, route) =>
    "Subjek: Sila sahkan butiran dokumen penghantaran | GLOBAL-OCEAN-0148\n\nSalam,\n\nSila semak butiran sampel bagi laluan " + route + " dengan rekod asal sebelum sebarang pindaan dibuat.\n\n1. Nombor kontena: Bil Muatan menunjukkan MSKU9048215. Digit semakan yang dibekalkan ialah 5; pengiraan ISO 6346 memberikan " + expected + ". Sila sahkan nombor pada kontena atau dokumen asal.\n2. Berat kasar: Bil Muatan menunjukkan 18,450.00 KG, manakala Senarai Pembungkusan menunjukkan 18,570.00 KG. Sila sahkan berat kasar yang betul dan berikan dokumen sumber yang dikemas kini jika perlu.\n\nTiada dokumen diubah melalui permintaan ini. Sila sahkan nilai yang tepat.\n\nTerima kasih,\nPasukan Operasi\n\nTeks sampel ilustrasi sahaja.",
  zh: (expected, route) =>
    "主题：请核实货运文件资料 | GLOBAL-OCEAN-0148\n\n您好，\n\n在修改任何文件之前，请根据原始记录核实 " + route + " 航线的以下示例货运资料。\n\n1. 集装箱号码：提单显示 MSKU9048215。提供的校验位为 5；ISO 6346 计算结果为 " + expected + "。请核对集装箱标识或原始文件。\n2. 毛重：提单显示 18,450.00 KG，装箱单显示 18,570.00 KG。请确认正确毛重；如有需要，请提供修订后的原始文件。\n\n本请求不会自动修改任何文件。请确认权威数值。\n\n谢谢，\n运营团队\n\n仅供演示的示例文本。",
  es: (expected, route) =>
    "Asunto: Verificación de los documentos del envío | GLOBAL-OCEAN-0148\n\nHola:\n\nAntes de modificar cualquier documento, comprueben los siguientes datos de ejemplo de la ruta " + route + " con los registros originales.\n\n1. Número de contenedor: el conocimiento de embarque muestra MSKU9048215. El dígito de control indicado es 5; el cálculo ISO 6346 devuelve " + expected + ". Verifiquen el identificador impreso del contenedor.\n2. Peso bruto: el conocimiento de embarque indica 18.450,00 KG y la lista de empaque indica 18.570,00 KG. Confirmen el peso bruto correcto y envíen documentos fuente revisados si corresponde.\n\nEsta solicitud no modifica ningún documento. Confirmen los valores originales correctos.\n\nGracias,\nEquipo de Operaciones\n\nTexto de ejemplo ilustrativo."
};

const chatCopy: Record<Language, (route: string, expected: string) => string> = {
  en: (route, expected) => "Hi, could you please verify the sample shipment on " + route + "?\\n\\n• Container: MSKU9048215 (supplied digit 5, calculated " + expected + ")\\n• Gross weight: B/L 18,450 KG vs Packing List 18,570 KG\\n\\nPlease confirm the authoritative values and share revised source documents if needed. Nothing has been changed.",
  ms: (route, expected) => "Salam, boleh sahkan penghantaran sampel bagi laluan " + route + "?\\n\\n• Kontena: MSKU9048215 (digit diberi 5, pengiraan " + expected + ")\\n• Berat kasar: B/L 18,450 KG berbanding Senarai Pembungkusan 18,570 KG\\n\\nSila sahkan nilai yang betul dan kongsi dokumen sumber yang dikemas kini jika perlu. Tiada dokumen diubah.",
  zh: (route, expected) => "您好，请核实 " + route + " 的示例货运资料。\\n\\n• 集装箱：MSKU9048215（提供校验位 5，计算结果 " + expected + "）\\n• 毛重：提单 18,450 KG，装箱单 18,570 KG\\n\\n请确认正确数值，并在需要时提供修订后的原始文件。文件尚未更改。",
  es: (route, expected) => "Hola, ¿podrían verificar el envío de muestra en la ruta " + route + "?\\n\\n• Contenedor: MSKU9048215 (dígito indicado 5, calculado " + expected + ")\\n• Peso bruto: B/L 18.450 KG frente a lista de empaque 18.570 KG\\n\\nConfirmen los valores correctos y compartan documentos fuente revisados si hace falta. No se ha modificado ningún documento."
};

export function PublicReviewWorkbench() {
  const [selectedDocument, setSelectedDocument] = useState<DocumentId>("bl");
  const [selectedFinding, setSelectedFinding] = useState("container");
  const [activeEvidenceLine, setActiveEvidenceLine] = useState<string | null>("CONTAINER: MSKU9048215");
  const [explained, setExplained] = useState(false);
  const [language, setLanguage] = useState<Language>("en");
  const [routeId, setRouteId] = useState<(typeof routeOptions)[number]["id"]>("asia-europe");
  const [mobilePane, setMobilePane] = useState<Pane>("source");
  const [resolvedFindingIds, setResolvedFindingIds] = useState<string[]>([]);
  const [commitGateUnlocked, setCommitGateUnlocked] = useState(false);
  const [gateMessage, setGateMessage] = useState("");
  const [emailCopyState, setEmailCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [chatCopyState, setChatCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [shareCopyState, setShareCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [copilotOpen, setCopilotOpen] = useState(false);
  const workbenchRef = useRef<HTMLDivElement>(null);
  const sampleCopilotContext = useMemo<OperationsCopilotContext>(() => ({
    userEmail: "",
    workspaceName: "Illustrative Sample",
    shipmentCount: 1,
    documentCount: 3,
    pendingCount: 2,
    discrepancyCount: 2,
    documents: [
      {
        id: "sample-bl",
        shipment_id: "sample-shipment",
        file_name: "master-bill-of-lading.pdf",
        document_type: "bill_of_lading",
        processing_status: "complete",
        extraction_review_status: "pending",
        missing_fields: [],
        processing_error: null,
        extracted_data: {
          shipment_reference: "GLOBAL-OCEAN-0148",
          bill_of_lading_number: null,
          air_waybill_number: null,
          container_numbers: ["MSKU9048215"],
          gross_weight: 18450,
          weight_unit: "kg",
          net_weight: null,
          net_weight_unit: "kg",
          incoterms: null,
          freight_payment_terms: "PREPAID",
          origin_unlocode: "CNSHA",
          destination_unlocode: "NLRTM"
        }
      },
      {
        id: "sample-invoice",
        shipment_id: "sample-shipment",
        file_name: "commercial-invoice.pdf",
        document_type: "commercial_invoice",
        processing_status: "complete",
        extraction_review_status: "approved",
        missing_fields: [],
        processing_error: null,
        extracted_data: {
          shipment_reference: "GLOBAL-OCEAN-0148",
          bill_of_lading_number: null,
          air_waybill_number: null,
          container_numbers: [],
          gross_weight: null,
          weight_unit: "kg",
          net_weight: null,
          net_weight_unit: "kg",
          incoterms: "FOB",
          freight_payment_terms: null,
          origin_unlocode: "CNSHA",
          destination_unlocode: "NLRTM"
        }
      },
      {
        id: "sample-packing",
        shipment_id: "sample-shipment",
        file_name: "packing-list.pdf",
        document_type: "packing_list",
        processing_status: "complete",
        extraction_review_status: "pending",
        missing_fields: [],
        processing_error: null,
        extracted_data: {
          shipment_reference: "GLOBAL-OCEAN-0148",
          bill_of_lading_number: null,
          air_waybill_number: null,
          container_numbers: ["MSKU9048215"],
          gross_weight: 18570,
          weight_unit: "kg",
          net_weight: 17900,
          net_weight_unit: "kg",
          incoterms: null,
          freight_payment_terms: null,
          origin_unlocode: "CNSHA",
          destination_unlocode: "NLRTM"
        }
      }
    ],
    shipments: [{
      reference: "GLOBAL-OCEAN-0148",
      bill_of_lading_number: null,
      air_waybill_number: null,
      container_numbers: ["MSKU9048215"],
      incoterms: "FOB",
      freight_payment_terms: "PREPAID",
      origin_unlocode: "CNSHA",
      destination_unlocode: "NLRTM",
      gross_weight: 18450,
      weight_unit: "kg",
      net_weight: 17900,
      net_weight_unit: "kg"
    }],
    discrepancies: [
      {
        id: "sample-container-check",
        shipment_id: "sample-shipment",
        title: "Container check digit needs review",
        description: "The sample Bill of Lading shows MSKU9048215. The supplied check digit is 5 and the calculated digit is 1.",
        field_key: "container_numbers",
        severity: "critical",
        rule_code: "CONTAINER_CHECK_DIGIT",
        observed_values: { container: "MSKU9048215", suppliedDigit: 5, expectedDigit: 1 },
        source_document_ids: ["sample-bl"],
        status: "open"
      },
      {
        id: "sample-weight-variance",
        shipment_id: "sample-shipment",
        title: "Gross weight variance",
        description: "The Bill of Lading shows 18,450 KG and the Packing List shows 18,570 KG. The sample difference is 120 KG.",
        field_key: "gross_weight",
        severity: "warning",
        rule_code: "CROSS_DOCUMENT_GROSS_WEIGHT",
        observed_values: { billOfLadingKg: 18450, packingListKg: 18570, differenceKg: 120 },
        source_document_ids: ["sample-bl", "sample-packing"],
        status: "open"
      }
    ]
  }), []);

  const containerCheck = useMemo(() => validateISO6346ContainerNumber("MSKU9048215"), []);
  const selectedSource = documents.find((document) => document.id === selectedDocument) ?? documents[0];
  const expectedDigit = String(containerCheck.calculatedCheckDigit ?? "—");
  const routeLabel = routeOptions.find((route) => route.id === routeId)?.label ?? routeOptions[0].label;
  const routeEmailLabel = routeLabel.replace(" → ", " to ");
  const correctionText = emailCopy[language](expectedDigit, routeEmailLabel);
  const shortMessage = chatCopy[language](routeEmailLabel, expectedDigit);
  const weightDifference = 18570 - 18450;
  const unresolvedCount = activeFindings.filter((item) => !resolvedFindingIds.includes(item.id)).length;
  const allFlagsResolved = unresolvedCount === 0;
  const sourceLines = selectedSource.excerpt.split("\n");

  function chooseFinding(id: string) {
    const next = findings.find((item) => item.id === id);
    if (!next) return;
    setSelectedFinding(id);
    setSelectedDocument(next.docId);
    setActiveEvidenceLine(next.evidenceLine);
    setExplained(false);
    setEmailCopyState("idle");
    setChatCopyState("idle");
    setMobilePane("source");
  }

  function chooseDocument(id: DocumentId) {
    setSelectedDocument(id);
    setActiveEvidenceLine(null);
    setEmailCopyState("idle");
    setChatCopyState("idle");
  }

  async function copyCorrection() {
    try {
      await navigator.clipboard.writeText(correctionText);
      setEmailCopyState("copied");
    } catch {
      setEmailCopyState("failed");
    }
  }

  const copyChatMessage = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shortMessage);
      setChatCopyState("copied");
    } catch {
      setChatCopyState("failed");
    }
  }, [shortMessage]);

  async function copyVerificationLink() {
    const snapshot = {
      version: 1,
      packet: "GLOBAL-OCEAN-0148",
      route: routeId,
      flags: [
        { code: "CONTAINER_CHECK_DIGIT", severity: "red" },
        { code: "CROSS_DOCUMENT_GROSS", severity: "amber" }
      ]
    };
    try {
      const encoded = btoa(JSON.stringify(snapshot));
      const url = window.location.origin + "/verify?packet=" + encodeURIComponent(encoded);
      await navigator.clipboard.writeText(url);
      setShareCopyState("copied");
    } catch {
      setShareCopyState("failed");
    }
  }

  function acknowledgeSelected() {
    if (!activeFindings.some((item) => item.id === selectedFinding)) return;
    setResolvedFindingIds((current) => current.includes(selectedFinding) ? current : [...current, selectedFinding]);
    setCommitGateUnlocked(false);
    setGateMessage("The selected sample flag is acknowledged in this browser.");
  }

  function unlockCommitGate() {
    if (!allFlagsResolved) {
      setGateMessage("Resolve both active sample flags before unlocking the sample gate.");
      return;
    }
    setCommitGateUnlocked(true);
    setGateMessage("Sample gate unlocked. This does not approve or write a production shipment.");
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if (!workbenchRef.current?.contains(document.activeElement) && document.activeElement !== document.body) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const key = event.key.toLowerCase();
      if (key === "j" || key === "k") {
        event.preventDefault();
        const currentIndex = activeFindings.findIndex((item) => item.id === selectedFinding);
        const nextIndex = key === "j"
          ? (currentIndex + 1 + activeFindings.length) % activeFindings.length
          : (currentIndex - 1 + activeFindings.length) % activeFindings.length;
        const next = activeFindings[nextIndex];
        setSelectedFinding(next.id);
        setSelectedDocument(next.docId);
        setActiveEvidenceLine(next.evidenceLine);
        setExplained(false);
        setMobilePane("source");
      } else if (key === "a") {
        if (!activeFindings.some((item) => item.id === selectedFinding)) return;
        event.preventDefault();
        setResolvedFindingIds((current) => current.includes(selectedFinding) ? current : [...current, selectedFinding]);
        setCommitGateUnlocked(false);
        setGateMessage("The selected sample flag is acknowledged in this browser.");
      } else if (key === "c") {
        event.preventDefault();
        void copyChatMessage();
      } else if (key === "enter") {
        event.preventDefault();
        if (allFlagsResolved) {
          setCommitGateUnlocked(true);
          setGateMessage("Sample gate unlocked. This does not approve or write a production shipment.");
        } else {
          setGateMessage("Resolve both active sample flags before unlocking the sample gate.");
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedFinding, resolvedFindingIds, allFlagsResolved, copyChatMessage]);

  return (
    <div className="kr-workbench" ref={workbenchRef} tabIndex={0} aria-label="Interactive illustrative global freight document review">
      <div className="kr-passport-bar">
        <div className="kr-passport-main">
          <span className="kr-label">GLOBAL SAMPLE PACKET</span>
          <strong><span className="kr-status-dot kr-dot-amber" /> Amber review state · Packet-level</strong>
          <small>Draft first. Verify next. Commit last.</small>
        </div>
        <div className="kr-passport-detail">
          <span className="kr-label">PACKET REFERENCE</span>
          <strong>GLOBAL-OCEAN-0148</strong>
          <label className="kr-route-label" htmlFor="kr-route-switcher">GLOBAL TRADE LANE</label>
          <select id="kr-route-switcher" className="kr-route-switcher" value={routeId} onChange={(event) => { setRouteId(event.target.value as typeof routeId); setEmailCopyState("idle"); setChatCopyState("idle"); }}>
            {routeOptions.map((route) => <option key={route.id} value={route.id}>{route.label}</option>)}
          </select>
        </div>
        <div className="kr-cutoff-detail">
          <span className="kr-label">CARRIER CUT-OFF</span>
          <strong>Not connected in this sample</strong>
          <small>· Use the confirmed carrier booking and SI/VGM cut-off.</small>
        </div>
      </div>

      <div className="kr-workflow-line" id="how-it-works">
        <strong>1. Drop files</strong><span>→</span><strong>2. Review flags</strong><span>→</span><strong>3. Approve &amp; send</strong>
        <small>Local checks prepare evidence. An authorized person owns the decision.</small>
      </div>
      <div className="kr-copilot-demo-launch">
        <div>
          <strong>Ask Kyrqen Helper about this sample</strong>
          <span>Try a real browser AI answer grounded in the three sample files and their two review flags.</span>
        </div>
        <button type="button" onClick={() => setCopilotOpen(true)}>Open Kyrqen Helper</button>
      </div>

      <div className="kr-mobile-tabs lg:hidden" role="tablist" aria-label="Kyrqen workflow steps">
        <button type="button" role="tab" aria-selected={mobilePane === "source"} onClick={() => setMobilePane("source")}>1 Drop files</button>
        <button type="button" role="tab" aria-selected={mobilePane === "findings"} onClick={() => setMobilePane("findings")}>2 Review flags</button>
        <button type="button" role="tab" aria-selected={mobilePane === "correction"} onClick={() => setMobilePane("correction")}>3 Approve &amp; send</button>
      </div>

      <div className={"kr-column-headings"} aria-hidden="true">
        <span>Source Files</span>
        <span>Review flags</span>
        <span>Correction &amp; Approval</span>
      </div>

      <div className="kr-workbench-grid" data-mobile-pane={mobilePane}>
        <section className="kr-workbench-panel kr-source-panel" id="kr-source-pane" aria-label="Source documents">
          <div className="kr-panel-heading">
            <div><span className="kr-label">SOURCE DOCUMENTS</span><h3>Source files</h3></div>
            <span className="kr-count">03 files</span>
          </div>
          <p className="kr-panel-intro">Select a source file or choose a finding to jump to its cited evidence line.</p>
          <div className="kr-document-list">
            {documents.map((document) => (
              <button
                className={"kr-document-row" + (selectedDocument === document.id ? " is-selected" : "")}
                key={document.id}
                type="button"
                onClick={() => chooseDocument(document.id)}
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
              <span className="kr-label">SOURCE LINE EVIDENCE</span>
              <span>{selectedSource.pageLine}</span>
            </div>
            <pre><code>{sourceLines.map((line) => (
              <span className={"kr-source-line" + (activeEvidenceLine === line ? " is-pulsing" : "")} key={line}>{line}</span>
            ))}</code></pre>
            <p>{selectedSource.note}</p>
            {activeEvidenceLine ? <span className="kr-evidence-anchor">Selected evidence · {activeEvidenceLine}</span> : null}
          </div>
          <p className="kr-demo-note">Illustrative source excerpts and filenames only. No production customer PDF is loaded in this public sample.</p>
        </section>

        <section className="kr-workbench-panel kr-findings-panel" id="kr-findings-pane" aria-label="Review findings">
          <div className="kr-panel-heading">
            <div><span className="kr-label">RULE ENGINE OUTPUT</span><h3>Review flags</h3></div>
            <span className="kr-count">{unresolvedCount} unresolved</span>
          </div>
          <p className="kr-panel-intro">Select a finding to open its source file and highlight the exact cited line.</p>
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
                      : "Illustrative low-confidence source handling"}</span>
                </button>
                <p>{item.summary}</p>
                <button className="kr-explain-button" type="button" onClick={() => { setSelectedFinding(item.id); setExplained(!explained || selectedFinding !== item.id); }}>
                  {explained && selectedFinding === item.id ? "Hide explanation" : "Explain the reason"}
                  <span aria-hidden="true">{explained && selectedFinding === item.id ? "−" : "+"}</span>
                </button>
                {explained && selectedFinding === item.id ? (
                  <div className="kr-explanation" aria-live="polite">
                    <p>{item.explanation}</p>
                    <strong>Operator review note</strong>
                    <p>{item.lesson}</p>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
          <div className="kr-not-sure-callout">
            <span className="kr-status-pill kr-status-not-sure">Not sure</span>
            <p>When a source scan is unclear, use “verify manually” rather than guessing a value.</p>
          </div>
        </section>

        <section className="kr-workbench-panel kr-fix-panel" id="kr-correction-pane" aria-label="Correction and sign-off">
          <div className="kr-panel-heading">
            <div><span className="kr-label">CORRECTION DRAFT</span><h3>Correction &amp; approval</h3></div>
            <span className="kr-count">Human-led</span>
          </div>
          <p className="kr-panel-intro">Prepare a source-owner request. Nothing is sent, amended or committed by this sample.</p>
          <label className="kr-select-label" htmlFor="kr-language">WORKING LANGUAGE</label>
          <select id="kr-language" className="kr-language-select" value={language} onChange={(event) => { setLanguage(event.target.value as Language); setEmailCopyState("idle"); setChatCopyState("idle"); }}>
            <option value="en">English</option>
            <option value="ms">Bahasa Melayu</option>
            <option value="zh">中文 · Mandarin</option>
            <option value="es">Español</option>
          </select>
          <div className="kr-email-preview">
            <span className="kr-label">FULL CORRECTION EMAIL PREVIEW</span>
            <pre>{correctionText}</pre>
          </div>
          <div className="kr-copy-actions">
            <button className="kr-copy-button" type="button" onClick={copyCorrection}>
              {emailCopyState === "copied" ? "Email copied" : emailCopyState === "failed" ? "Email copy unavailable" : "Copy Correction Email"}
            </button>
            <button className="kr-copy-button kr-copy-button-secondary" type="button" onClick={copyChatMessage}>
              {chatCopyState === "copied" ? "Chat message copied" : chatCopyState === "failed" ? "Chat copy unavailable" : "Copy for WhatsApp / WeChat"}
            </button>
          </div>
          <p className="kr-copy-feedback" aria-live="polite">
            {emailCopyState === "copied" ? "The full translated correction email was copied." : chatCopyState === "copied" ? "The concise translated chat message was copied." : emailCopyState === "failed" || chatCopyState === "failed" ? "Clipboard access was blocked by the browser. Select the preview text to copy it." : "The chat note is a short coordination message for supplier or shipper follow-up."}
          </p>
          <div className="kr-share-snapshot">
            <div><strong>Share this sample finding</strong><small>Only the sample reference, route and rule names are included. No real customer values are shared.</small></div>
            <button type="button" onClick={copyVerificationLink}>
              {shareCopyState === "copied" ? "Verification link copied" : shareCopyState === "failed" ? "Copy unavailable" : "Share Verification Link ↗"}
            </button>
          </div>

          <div className="kr-checklist">
            <div className="kr-checklist-heading">
              <span className="kr-label">REVIEW CHECKLIST</span>
              <span className={"kr-status-pill " + (allFlagsResolved ? "kr-status-green" : "kr-status-red")}>{unresolvedCount} unresolved</span>
            </div>
            {activeFindings.map((item) => {
              const resolved = resolvedFindingIds.includes(item.id);
              return (
                <div key={item.id}>
                  <span>{item.id === "container" ? "Container number check" : "Gross weight variance"}</span>
                  <strong className={resolved ? "kr-check-pass" : item.id === "container" ? "kr-check-fail" : "kr-check-warn"}>
                    {resolved ? "Acknowledged in sample" : item.id === "container" ? "Review required" : "120.00 KG difference"}
                  </strong>
                </div>
              );
            })}
            <div><span>Selected flag</span><strong>{selectedFinding === "confidence" ? "Manual inspection" : activeFindings.find((item) => item.id === selectedFinding)?.title ?? "Review required"}</strong></div>
            <button className="kr-ack-button" type="button" onClick={acknowledgeSelected} disabled={!activeFindings.some((item) => item.id === selectedFinding)}>
              Acknowledge / Override selected flag <kbd>A</kbd>
            </button>
            <small className="kr-shortcut-hint">J / K move between flags. A acknowledges the selected flag. C copies the chat note. Enter unlocks the sample gate when both active flags are resolved.</small>
          </div>
          <div className={"kr-commit-gate" + (commitGateUnlocked ? " is-ready" : "")} aria-live="polite">
            <span className="kr-label">COMMIT GATE</span>
            <strong>{commitGateUnlocked ? "SAMPLE GATE UNLOCKED" : allFlagsResolved ? "READY TO UNLOCK" : "LOCKED · " + unresolvedCount + " UNRESOLVED FLAGS"}</strong>
            <span>{gateMessage || (allFlagsResolved ? "Press Enter or use the button to unlock this sample gate." : "Resolve or acknowledge each active sample flag before unlocking the gate.")}</span>
            <button type="button" onClick={unlockCommitGate} disabled={!allFlagsResolved}>Unlock commit gate <kbd>Enter</kbd></button>
          </div>
        </section>
      </div>
      <div className="kr-workbench-foot">
        <span>LOCAL SAMPLE DATA ONLY</span>
        <span>Flags link to source-line evidence</span>
        <span>Production approvals stay in the authenticated workspace</span>
      </div>
      <OperationsCopilot
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        context={sampleCopilotContext}
        contextError=""
        localOnly
      />
    </div>
  );
}
