"use client";

import { useState } from "react";

type DocumentCode = "BL" | "CI" | "PL";
type ApprovalChoice = "bl" | "pl";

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
  const [activeDocument, setActiveDocument] = useState<DocumentCode>("BL");
  const [approvalChoice, setApprovalChoice] = useState<ApprovalChoice | null>(null);
  const [approvedPreview, setApprovedPreview] = useState(false);
  const [auditTimestamp, setAuditTimestamp] = useState<string | null>(null);
  const selected = documents.find((document) => document.code === activeDocument) ?? documents[0];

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

      <div className="visual-heading">
        <div>
          <span className="muted-label font-mono tabular-nums">DRAFT 0148 / SOURCE REVIEW</span>
          <h2>Shipment packet review</h2>
        </div>
        <span className={"visual-pill " + (approvedPreview ? "visual-pill-approved" : "visual-pill-draft")}>
          {approvedPreview ? "APPROVED SHIPMENT · COMMITTED" : "AI DRAFT · UNVERIFIED"}
        </span>
      </div>

      <div className="route-card">
        <div className="route-point">
          <span className="route-kicker">PORT OF LOADING</span>
          <strong className="font-mono tabular-nums">MYPKG</strong>
          <span>Port Klang, Malaysia</span>
        </div>
        <div className="route-track" aria-hidden="true"><span /><span /><span /><span /><span /></div>
        <div className="route-point route-point-right">
          <span className="route-kicker">PORT OF DISCHARGE</span>
          <strong className="font-mono tabular-nums">SGSIN</strong>
          <span>Singapore</span>
        </div>
      </div>

      <div className="visual-fields">
        <div><span>Bill of Lading</span><strong className="font-mono tabular-nums">DEMO-BL-2026-0148</strong></div>
        <div><span>Carrier</span><strong>Example Ocean Line</strong></div>
        <div><span>Container count</span><strong className="font-mono tabular-nums">01 × 40&apos; GP</strong></div>
        <div><span>Declared value</span><strong className="font-mono tabular-nums">USD 42,800.00</strong></div>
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

      <div className="visual-review-alert">
        <div className="visual-review-alert-heading"><span className="visual-warning-dot" /> REVIEW SIGNAL</div>
        <strong>Gross-weight difference · <span className="font-mono tabular-nums">+120 KG</span></strong>
        <span>Bill of Lading: <span className="font-mono tabular-nums">18,450 KG</span> · Packing List: <span className="font-mono tabular-nums">18,570 KG</span></span>
        <small>Illustrative discrepancy only. Confirm both original documents before deciding.</small>
        <div className="demo-resolution-actions" aria-label="Acknowledge the sample discrepancy">
          <button
            type="button"
            className={approvalChoice === "bl" ? "is-selected" : ""}
            aria-pressed={approvalChoice === "bl"}
            onClick={() => chooseResolution("bl")}
          >
            Accept BL <span className="font-mono">18,450 KG</span>
          </button>
          <button
            type="button"
            className={approvalChoice === "pl" ? "is-selected" : ""}
            aria-pressed={approvalChoice === "pl"}
            onClick={() => chooseResolution("pl")}
          >
            Accept PL <span className="font-mono">18,570 KG</span>
          </button>
        </div>
        <div className="demo-approval-actions">
          <button className="demo-approval-button" type="button" disabled={!approvalChoice} onClick={simulateApproval}>
            {approvedPreview ? "Approval preview recorded" : "Simulate Operator Approval"}
          </button>
          {approvedPreview ? (
            <button className="demo-reset-button" type="button" onClick={resetDemo}>Reset demo</button>
          ) : null}
        </div>
        {approvedPreview && auditTimestamp ? (
          <div className="demo-audit-note" role="status">
            <strong>Demo decision recorded</strong>
            <span>Accepted {approvalChoice === "bl" ? "Bill of Lading value: 18,450 KG" : "Packing List value: 18,570 KG"} · {auditTimestamp}</span>
            <small>Simulation only. No real shipment, audit record or database change was created.</small>
          </div>
        ) : (
          <small className="demo-approval-hint">Choose which source value to accept before simulating an operator approval.</small>
        )}
      </div>

      <div className={"visual-bottom " + (approvedPreview ? "visual-bottom-approved" : "")}>
        <span className="visual-file-icon">{approvedPreview ? "OK" : "HOLD"}</span>
        <div>
          <strong>{approvedPreview ? "Approved shipment preview" : "Human approval required"}</strong>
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
