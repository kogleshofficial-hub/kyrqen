"use client";

import { useState } from "react";

type ScenarioKey = "ocean" | "air" | "clean";
type SampleDocument = {
  code: string;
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
  documents: SampleDocument[];
};

const scenarios: Record<ScenarioKey, Scenario> = {
  ocean: {
    label: "Ocean FCL",
    title: "Container check-digit and weight variance",
    reference: "DEMO-OCEAN-0148",
    origin: "Port Klang, Malaysia",
    destination: "Singapore",
    findingTitle: "Two source checks need operator review",
    findingDetail: "The B/L container number MSKU9048215 has a check-digit mismatch. The calculated digit is 1. The B/L gross weight is 18,450 KG while the Packing List records 18,570 KG, a 0.65% variance.",
    correctionNotice: "Subject: Source correction required | DEMO-OCEAN-0148\n\nPlease verify the container identifier and gross weight against the original shipping records before the applicable carrier cutoff.\n\nBill of Lading container: MSKU9048215. The ISO 6346 calculation returns check digit 1. Do not amend the source identifier without checking the equipment plate.\nBill of Lading gross weight: 18,450 KG. Packing List gross weight: 18,570 KG. Confirm the correct value and issue revised documents where required.\n\nThis is a sample message using fictional shipment data.",
    documents: [
      {
        code: "BL", name: "master-bill-of-lading.pdf", lineNumber: 18,
        rawLine: "GROSS WEIGHT: 18,450.00 KG | CONTAINER: MSKU9048215 | FREIGHT: PREPAID",
        fields: [
          { label: "GROSS WEIGHT", value: "18,450.00 KG", tone: "warning" },
          { label: "CONTAINER", value: "MSKU9048215 | expected check digit 1", tone: "warning" },
          { label: "FREIGHT", value: "PREPAID" }
        ]
      },
      {
        code: "CI", name: "commercial-invoice.pdf", lineNumber: 11,
        rawLine: "TOTAL DECLARED VALUE: USD 42,800.00 | INCOTERMS 2020: CIF SINGAPORE",
        fields: [
          { label: "DECLARED VALUE", value: "USD 42,800.00" },
          { label: "INCOTERM", value: "CIF SINGAPORE" }
        ]
      },
      {
        code: "PL", name: "packing-list.pdf", lineNumber: 14,
        rawLine: "GROSS WEIGHT: 18,570.00 KG | NET WEIGHT: 17,900.00 KG | PACKAGES: 24 PLTS",
        fields: [
          { label: "GROSS WEIGHT", value: "18,570.00 KG", tone: "warning" },
          { label: "NET WEIGHT", value: "17,900.00 KG" },
          { label: "PACKAGES", value: "24 PLTS" }
        ]
      }
    ]
  },
  air: {
    label: "Air Freight",
    title: "Invoice arithmetic and Incoterm conflict",
    reference: "DEMO-AIR-0216",
    origin: "Kuala Lumpur, Malaysia",
    destination: "Frankfurt, Germany",
    findingTitle: "Invoice total does not match its line arithmetic",
    findingDetail: "The invoice line is 240 units × USD 178.00 = USD 42,720.00, but the stated invoice total is USD 42,800.00. The invoice records CPT Frankfurt while the Air Waybill records FCA Kuala Lumpur. Check the contract and named place before amendment.",
    correctionNotice: "Subject: Invoice and trade-term clarification | DEMO-AIR-0216\n\nPlease verify the Commercial Invoice and Air Waybill for this sample shipment.\n\nInvoice line calculation: 240 units x USD 178.00 = USD 42,720.00. Stated invoice total: USD 42,800.00. Please confirm the correct line values, charges and invoice total.\nCommercial Invoice Incoterm: CPT Frankfurt. Air Waybill reference term: FCA Kuala Lumpur. Confirm the contractual Incoterm, edition and named place, then issue corrected source documents if required.\n\nThis is a sample message using fictional shipment data.",
    documents: [
      {
        code: "AWB", name: "air-waybill.pdf", lineNumber: 9,
        rawLine: "MAWB: 123-45678901 | ORIGIN: KUL | DESTINATION: FRA | TERMS: FCA KUALA LUMPUR",
        fields: [
          { label: "MASTER AWB", value: "123-45678901" },
          { label: "ROUTE", value: "KUL to FRA" },
          { label: "TRADE TERM", value: "FCA KUALA LUMPUR", tone: "warning" }
        ]
      },
      {
        code: "CI", name: "commercial-invoice.pdf", lineNumber: 16,
        rawLine: "240 PCS x USD 178.00 = USD 42,720.00 | INVOICE TOTAL: USD 42,800.00 | CPT FRANKFURT",
        fields: [
          { label: "LINE EXTENSION", value: "USD 42,720.00", tone: "warning" },
          { label: "INVOICE TOTAL", value: "USD 42,800.00", tone: "warning" },
          { label: "INCOTERM", value: "CPT FRANKFURT", tone: "warning" }
        ]
      },
      {
        code: "PL", name: "packing-list.pdf", lineNumber: 12,
        rawLine: "PACKAGES: 12 CARTONS | GROSS WEIGHT: 840 KG | NET WEIGHT: 790 KG",
        fields: [
          { label: "PACKAGES", value: "12 CARTONS" },
          { label: "GROSS WEIGHT", value: "840 KG" },
          { label: "NET WEIGHT", value: "790 KG" }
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
    documents: [
      {
        code: "BL", name: "clean-bill-of-lading.pdf", lineNumber: 18,
        rawLine: "CONTAINER: CSQU3054383 | GROSS WEIGHT: 1,200 KG | FOB PORT KLANG",
        fields: [
          { label: "CONTAINER", value: "CSQU3054383", tone: "success" },
          { label: "GROSS WEIGHT", value: "1,200 KG", tone: "success" },
          { label: "INCOTERM", value: "FOB PORT KLANG", tone: "success" }
        ]
      },
      {
        code: "CI", name: "clean-commercial-invoice.pdf", lineNumber: 12,
        rawLine: "250 PCS x USD 50.00 = USD 12,500.00 | TOTAL: USD 12,500.00 | FOB PORT KLANG",
        fields: [
          { label: "LINE EXTENSION", value: "USD 12,500.00", tone: "success" },
          { label: "INVOICE TOTAL", value: "USD 12,500.00", tone: "success" },
          { label: "INCOTERM", value: "FOB PORT KLANG", tone: "success" }
        ]
      },
      {
        code: "PL", name: "clean-packing-list.pdf", lineNumber: 14,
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
  const [scenarioKey, setScenarioKey] = useState<ScenarioKey>("ocean");
  const [activeDocumentCode, setActiveDocumentCode] = useState("BL");
  const [copyState, setCopyState] = useState("");
  const scenario = scenarios[scenarioKey];
  const selected = scenario.documents.find((document) => document.code === activeDocumentCode) ?? scenario.documents[0];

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
