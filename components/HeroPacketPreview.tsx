"use client";

import { useState } from "react";

type DocumentCode = "BL" | "CI" | "PL" | "AWB";
type ApprovalChoice = "left" | "right";
type SampleScenarioId = "ocean" | "air" | "clean";

type InspectorField = {
  label: string;
  value: string;
  tone?: "warning" | "success";
};

type PacketDocument = {
  code: DocumentCode;
  name: string;
  lineNumber: number;
  rawLine: string;
  fields: InspectorField[];
};

const documents: PacketDocument[] = [
  {
    code: "BL",
    name: "master-bill-of-lading.pdf",
    lineNumber: 18,
    rawLine: "GROSS WEIGHT: 18,450.00 KG  |  CONTAINER: MSKU9048215  |  FREIGHT: PREPAID",
    fields: [
      { label: "GROSS WEIGHT", value: "18,450.00 KG" },
      { label: "CONTAINER", value: "MSKU9048215 · INVALID CHECK DIGIT (expected 1)", tone: "warning" },
      { label: "FREIGHT", value: "PREPAID" }
    ]
  },
  {
    code: "CI",
    name: "commercial-invoice.pdf",
    lineNumber: 11,
    rawLine: "TOTAL DECLARED VALUE: USD 42,800.00  |  INCOTERMS 2020: CIF SINGAPORE  |  HS: 8542.31.00",
    fields: [
      { label: "DECLARED VALUE", value: "USD 42,800.00" },
      { label: "INCOTERM", value: "CIF SINGAPORE" },
      { label: "HS CODE", value: "8542.31.00" }
    ]
  },
  {
    code: "PL",
    name: "packing-list.pdf",
    lineNumber: 14,
    rawLine: "GROSS WEIGHT: 18,570.00 KG  |  NET WEIGHT: 17,900.00 KG  |  PACKAGES: 24 PLTS",
    fields: [
      { label: "GROSS WEIGHT", value: "18,570.00 KG", tone: "warning" },
      { label: "NET WEIGHT", value: "17,900.00 KG" },
      { label: "PACKAGES", value: "24 PLTS" }
    ]
  }
];

type SampleChoice = {
  id: ApprovalChoice;
  label: string;
  outcome: string;
};

type SampleScenario = {
  id: SampleScenarioId;
  label: string;
  title: string;
  reference: string;
  carrier: string;
  originCode: string;
  originName: string;
  destinationCode: string;
  destinationName: string;
  containerCount: string;
  declaredValue: string;
  documents: PacketDocument[];
  signalTitle: string;
  signalMetric: string | null;
  signalSummary: string;
  signalDetail: string;
  choices: SampleChoice[];
  clean: boolean;
};

const airDocuments: PacketDocument[] = [
  {
    code: "AWB",
    name: "air-waybill-demo-0082.pdf",
    lineNumber: 9,
    rawLine: "GROSS WEIGHT: 820.00 KG  |  PACKAGES: 12 CTNS  |  ROUTING: KUL / SIN",
    fields: [
      { label: "GROSS WEIGHT", value: "820.00 KG" },
      { label: "PACKAGES", value: "12 CTNS" },
      { label: "ROUTING", value: "KUL → SIN" }
    ]
  },
  {
    code: "CI",
    name: "commercial-invoice-demo-0082.pdf",
    lineNumber: 22,
    rawLine: "QTY: 240 PCS  |  UNIT PRICE: USD 71.67  |  INVOICE TOTAL: USD 17,200.00",
    fields: [
      { label: "QUANTITY", value: "240 PCS" },
      { label: "UNIT PRICE", value: "USD 71.67" },
      { label: "CALCULATED EXTENSION", value: "USD 17,200.80", tone: "warning" },
      { label: "PRINTED INVOICE TOTAL", value: "USD 17,200.00", tone: "warning" }
    ]
  },
  {
    code: "PL",
    name: "packing-list-demo-0082.pdf",
    lineNumber: 13,
    rawLine: "PACKAGES: 12 CTNS  |  GROSS WEIGHT: 820.00 KG  |  NET WEIGHT: 776.00 KG",
    fields: [
      { label: "PACKAGES", value: "12 CTNS" },
      { label: "GROSS WEIGHT", value: "820.00 KG" },
      { label: "NET WEIGHT", value: "776.00 KG" }
    ]
  }
];

