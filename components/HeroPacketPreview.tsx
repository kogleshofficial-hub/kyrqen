"use client";

import { useEffect, useRef, useState } from "react";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";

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
  originCode: string;
  destinationCode: string;
  routeMode: "sea" | "air";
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
    originCode: "MYPKG",
    destinationCode: "SGSIN",
    routeMode: "sea",
    findingTitle: "Two source checks need operator review",
    findingDetail: "The Bill of Lading lists container MSKU9048215, whose supplied check digit does not match the ISO 6346 calculation. The B/L gross weight is 18,450 KG while the Packing List records 18,570 KG. Confirm the authoritative source before amendment.",
    correctionNotice: "Subject: Source correction required | DEMO-OCEAN-0148\n\nPlease verify the container identifier and gross weight against the original shipping records before the applicable carrier cutoff.\n\nBill of Lading container: MSKU9048215. The ISO 6346 calculation returns check digit 1. Do not amend the source identifier without checking the equipment plate.\nBill of Lading gross weight: 18,450 KG. Packing List gross weight: 18,570 KG. Confirm the correct value and issue revised source documents where required.\n\nThis is a sample message using fictional shipment data.",
    documents: [
      {
        code: "BL", name: "master-bill-of-lading.pdf", lineNumber: 18,
        rawLine: "GROSS WEIGHT: 18,450.00 KG | CONTAINER: MSKU9048215 | FREIGHT: PREPAID",
        fields: [
          { label: "GROSS WEIGHT", value: "18,450.00 KG", tone: "warning" },
          { label: "CONTAINER", value: "MSKU9048215", tone: "warning" },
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
    originCode: "KUL",
    destinationCode: "FRA",
    routeMode: "air",
    findingTitle: "Invoice total does not match its line arithmetic",
    findingDetail: "The invoice line is 240 units × USD 178.00 = USD 42,720.00, but the stated invoice total is USD 42,800.00. The invoice records CPT Frankfurt while the Air Waybill records FCA Kuala Lumpur. Check the contract and named place before amendment.",
    correctionNotice: "Subject: Invoice and trade-term clarification | DEMO-AIR-0216\n\nPlease verify the Commercial Invoice and Air Waybill for this sample shipment.\n\nInvoice line calculation: 240 units x USD 178.00 = USD 42,720.00. Stated invoice total: USD 42,800.00. Please confirm the correct line values, charges and invoice total.\nCommercial Invoice Incoterm: CPT Frankfurt. Air Waybill reference term: FCA Kuala Lumpur. Confirm the contractual Incoterm, edition and named place, then issue corrected source documents if required.\n\nThis is a sample message using fictional shipment data.",
    documents: [
      {
        code: "AWB", name: "air-waybill.pdf", lineNumber: 9,
        rawLine: "MAWB: 123-45678901 | ORIGIN: KUL | DESTINATION: FRA | TERMS: FCA KUALA LUMPUR",
        fields: [
          { label: "MASTER AWB", value: "123-45678901" },
          { label: "ROUTE", value: "KUL → FRA" },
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
    originCode: "MYPKG",
    destinationCode: "NLRTM",
    routeMode: "sea",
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

function documentStatus(document: SampleDocument, scenarioKey: ScenarioKey, active: boolean) {
  if (active) return "INSPECTING";
  if (scenarioKey === "clean") return "VERIFIED SAMPLE";
  if (scenarioKey === "ocean" && (document.code === "BL" || document.code === "PL")) return "VARIANCE DETECTED";
  if (scenarioKey === "air" && (document.code === "AWB" || document.code === "CI")) return "REVIEW REQUIRED";
  return "SOURCE FILE";
}

export function InteractiveDemoLink() {
  function focusDemo() {
    const preview = document.getElementById("interactive-demo");
    if (!preview) return;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    preview.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "center" });
    window.setTimeout(() => preview.focus({ preventScroll: true }), prefersReducedMotion ? 0 : 350);
  }

  return (
    <button className="button button-secondary button-large demo-jump-button" type="button" onClick={focusDemo} aria-controls="interactive-demo">
      Inspect live packet <span aria-hidden="true">↓</span>
    </button>
  );
}

export default function HeroPacketPreview() {
  const [scenarioKey, setScenarioKey] = useState<ScenarioKey>("ocean");
  const [activeDocumentCode, setActiveDocumentCode] = useState("BL");
  const [copyState, setCopyState] = useState("");
  const [copySucceeded, setCopySucceeded] = useState(false);
  const [scanSequence, setScanSequence] = useState(0);
  const copyTimerRef = useRef<number | null>(null);
  const scenario = scenarios[scenarioKey];
  const selected = scenario.documents.find((document) => document.code === activeDocumentCode) ?? scenario.documents[0];
  const containerField = selected.fields.find((field) => field.label === "CONTAINER");
  const containerNumber = containerField?.value.split("|")[0].trim() ?? "";
  const containerValidation = containerNumber ? validateISO6346ContainerNumber(containerNumber) : null;
  const isClean = scenarioKey === "clean";

  useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
  }, []);

  function clearCopyFeedback() {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = null;
    setCopyState("");
    setCopySucceeded(false);
  }

  function chooseScenario(key: ScenarioKey) {
    setScenarioKey(key);
    setActiveDocumentCode(scenarios[key].documents[0].code);
    clearCopyFeedback();
    setScanSequence((sequence) => sequence + 1);
  }

  function chooseDocument(code: string) {
    setActiveDocumentCode(code);
    clearCopyFeedback();
    setScanSequence((sequence) => sequence + 1);
  }

  async function copyCorrectionNotice() {
    if (!scenario.correctionNotice) return;
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);

    try {
      await navigator.clipboard.writeText(scenario.correctionNotice);
      setCopySucceeded(true);
      setCopyState("✓ Correction notice copied");
      copyTimerRef.current = window.setTimeout(() => {
        setCopyState("");
        setCopySucceeded(false);
        copyTimerRef.current = null;
      }, 2500);
    } catch {
      setCopySucceeded(false);
      setCopyState("Clipboard access is unavailable in this browser. Select and copy the sample notice manually.");
      copyTimerRef.current = null;
    }
  }

  return (
    <section className="hero-visual interactive-hero-card" id="interactive-demo" tabIndex={-1} aria-label="Interactive fictional freight packet sandbox">
      <div className="packet-header">
        <div className="packet-identity">
          <span className="packet-overline">LIVE PACKET INSPECTOR</span>
          <strong className="packet-reference telemetry">{scenario.reference} <span>/ SOURCE REVIEW</span></strong>
          <small>FICTIONAL SAMPLE · NO PRODUCTION WRITES</small>
        </div>
        <span className={"packet-status" + (isClean ? " is-clean" : " is-review")}>
          <i aria-hidden="true" />
          {isClean ? "VERIFIED CLEAN · SAMPLE" : "REVIEW REQUIRED"}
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

      <div className={"route-telemetry" + (scenario.routeMode === "air" ? " is-air" : "")}>
        <div className="route-port">
          <span>{scenario.routeMode === "sea" ? "PORT OF LOADING · UN/LOCODE" : "AIRPORT OF DEPARTURE · IATA"}</span>
          <strong className="telemetry">{scenario.originCode}</strong>
          <small>{scenario.origin}</small>
        </div>
        <div className="route-transit" aria-hidden="true">
          <span className="route-transit-line" />
          <span className="route-transit-pulse" />
          <span className="route-transit-label">{scenario.routeMode === "sea" ? "MARITIME TRANSIT" : "AIR TRANSIT"}</span>
        </div>
        <div className="route-port is-destination">
          <span>{scenario.routeMode === "sea" ? "PORT OF DISCHARGE · UN/LOCODE" : "AIRPORT OF ARRIVAL · IATA"}</span>
          <strong className="telemetry">{scenario.destinationCode}</strong>
          <small>{scenario.destination}</small>
        </div>
      </div>

      <div className="packet-workbench">
        <aside className="packet-files" aria-label="Source packet files">
          <div className="workbench-column-heading">
            <span>01 / SOURCE PACKET</span>
            <small>{scenario.documents.length} FILES</small>
          </div>
          <div className="packet-file-list" role="tablist" aria-label="Source document tabs">
            {scenario.documents.map((document) => {
              const active = selected.code === document.code;
              const status = documentStatus(document, scenarioKey, active);
              return (
                <button
                  className={"packet-file" + (active ? " is-active" : "")}
                  key={document.code}
                  type="button"
                  role="tab"
                  id={"demo-tab-" + scenarioKey + "-" + document.code}
                  aria-selected={active}
                  aria-controls="demo-source-inspector"
                  onClick={() => chooseDocument(document.code)}
                >
                  <span className="packet-file-code telemetry">{document.code}</span>
                  <span className="packet-file-copy">
                    <strong>{document.name}</strong>
                    <small className={status === "VARIANCE DETECTED" || status === "REVIEW REQUIRED" ? "is-warning" : status === "VERIFIED SAMPLE" ? "is-clean" : ""}>
                      <i aria-hidden="true" />
                      {status}
                    </small>
                  </span>
                  <span className="packet-file-chevron" aria-hidden="true">›</span>
                </button>
              );
            })}
          </div>
          <div className="packet-source-note">
            <span className="telemetry">SHA-256 / SOURCE</span>
            <small>Fictional demo files. No PDF is uploaded or stored by this page.</small>
          </div>
        </aside>

        <section className={"source-inspector scan-phase-" + (scanSequence % 2)} id="demo-source-inspector" role="tabpanel" aria-labelledby={"demo-tab-" + scenarioKey + "-" + selected.code}>
          <div className="workbench-column-heading">
            <span>02 / SOURCE FIELD INSPECTOR</span>
            <small className="telemetry">PAGE 1 · LINE {selected.lineNumber}</small>
          </div>
          <div className="inspector-content" key={scanSequence}>
            <div className="source-line-label">
              <span>SIMULATED DOCUMENT X-RAY</span>
              <span className="telemetry">LINE {selected.lineNumber}</span>
            </div>
            <div className="source-line-preview">
              <span className="source-line-marker telemetry">{String(selected.lineNumber).padStart(2, "0")}</span>
              <code className="telemetry">{selected.rawLine}</code>
            </div>
            <div className="inspector-field-grid">
              {selected.fields.map((field) => (
                <div className={"inspector-field" + (field.tone === "warning" ? " is-warning" : field.tone === "success" ? " is-clean" : "")} key={field.label}>
                  <span>{field.label}</span>
                  <strong className="telemetry">{field.value}</strong>
                </div>
              ))}
            </div>
            {containerValidation ? (
              <div className={"iso-breakdown" + (containerValidation.valid ? " is-clean" : " is-warning")}>
                <span className="iso-breakdown-label">ISO 6346 / CHECK-DIGIT VALIDATION</span>
                <strong className="telemetry">
                  SUPPLIED {containerValidation.suppliedCheckDigit ?? "—"}
                  <span aria-hidden="true"> / </span>
                  CALCULATED {containerValidation.calculatedCheckDigit ?? "—"}
                </strong>
                <small>{containerValidation.valid ? "Check digit matches. Equipment identity is not independently verified." : "Check digit mismatch. Verify the equipment plate and original source before amendment."}</small>
              </div>
            ) : null}
            <div className="source-citation">
              <span className="telemetry">SOURCE REFERENCE</span>
              <strong className="telemetry">{selected.name} · PAGE 1 · LINE {selected.lineNumber}</strong>
            </div>
          </div>
          <small className="inspector-disclaimer">Sample text only — not a rendered source PDF or a live customer document.</small>
        </section>

        <aside className="review-signal-panel" aria-label="Review signal and human approval gate">
          <div className="workbench-column-heading">
            <span>03 / REVIEW SIGNAL</span>
            <small className={"telemetry" + (isClean ? " is-clean" : " is-warning")}>{isClean ? "PASS · SAMPLE" : "ACTION REQUIRED"}</small>
          </div>
          <div className={"review-signal-card" + (isClean ? " is-clean" : " is-warning")}>
            <div className="review-signal-title">
              <span className="signal-indicator" aria-hidden="true" />
              <strong>{scenario.findingTitle}</strong>
            </div>
            <p>{scenario.findingDetail}</p>
            {scenarioKey === "ocean" ? (
              <div className="ocean-variance-grid">
                <div>
                  <span>B/L GROSS WEIGHT</span>
                  <strong className="telemetry">18,450.00 KG</strong>
                </div>
                <div>
                  <span>PACKING LIST</span>
                  <strong className="telemetry">18,570.00 KG</strong>
                </div>
                <div className="variance-total">
                  <span>DIFFERENCE / VARIANCE</span>
                  <strong className="telemetry">+120 KG · 0.65%</strong>
                </div>
                <div className="variance-total">
                  <span>ISO 6346 CHECK DIGIT</span>
                  <strong className="telemetry">SUPPLIED 5 · EXPECTED 1</strong>
                </div>
              </div>
            ) : null}
            {scenario.correctionNotice ? (
              <button
                type="button"
                className={"copy-correction-button" + (copySucceeded ? " is-copied" : "")}
                onClick={() => void copyCorrectionNotice()}
                aria-live="polite"
              >
                {copySucceeded ? "✓ Correction Notice Copied" : "Copy correction notice"}
                <span aria-hidden="true">{copySucceeded ? "✓" : "↗"}</span>
              </button>
            ) : (
              <div className="clean-sample-note">No correction notice is needed for the displayed sample fields.</div>
            )}
            {copyState && !copySucceeded ? <small className="copy-feedback" role="status">{copyState}</small> : null}
          </div>

          <div className={"human-gate" + (isClean ? " is-clean" : "")}>
            <div className="human-gate-topline">
              <span className="telemetry">COMMIT AUTHORITY</span>
              <span className="human-gate-state telemetry">LOCKED</span>
            </div>
            <strong>{isClean ? "HOLD — Operator sign-off required" : "HOLD — Operator review required"}</strong>
            <p>Shipment creation remains locked until an authorized operator verifies the source records and approves the shipment.</p>
          </div>
        </aside>
      </div>

      <div className="packet-disclaimer">
        <span className="telemetry">DEMO / NON-PRODUCTION</span>
        <span>Fictional sample data. Demo actions never touch a live workspace or create a shipment.</span>
      </div>
    </section>
  );
}
