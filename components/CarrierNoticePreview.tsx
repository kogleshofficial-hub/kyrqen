"use client";

import { useEffect, useRef, useState } from "react";

export type CarrierNoticeScenario = {
  reference: string;
  origin: string;
  destination: string;
  originCode: string;
  destinationCode: string;
  routeMode: "sea" | "air";
  findingTitle: string;
  findingDetail: string;
  correctionNotice: string | null;
};

function buildFormattedNotice(scenario: CarrierNoticeScenario): string {
  if (scenario.reference === "DEMO-OCEAN-0148") {
    return [
      "KYRQEN DETERMINISTIC DISCREPANCY NOTICE • REF: DEMO-OCEAN-0148",
      "",
      "POL: MYPKG (Port Klang) → POD: SGSIN (Singapore)",
      "",
      "FINDING 01 · ISO-6346 MISMATCH",
      "Container MSKU9048215 on master-bill-of-lading.pdf (Page 1, Line 18) fails check-digit validation.",
      "Provided check digit: 5 | Calculated check digit: 1.",
      "",
      "FINDING 02 · GROSS-WEIGHT VARIANCE 0.65%",
      "Gross-weight discrepancy: 120.00 KG.",
      "master-bill-of-lading.pdf (Page 1, Line 18): 18,450.00 KG.",
      "packing-list.pdf (Page 1, Line 14): 18,570.00 KG.",
      "",
      "ACTION REQUIRED",
      "Shipment commit held pending amended B/L or Packing List confirmation.",
      "",
      "DEMO NOTICE · Fictional sample values. Verify all findings against original records before sending."
    ].join("\n");
  }

  return [
    "KYRQEN DETERMINISTIC DISCREPANCY NOTICE • REF: " + scenario.reference,
    "",
    (scenario.routeMode === "sea" ? "POL" : "ORIGIN") + ": " + scenario.originCode + " (" + scenario.origin + ") → " +
      (scenario.routeMode === "sea" ? "POD" : "DESTINATION") + ": " + scenario.destinationCode + " (" + scenario.destination + ")",
    "",
    "FINDING",
    scenario.findingTitle,
    scenario.findingDetail,
    "",
    "ACTION REQUIRED",
    "Please verify the source records and confirm the correct values before any amendment or shipment commit.",
    "",
    "DEMO NOTICE · Fictional sample values. Verify all findings against original records before sending."
  ].join("\n");
}

export default function CarrierNoticePreview({ scenario }: { scenario: CarrierNoticeScenario }) {
  const [isOpen, setIsOpen] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const noticeText = buildFormattedNotice(scenario);

  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

    const frame = window.requestAnimationFrame(() => closeRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
        return;
      }

      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.offsetParent !== null);

      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown);
      window.requestAnimationFrame(() => previouslyFocused?.focus({ preventScroll: true }));
    };
  }, [isOpen]);

  async function copyFormattedNotice() {
    try {
      await navigator.clipboard.writeText(noticeText);
      setCopyFeedback("Formatted sample notice copied.");
    } catch {
      setCopyFeedback("Clipboard access is unavailable. Select the notice text and copy it manually.");
    }
  }

  return (
    <>
      <button
        className="button button-secondary preview-carrier-notice-trigger"
        type="button"
        onClick={() => {
          setCopyFeedback("");
          setIsOpen(true);
        }}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        Preview Carrier Notice <span aria-hidden="true">↗</span>
      </button>

      {isOpen ? (
        <div
          className="carrier-notice-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsOpen(false);
          }}
        >
          <div
            ref={dialogRef}
            className="carrier-notice-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="carrier-notice-title"
            aria-describedby="carrier-notice-route"
          >
            <div className="carrier-notice-header">
              <div>
                <span className="telemetry">KYRQEN / OUTBOUND DRAFT</span>
                <h2 id="carrier-notice-title">Carrier discrepancy notice</h2>
                <strong className="telemetry">REF: {scenario.reference}</strong>
              </div>
              <button ref={closeRef} type="button" onClick={() => setIsOpen(false)} aria-label="Close carrier notice preview">ESC</button>
            </div>

            <div className="carrier-notice-route telemetry" id="carrier-notice-route">
              {scenario.routeMode === "sea" ? "POL" : "ORIGIN"}: {scenario.originCode} ({scenario.origin}) →
              {" "}{scenario.routeMode === "sea" ? "POD" : "DESTINATION"}: {scenario.destinationCode} ({scenario.destination})
            </div>

            {scenario.reference === "DEMO-OCEAN-0148" ? (
              <div className="carrier-notice-findings">
                <article className="carrier-notice-finding is-blocked">
                  <span className="telemetry">01 / ISO-6346 MISMATCH</span>
                  <strong>Container MSKU9048215</strong>
                  <p>master-bill-of-lading.pdf · Page 1 · Line 18</p>
                  <p>Provided check digit: <b className="telemetry">5</b> · Calculated: <b className="telemetry">1</b></p>
                </article>
                <article className="carrier-notice-finding is-warning">
                  <span className="telemetry">02 / GROSS-WEIGHT VARIANCE · 0.65%</span>
                  <strong>120.00 KG difference</strong>
                  <p>master-bill-of-lading.pdf · Page 1 · Line 18 · <b className="telemetry">18,450.00 KG</b></p>
                  <p>packing-list.pdf · Page 1 · Line 14 · <b className="telemetry">18,570.00 KG</b></p>
                </article>
              </div>
            ) : (
              <div className="carrier-notice-generic-finding">
                <span className="telemetry">REVIEW FINDING</span>
                <strong>{scenario.findingTitle}</strong>
                <p>{scenario.findingDetail}</p>
              </div>
            )}

            <div className="carrier-notice-action-required">
              <span className="telemetry">ACTION REQUIRED</span>
              <strong>
                {scenario.reference === "DEMO-OCEAN-0148"
                  ? "Shipment commit held pending amended B/L or Packing List confirmation."
                  : "Verify the source records and confirm the authoritative values before amendment or shipment commit."}
              </strong>
            </div>

            <pre className="carrier-notice-text">{noticeText}</pre>

            <div className="carrier-notice-footer">
              <span>Fictional demo notice · Review source documents before sending.</span>
              <button className="button button-primary" type="button" onClick={() => void copyFormattedNotice()}>
                Copy Formatted Notice <span aria-hidden="true">↗</span>
              </button>
            </div>
            {copyFeedback ? <p className="carrier-notice-copy-feedback" role="status" aria-live="polite">{copyFeedback}</p> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