const cleanDocuments: PacketDocument[] = [
  {
    code: "BL",
    name: "master-bill-of-lading-demo-0221.pdf",
    lineNumber: 18,
    rawLine: "CONTAINER: TGHU7598951  |  GROSS WEIGHT: 8,200 KG  |  PACKAGES: 120 CTNS",
    fields: [
      { label: "CONTAINER", value: "TGHU7598951 · VALID CHECK DIGIT", tone: "success" },
      { label: "GROSS WEIGHT", value: "8,200 KG" },
      { label: "PACKAGES", value: "120 CTNS" }
    ]
  },
  {
    code: "CI",
    name: "commercial-invoice-demo-0221.pdf",
    lineNumber: 16,
    rawLine: "TOTAL VALUE: USD 28,400.00  |  INCOTERM: FOB PORT KLANG  |  HS: 8504.40",
    fields: [
      { label: "DECLARED VALUE", value: "USD 28,400.00" },
      { label: "INCOTERM", value: "FOB PORT KLANG" },
      { label: "HS CODE", value: "8504.40" }
    ]
  },
  {
    code: "PL",
    name: "packing-list-demo-0221.pdf",
    lineNumber: 12,
    rawLine: "GROSS WEIGHT: 8,200 KG  |  NET WEIGHT: 7,600 KG  |  PACKAGES: 120 CTNS",
    fields: [
      { label: "GROSS WEIGHT", value: "8,200 KG" },
      { label: "NET WEIGHT", value: "7,600 KG" },
      { label: "PACKAGES", value: "120 CTNS" }
    ]
  }
];

const sampleScenarios: SampleScenario[] = [
  {
    id: "ocean",
    label: "Ocean FCL",
    title: "Ocean FCL container mismatch",
    reference: "DEMO-BL-2026-0148",
    carrier: "Example Ocean Line",
    originCode: "MYPKG",
    originName: "Port Klang, Malaysia",
    destinationCode: "SGSIN",
    destinationName: "Singapore",
    containerCount: "01 × 40' GP",
    declaredValue: "USD 42,800.00",
    documents,
    signalTitle: "Gross-weight difference",
    signalMetric: "+120 KG",
    signalSummary: "Bill of Lading: 18,450 KG · Packing List: 18,570 KG",
    signalDetail: "Separate equipment check: container MSKU9048215 has an invalid ISO 6346 check digit. The calculated digit is 1.",
    choices: [
      { id: "left", label: "Use BL · 18,450 KG", outcome: "Bill of Lading value selected for this simulation: 18,450 KG." },
      { id: "right", label: "Use PL · 18,570 KG", outcome: "Packing List value selected for this simulation: 18,570 KG." }
    ],
    clean: false
  },
  {
    id: "air",
    label: "Air invoice",
    title: "Air freight invoice arithmetic",
    reference: "DEMO-AWB-2026-0082",
    carrier: "Example Air Cargo",
    originCode: "KUL",
    originName: "Kuala Lumpur, Malaysia",
    destinationCode: "SIN",
    destinationName: "Singapore",
    containerCount: "Not applicable · Air cargo",
    declaredValue: "USD 17,200.00",
    documents: airDocuments,
    signalTitle: "Invoice extension does not match",
    signalMetric: "USD 0.80",
    signalSummary: "240 PCS × USD 71.67 = USD 17,200.80 · Printed total: USD 17,200.00",
    signalDetail: "The arithmetic difference is deterministic. The correct commercial amount still needs confirmation from the invoice issuer.",
    choices: [
      { id: "left", label: "Propose USD 17,200.80", outcome: "Calculated invoice extension selected as a correction proposal in this simulation." },
      { id: "right", label: "Hold for issuer confirmation", outcome: "Invoice held for issuer confirmation in this simulation." }
    ],
    clean: false
  },
  {
    id: "clean",
    label: "Clean packet",
    title: "Clean verified sample packet",
    reference: "DEMO-BL-2026-0221",
    carrier: "Example Ocean Line",
    originCode: "MYPKG",
    originName: "Port Klang, Malaysia",
    destinationCode: "USLAX",
    destinationName: "Los Angeles, United States",
    containerCount: "01 × 40' HC",
    declaredValue: "USD 28,400.00",
    documents: cleanDocuments,
    signalTitle: "No variance in represented fields",
    signalMetric: null,
    signalSummary: "The displayed sample values agree across the three documents.",
    signalDetail: "This is not a customs-clearance guarantee. Confirm source authenticity, legal requirements and any fields not shown before releasing a real shipment.",
    choices: [
      { id: "left", label: "Record clean sample review", outcome: "Clean sample review acknowledged. No real approval or release was created." }
    ],
    clean: true
  }
];

