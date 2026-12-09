"use client";

import { useState } from "react";
import { findMissingExpectedDocuments } from "@/lib/compliance/discrepancyEngine";

type ScenarioKey = "container" | "weight" | "clean";
type SampleDocument = {
  code: string;
  documentType: string;
  name: string;
  lineNumber: number;
  rawLine: string;
  fields: Array<{ label: string; value: string; tone?: "warning" | "success" }>;
};
type Scenario = {
  label: string;
  title: string;
  reference: string;
  origin: string;
  destination: string;
  findingTitle: string;
  findingDetail: string;
  correctionNotice: string | null;
  expectedDocumentTypes: string[];
  documents: SampleDocument[];
};

const scenarios: Record<ScenarioKey, Scenario> = {
  container: {
    label: "Container check digit",
    title: "Container check-digit mismatch",
    reference: "DEMO-OCEAN-0148",
    origin: "Port Klang, Malaysia",
    destination: "Singapore",
    findingTitle: "Container identifier requires operator review",
    findingDetail: "The Bill of Lading lists container MSKU9048215. Its supplied check digit is 5, while the ISO 6346 calculation expects 1. The displayed Bill of Lading and Packing List both record 18,570 KG gross weight. Verify the equipment marking before changing the source identifier.",
    correctionNotice: "Subject: Container identifier verification | DEMO-OCEAN-0148\n\nPlease verify the container identifier against the physical equipment marking and original shipping records.\n\nBill of Lading container: MSKU9048215. The ISO 6346 calculation expects check digit 1, while the supplied identifier ends in 5. Do not amend the identifier until the original equipment marking has been checked.\n\nThe displayed Bill of Lading and Packing List both show 18,570 KG gross weight.\n\nThis is a sample message using fictional shipment data.",
    expectedDocumentTypes: ["bill_of_lading", "commercial_invoice", "packing_list"],
    documents: [
      {
        code: "BL", documentType: "bill_of_lading", name: "master-bill-of-lading.pdf", lineNumber: 18,
        rawLine: "GROSS WEIGHT: 18,570.00 KG | CONTAINER: MSKU9048215 | FREIGHT: PREPAID",
        fields: [
          { label: "GROSS WEIGHT", value: "18,570.00 KG" },
          { label: "CONTAINER", value: "MSKU9048215 | expected check digit 1", tone: "warning" },
          { label: "FREIGHT", value: "PREPAID" }
        ]
      },
      {
        code: "CI", documentType: "commercial_invoice", name: "commercial-invoice.pdf", lineNumber: 11,
        rawLine: "TOTAL DECLARED VALUE: USD 42,800.00 | INCOTERMS 2020: CIF SINGAPORE",
        fields: [
          { label: "DECLARED VALUE", value: "USD 42,800.00" },
          { label: "INCOTERM", value: "CIF SINGAPORE" }
        ]
      },
      {
        code: "PL", documentType: "packing_list", name: "packing-list.pdf", lineNumber: 14,
        rawLine: "GROSS WEIGHT: 18,570.00 KG | NET WEIGHT: 17,900.00 KG | PACKAGES: 24 PLTS",
        fields: [
          { label: "GROSS WEIGHT", value: "18,570.00 KG" },
          { label: "NET WEIGHT", value: "17,900.00 KG" },
          { label: "PACKAGES", value: "24 PLTS" }
        ]
      }
    ]
  },
  weight: {
    label: "Weight + missing invoice",
    title: "Weight variance and missing invoice",
    reference: "DEMO-WEIGHT-0216",
    origin: "Port Klang, Malaysia",
    destination: "Rotterdam, Netherlands",
    findingTitle: "Gross-weight variance and a missing invoice",
    findingDetail: "The Bill of Lading records 18,450 KG gross weight while the Packing List records 18,570 KG, a 0.65% difference. The sample workspace checklist also expects a Commercial Invoice, but no invoice is present in this packet. Confirm the source weights and request the missing file. The checklist is scenario-defined, not a universal customs requirement.",
    correctionNotice: "Subject: Weight clarification and missing document | DEMO-WEIGHT-0216\n\nPlease review this fictional packet before the operator approval decision.\n\nThe Bill of Lading records 18,450 KG gross weight. The Packing List records 18,570 KG. Please confirm the correct figure against the source records and issue corrected documents where appropriate.\n\nThe sample packet checklist expects a Commercial Invoice, but one was not included in the packet. Please provide the invoice or confirm why it is not part of this shipment's agreed document set.\n\nThis is a sample message using fictional shipment data.",
    expectedDocumentTypes: ["bill_of_lading", "commercial_invoice", "packing_list"],
    documents: [
      {
        code: "BL", documentType: "bill_of_lading", name: "weight-review-bill-of-lading.pdf", lineNumber: 18,
        rawLine: "GROSS WEIGHT: 18,450.00 KG | CONTAINER: CSQU3054383 | FREIGHT: PREPAID",
        fields: [
          { label: "GROSS WEIGHT", value: "18,450.00 KG", tone: "warning" },
          { label: "CONTAINER", value: "CSQU3054383", tone: "success" },
          { label: "FREIGHT", value: "PREPAID" }
        ]
      },
      {
        code: "PL", documentType: "packing_list", name: "weight-review-packing-list.pdf", lineNumber: 14,
        rawLine: "GROSS WEIGHT: 18,570.00 KG | NET WEIGHT: 17,900.00 KG | PACKAGES: 24 PLTS",
        fields: [
          { label: "GROSS WEIGHT", value: "18,570.00 KG", tone: "warning" },
          { label: "NET WEIGHT", value: "17,900.00 KG" },
          { label: "PACKAGES", value: "24 PLTS" }
        ]
      }
    ]
  },
  clean: {
    label: "Verified clean sample",
    title: "No differences in the displayed sample fields",
    reference: "DEMO-CLEAN-0304",
    origin: "Port Klang, Malaysia",
    destination: "Rotterdam, Netherlands",
    findingTitle: "Displayed deterministic checks passed",
    findingDetail: "The sample container check digit is valid. Gross and net weights are ordered correctly. The invoice line extension equals the stated total. The Incoterm shown is consistent in the displayed source lines. Operator sign-off is still required. This is not customs clearance.",
    correctionNotice: null,
    expectedDocumentTypes: ["bill_of_lading", "commercial_invoice", "packing_list"],
    documents: [
      {
        code: "BL", documentType: "bill_of_lading", name: "clean-bill-of-lading.pdf", lineNumber: 18,
        rawLine: "CONTAINER: CSQU3054383 | GROSS WEIGHT: 1,200 KG | FOB PORT KLANG",
        fields: [
          { label: "CONTAINER", value: "CSQU3054383", tone: "success" },
          { label: "GROSS WEIGHT", value: "1,200 KG", tone: "success" },
          { label: "INCOTERM", value: "FOB PORT KLANG", tone: "success" }
        ]
      },
      {
        code: "CI", documentType: "commercial_invoice", name: "clean-commercial-invoice.pdf", lineNumber: 12,
        rawLine: "250 PCS x USD 50.00 = USD 12,500.00 | TOTAL: USD 12,500.00 | FOB PORT KLANG",
        fields: [
          { label: "LINE EXTENSION", value: "USD 12,500.00", tone: "success" },
          { label: "INVOICE TOTAL", value: "USD 12,500.00", tone: "success" },
          { label: "INCOTERM", value: "FOB PORT KLANG", tone: "success" }
        ]
      },
      {
        code: "PL", documentType: "packing_list", name: "clean-packing-list.pdf", lineNumber: 14,
        rawLine: "GROSS WEIGHT: 1,200 KG | NET WEIGHT: 1,080 KG | PACKAGES: 10 PALLETS",
        fields: [
          { label: "GROSS WEIGHT", value: "1,200 KG", tone: "success" },
          { label: "NET WEIGHT", value: "1,080 KG", tone: "success" },
          { label: "PACKAGES", value: "10 PALLETS" }
        ]
      }
    ]
  }
};

export function InteractiveDemoLink() {
  function focusDemo() {
    const preview = document.getElementById("interactive-demo");
    if (!preview) return;
    preview.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => preview.focus({ preventScroll: true }), 350);
  }

  return (
    <button className="button button-secondary button-large demo-jump-button" type="button" onClick={focusDemo} aria-controls="interactive-demo">
      Try sample freight packet <span aria-hidden="true">↓</span>
    </button>
  );
}

export default function HeroPacketPreview() {
  const [scenarioKey, setScenarioKey] = useState<ScenarioKey>("container");
  const [activeDocumentCode, setActiveDocumentCode] = useState("BL");
  const [copyState, setCopyState] = useState("");
  const scenario = scenarios[scenarioKey];
  const selected = scenario.documents.find((document) => document.code === activeDocumentCode) ?? scenario.documents[0];
  const missingExpectedDocuments = findMissingExpectedDocuments(
    scenario.expectedDocumentTypes,
    scenario.documents.map((document) => ({ document_type: document.documentType }))
  );
  const documentTypeLabels: Record<string, string> = {
    bill_of_lading: "Bill of Lading",
    commercial_invoice: "Commercial Invoice",
    packing_list: "Packing List"
  };

  function chooseScenario(key: ScenarioKey) {
    setScenarioKey(key);
    setActiveDocumentCode(scenarios[key].documents[0].code);
    setCopyState("");
  }

  async function copyCorrectionNotice() {
    if (!scenario.correctionNotice) return;
    try {
      await navigator.clipboard.writeText(scenario.correctionNotice);
      setCopyState("Sample correction notice copied. Review and edit it before use.");
    } catch {
      setCopyState("Clipboard access is unavailable in this browser. Select and copy the sample notice manually.");
    }
  }

  return (
    <div className="hero-visual interactive-hero-card" id="interactive-demo" tabIndex={-1} aria-label="Interactive fictional freight packet sandbox">
      <div className="visual-topline">
        <span>KYRQEN / PACKET SANDBOX</span>
        <span className="visual-demo-label">DEMO ONLY | FICTIONAL DATA</span>
      </div>

      <div className="visual-heading">
        <div>
          <span className="muted-label font-mono tabular-nums">{scenario.reference} / SOURCE REVIEW</span>
          <h2>{scenario.title}</h2>
        </div>
        <span className={"visual-pill " + (scenarioKey === "clean" ? "visual-pill-approved" : "visual-pill-draft")}>
          {scenarioKey === "clean" ? "CHECKS PASS | SIGN-OFF REQUIRED" : "REVIEW REQUIRED"}
        </span>
      </div>

      <div className="demo-scenario-tabs" role="tablist" aria-label="Sample shipment scenarios">
        {(Object.keys(scenarios) as ScenarioKey[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={scenarioKey === key}
            className={scenarioKey === key ? "is-active" : ""}
            onClick={() => chooseScenario(key)}
          >
            <span>{scenarios[key].label}</span>
          </button>
        ))}
      </div>

      <div className="route-card">
        <div className="route-point">
          <span className="route-kicker">PORT OF LOADING / ORIGIN</span>
          <strong>{scenario.origin.includes("Port Klang") ? "MYPKG" : "WMKK"}</strong>
          <span>{scenario.origin}</span>
        </div>
        <div className="route-track" aria-hidden="true"><span /><span /><span /><span /><span /></div>
        <div className="route-point route-point-right">
          <span className="route-kicker">PORT OF DISCHARGE / DESTINATION</span>
          <strong>{scenario.destination.includes("Singapore") ? "SGSIN" : scenario.destination.includes("Frankfurt") ? "EDDF" : "NLRTM"}</strong>
          <span>{scenario.destination}</span>
        </div>
      </div>

      <section className="visual-documents interactive-document-section" aria-label="Fictional sample source documents">
        <div className="visual-documents-heading">
          <span>SOURCE PACKET</span>
          <span>SELECT A FILE TO INSPECT</span>
        </div>
        <div className="demo-source-citation" role="status">
          Sample checklist: {scenario.expectedDocumentTypes.map((type) => documentTypeLabels[type] ?? type).join(" · ")}.{" "}
          {missingExpectedDocuments.length > 0
            ? "Missing from this sample packet: " + missingExpectedDocuments.map((type) => documentTypeLabels[type] ?? type).join(", ") + ". This is the scenario's configured checklist, not a universal customs requirement."
            : "All expected sample documents are present."}
        </div>
        <div className="visual-document-list interactive-document-list" role="tablist" aria-label="Source document tabs">
          {scenario.documents.map((document) => (
            <button
              className={"visual-document interactive-document" + (selected.code === document.code ? " is-active" : "")}
              key={document.code}
              type="button"
              role="tab"
              id={"demo-tab-" + scenarioKey + "-" + document.code}
              aria-selected={selected.code === document.code}
              aria-controls="demo-source-inspector"
              onClick={() => { setActiveDocumentCode(document.code); setCopyState(""); }}
            >
              <span className="visual-document-code">{document.code}</span>
              <span className="visual-document-name">{document.name}</span>
              <span className="visual-document-status">{selected.code === document.code ? "INSPECTING" : "SOURCE FILE"}</span>
              <span className="demo-active-indicator" aria-hidden="true" />
            </button>
          ))}
        </div>

        <div className="demo-source-inspector" id="demo-source-inspector" role="tabpanel" aria-labelledby={"demo-tab-" + scenarioKey + "-" + selected.code}>
          <div className="demo-inspector-heading">
            <span>SOURCE FIELD INSPECTOR</span>
            <span className="font-mono tabular-nums">PAGE 1 | LINE {selected.lineNumber}</span>
          </div>
          <div className="demo-inspector-fields">
            {selected.fields.map((field) => (
              <div className="demo-inspector-field" key={field.label}>
                <span>{field.label}</span>
                <strong className={"font-mono tabular-nums" + (field.tone === "warning" ? " has-warning" : field.tone === "success" ? " has-success" : "")}>
                  {field.value}
                </strong>
              </div>
            ))}
          </div>
          <blockquote className="demo-raw-line">
            <span>RAW SOURCE LINE</span>
            <code>{selected.rawLine}</code>
          </blockquote>
          <div className="demo-source-citation">Source: <span className="font-mono">{selected.name}</span> | Page 1, Line {selected.lineNumber}</div>
        </div>
      </section>

      <div className={"visual-review-alert" + (scenarioKey === "clean" ? " demo-clean-state" : "")}>
        <div className="visual-review-alert-heading">
          <span className={scenarioKey === "clean" ? "visual-warning-dot demo-success-dot" : "visual-warning-dot"} />
          {scenarioKey === "clean" ? "DETERMINISTIC CHECK SUMMARY" : "REVIEW SIGNAL"}
        </div>
        <strong>{scenario.findingTitle}</strong>
        <span>{scenario.findingDetail}</span>
        {scenario.correctionNotice ? (
          <div className="demo-approval-actions">
            <button type="button" className="demo-approval-button" onClick={() => void copyCorrectionNotice()}>Copy correction notice</button>
          </div>
        ) : (
          <div className="demo-clean-note">No correction notice is required for the displayed fields. Human sign-off is still required.</div>
        )}
        {copyState ? <small role="status" className="demo-copy-status">{copyState}</small> : null}
        <small>Simulation only. No real shipment, source file, audit event or database record is created.</small>
      </div>

      <div className="visual-bottom">
        <span className="visual-file-icon">{scenarioKey === "clean" ? "PASS" : "HOLD"}</span>
        <div>
          <strong>{scenarioKey === "clean" ? "Ready for operator sign-off" : "Operator review required"}</strong>
          <small>{scenarioKey === "clean"
            ? "Displayed checks pass. This is not a customs decision or a committed shipment."
            : "Confirm source documents, resolve the differences and obtain authorized sign-off."}</small>
        </div>
        <span className="visual-arrow">{scenarioKey === "clean" ? "✓" : "↗"}</span>
      </div>
      <div className="visual-caption">FICTIONAL SAMPLE PACKETS | DEMO ACTIONS NEVER TOUCH A LIVE WORKSPACE</div>
    </div>
  );
}