export function InteractiveDemoLink() {
  function focusDemo() {
    const preview = document.getElementById("interactive-demo");
    if (!preview) return;
    preview.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => preview.focus({ preventScroll: true }), 350);
  }

  return (
    <button
      className="button button-secondary button-large demo-jump-button"
      type="button"
      onClick={focusDemo}
      aria-controls="interactive-demo"
    >
      Explore interactive demo <span aria-hidden="true">↓</span>
    </button>
  );
}

export default function HeroPacketPreview() {
  const [activeScenarioId, setActiveScenarioId] = useState<SampleScenarioId>("ocean");
  const [activeDocument, setActiveDocument] = useState<DocumentCode>("BL");
  const [approvalChoice, setApprovalChoice] = useState<ApprovalChoice | null>(null);
  const [approvedPreview, setApprovedPreview] = useState(false);
  const [auditTimestamp, setAuditTimestamp] = useState<string | null>(null);
  const selectedScenario = sampleScenarios.find((scenario) => scenario.id === activeScenarioId) ?? sampleScenarios[0];
  const documents = selectedScenario.documents;
  const selected = documents.find((document) => document.code === activeDocument) ?? documents[0];
  const selectedChoice = selectedScenario.choices.find((choice) => choice.id === approvalChoice) ?? null;

  function chooseResolution(choice: ApprovalChoice) {
    setApprovalChoice(choice);
    setApprovedPreview(false);
    setAuditTimestamp(null);
  }

  function simulateApproval() {
    if (!approvalChoice) return;
    setAuditTimestamp(new Date().toLocaleString("en-GB", {
      timeZone: "Asia/Kuala_Lumpur",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short"
    }));
    setApprovedPreview(true);
  }

  function resetDemo() {
    setApprovalChoice(null);
    setApprovedPreview(false);
    setAuditTimestamp(null);
  }

  function chooseScenario(scenarioId: SampleScenarioId) {
    const next = sampleScenarios.find((scenario) => scenario.id === scenarioId);
    if (!next) return;
    setActiveScenarioId(scenarioId);
    setActiveDocument(next.documents[0].code);
    resetDemo();
  }

  return (
    <div
      className={"hero-visual interactive-hero-card" + (approvedPreview ? " is-approved" : "")}
      id="interactive-demo"
      tabIndex={-1}
      aria-label="Interactive fictional shipment packet review"
    >
      <div className="visual-topline">
        <span>KYRQEN / REVIEW WORKSPACE</span>
        <span className="visual-demo-label">INTERACTIVE DEMO · FICTIONAL DATA</span>
      </div>

      <div className="visual-sample-picker" aria-label="Choose a fictional sample shipment">
        <span>TRY A SAMPLE</span>
        {sampleScenarios.map((scenario) => (
          <button
            type="button"
            key={scenario.id}
            className={activeScenarioId === scenario.id ? "is-active" : ""}
            aria-pressed={activeScenarioId === scenario.id}
            onClick={() => chooseScenario(scenario.id)}
          >
            {scenario.label}
          </button>
        ))}
      </div>

      <div className="visual-heading">
        <div>
          <span className="muted-label font-mono tabular-nums">DRAFT 0148 / SOURCE REVIEW</span>
          <h2>{selectedScenario.title}</h2>
        </div>
        <span className={"visual-pill " + (approvedPreview ? "visual-pill-approved" : "visual-pill-draft")}>
          {approvedPreview ? "DECISION SIMULATED" : "SAMPLE DATA · UNVERIFIED"}
        </span>
      </div>

      <div className="route-card">
        <div className="route-point">
          <span className="route-kicker">PORT OF LOADING</span>
          <strong className="font-mono tabular-nums">{selectedScenario.originCode}</strong>
          <span>{selectedScenario.originName}</span>
        </div>
        <div className="route-track" aria-hidden="true"><span /><span /><span /><span /><span /></div>
        <div className="route-point route-point-right">
          <span className="route-kicker">PORT OF DISCHARGE</span>
          <strong className="font-mono tabular-nums">{selectedScenario.destinationCode}</strong>
          <span>{selectedScenario.destinationName}</span>
        </div>
      </div>

      <div className="visual-fields">
        <div><span>Bill of Lading</span><strong className="font-mono tabular-nums">{selectedScenario.reference}</strong></div>
        <div><span>Carrier</span><strong>{selectedScenario.carrier}</strong></div>
        <div><span>Container count</span><strong className="font-mono tabular-nums">{selectedScenario.containerCount}</strong></div>
        <div><span>Declared value</span><strong className="font-mono tabular-nums">{selectedScenario.declaredValue}</strong></div>
      </div>

      <section className="visual-documents interactive-document-section" aria-label="Fictional sample source documents">
        <div className="visual-documents-heading">
          <span>SOURCE PACKET</span>
          <span>SELECT A FILE TO INSPECT</span>
        </div>
        <div className="visual-document-list interactive-document-list" role="tablist" aria-label="Source document tabs">
          {documents.map((document) => (
            <button
              className={"visual-document interactive-document" + (activeDocument === document.code ? " is-active" : "")}
              key={document.code}
              type="button"
              role="tab"
              id={"demo-tab-" + document.code}
              aria-selected={activeDocument === document.code}
              aria-controls="demo-source-inspector"
              onClick={() => setActiveDocument(document.code)}
            >
              <span className="visual-document-code">{document.code}</span>
              <span className="visual-document-name">{document.name}</span>
              <span className="visual-document-status">{activeDocument === document.code ? "INSPECTING" : "SOURCE TEXT"}</span>
              <span className="demo-active-indicator" aria-hidden="true" />
            </button>
          ))}
        </div>

        <div
          className="demo-source-inspector"
          id="demo-source-inspector"
          role="tabpanel"
          aria-labelledby={"demo-tab-" + activeDocument}
        >
          <div className="demo-inspector-heading">
            <span>SOURCE FIELD INSPECTOR</span>
            <span className="font-mono tabular-nums">PAGE 1 · LINE {selected.lineNumber}</span>
          </div>
          <div className="demo-inspector-fields">
            {selected.fields.map((field) => (
              <div className="demo-inspector-field" key={field.label}>
                <span>{field.label}</span>
                <strong className={"font-mono tabular-nums" + (field.tone === "warning" ? " has-warning" : "")}>
                  {field.value}
                </strong>
              </div>
            ))}
          </div>
          <blockquote className="demo-raw-line">
            <span>RAW SOURCE LINE</span>
            <code>{selected.rawLine}</code>
          </blockquote>
          <div className="demo-source-citation">
            Source: <span className="font-mono">{selected.name}</span> · Page 1, Line {selected.lineNumber}
          </div>
        </div>
      </section>

      <div className={"visual-review-alert" + (selectedScenario.clean ? " is-clean" : "")}>
        <div className="visual-review-alert-heading">
          <span className={selectedScenario.clean ? "visual-success-dot" : "visual-warning-dot"} />
          {selectedScenario.clean ? "SAMPLE CHECK" : "REVIEW SIGNAL"}
        </div>
        <strong>
          {selectedScenario.signalTitle}
          {selectedScenario.signalMetric ? <> · <span className="font-mono tabular-nums">{selectedScenario.signalMetric}</span></> : null}
        </strong>
        <span>{selectedScenario.signalSummary}</span>
        <small>{selectedScenario.signalDetail}</small>
        <div className="demo-resolution-actions" aria-label="Choose a sample review outcome">
          {selectedScenario.choices.map((choice) => (
            <button
              type="button"
              key={choice.id}
              className={approvalChoice === choice.id ? "is-selected" : ""}
              aria-pressed={approvalChoice === choice.id}
              onClick={() => chooseResolution(choice.id)}
            >
              {choice.label}
            </button>
          ))}
        </div>
        <div className="demo-approval-actions">
          <button className="demo-approval-button" type="button" disabled={!approvalChoice} onClick={simulateApproval}>
            {approvedPreview ? "Review preview recorded" : "Simulate Operator Decision"}
          </button>
          {approvedPreview ? (
            <button className="demo-reset-button" type="button" onClick={resetDemo}>Reset demo</button>
          ) : null}
        </div>
        {approvedPreview && auditTimestamp ? (
          <div className="demo-audit-note" role="status">
            <strong>Demo decision recorded</strong>
            <span>{selectedChoice?.outcome ?? "No sample decision selected."} · {auditTimestamp}</span>
            <small>Simulation only. No real shipment, audit record or database change was created.</small>
          </div>
        ) : (
          <small className="demo-approval-hint">Choose a sample outcome to simulate an operator review. This does not approve a real shipment.</small>
        )}
      </div>

      <div className={"visual-bottom " + (approvedPreview ? "visual-bottom-approved" : "")}>
        <span className="visual-file-icon">{approvedPreview ? "OK" : "HOLD"}</span>
        <div>
          <strong>{approvedPreview ? "Sample decision preview" : "Human review required"}</strong>
          <br />
          <small>{approvedPreview
            ? "The demo state shows a committed shipment after an operator decision."
            : "No shipment record is created from this draft until an authorized operator approves it."}</small>
        </div>
        <span className="visual-arrow">{approvedPreview ? "✓" : "↗"}</span>
      </div>
      <div className="visual-caption">FICTIONAL SAMPLE PACKET · DEMO ACTIONS NEVER TOUCH A LIVE WORKSPACE</div>
    </div>
  );
}
