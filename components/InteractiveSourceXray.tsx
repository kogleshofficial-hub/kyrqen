"use client";

import { useEffect, useRef, useState } from "react";
import { getISO6346CheckDigitBreakdown, validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";

export type InteractiveSourceField = {
  label: string;
  value: string;
  tone?: "warning" | "success";
};

export type InteractiveSourceDocument = {
  code: string;
  name: string;
  lineNumber: number;
  rawLine: string;
  fields: InteractiveSourceField[];
};

type Props = {
  selected: InteractiveSourceDocument;
  scanSequence: number;
};

type TetherGeometry = { path: string; width: number; height: number };

export default function InteractiveSourceXray({ selected, scanSequence }: Props) {
  const [activeFieldLabel, setActiveFieldLabel] = useState(selected.fields[0]?.label ?? "");
  const [mathOpen, setMathOpen] = useState(false);
  const [tether, setTether] = useState<TetherGeometry | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const sourceValueRef = useRef<HTMLSpanElement>(null);
  const fieldRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const activeField = selected.fields.find((field) => field.label === activeFieldLabel) ?? selected.fields[0];
  const matchedSourceValue = activeField && selected.rawLine.includes(activeField.value)
    ? activeField.value
    : selected.rawLine;
  const matchStart = matchedSourceValue === selected.rawLine
    ? -1
    : selected.rawLine.indexOf(matchedSourceValue);
  const containerField = selected.fields.find((field) => field.label === "CONTAINER");
  const containerValidation = containerField
    ? validateISO6346ContainerNumber(containerField.value.trim())
    : null;
  const calculation = containerValidation?.formatValid
    ? getISO6346CheckDigitBreakdown(containerValidation.normalized.slice(0, 10))
    : null;
  const showMath = mathOpen && activeField?.label === "CONTAINER" && containerValidation?.formatValid;

  useEffect(() => {
    const root = contentRef.current;
    const field = fieldRefs.current[activeFieldLabel];
    const source = sourceValueRef.current;

    if (!root || !field || !source) return;

    let animationFrame = 0;
    const updateTether = () => {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = window.requestAnimationFrame(() => {
        const rootBounds = root.getBoundingClientRect();
        const fieldBounds = field.getBoundingClientRect();
        const sourceBounds = source.getBoundingClientRect();
        const x1 = fieldBounds.left - rootBounds.left + fieldBounds.width / 2;
        const y1 = fieldBounds.top - rootBounds.top + fieldBounds.height / 2;
        const x2 = sourceBounds.left - rootBounds.left + sourceBounds.width / 2;
        const y2 = sourceBounds.top - rootBounds.top + sourceBounds.height / 2;
        const bendY = y1 + (y2 - y1) * 0.48;

        setTether({
          width: Math.max(rootBounds.width, 1),
          height: Math.max(rootBounds.height, 1),
          path: `M ${x1} ${y1} C ${x1} ${bendY}, ${x2} ${bendY}, ${x2} ${y2}`
        });
      });
    };

    updateTether();
    window.addEventListener("resize", updateTether, { passive: true });
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateTether) : null;
    resizeObserver?.observe(root);
    resizeObserver?.observe(field);
    resizeObserver?.observe(source);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("resize", updateTether);
      resizeObserver?.disconnect();
    };
  }, [activeFieldLabel, matchedSourceValue, selected.rawLine, scanSequence]);

  function selectField(label: string) {
    setActiveFieldLabel(label);
    if (label !== "CONTAINER") setMathOpen(false);
  }

  return (
    <section
      className={"source-inspector scan-phase-" + (scanSequence % 2)}
      id="demo-source-inspector"
      role="tabpanel"
      aria-label={selected.name + " source evidence"}
    >
      <div className="workbench-column-heading">
        <span>02 / SOURCE FIELD INSPECTOR</span>
        <small className="telemetry">PAGE 1 · LINE {selected.lineNumber}</small>
      </div>

      <div className="inspector-content" ref={contentRef} key={scanSequence}>
        {tether ? (
          <svg className="packet-tether-overlay" viewBox={`0 0 ${tether.width} ${tether.height}`} preserveAspectRatio="none" aria-hidden="true">
            <path d={tether.path} />
          </svg>
        ) : null}

        <div className="source-line-label">
          <span>SIMULATED DOCUMENT X-RAY</span>
          <span className="telemetry">LINE {selected.lineNumber}</span>
        </div>
        <div className="source-line-preview">
          <span className="source-line-marker telemetry">{String(selected.lineNumber).padStart(2, "0")}</span>
          <code className="telemetry">
            {matchStart >= 0 ? (
              <>
                {selected.rawLine.slice(0, matchStart)}
                <span ref={sourceValueRef} className="source-line-highlight">{matchedSourceValue}</span>
                {selected.rawLine.slice(matchStart + matchedSourceValue.length)}
              </>
            ) : (
              <span ref={sourceValueRef} className="source-line-highlight">{selected.rawLine}</span>
            )}
          </code>
        </div>

        <div className="inspector-field-grid">
          {selected.fields.map((field) => {
            const active = activeFieldLabel === field.label;
            const isContainer = field.label === "CONTAINER";
            return (
              <button
                key={field.label}
                ref={(node) => { fieldRefs.current[field.label] = node; }}
                type="button"
                className={
                  "inspector-field" +
                  (field.tone === "warning" ? " is-warning" : field.tone === "success" ? " is-clean" : "") +
                  (active ? " is-linked" : "")
                }
                onMouseEnter={() => selectField(field.label)}
                onFocus={() => selectField(field.label)}
                onClick={() => {
                  selectField(field.label);
                  if (isContainer) setMathOpen((open) => !open);
                }}
                aria-expanded={isContainer ? showMath : undefined}
                aria-controls={isContainer ? "iso-math-inspector" : undefined}
                title={isContainer ? "Open ISO 6346 calculation breakdown" : "Highlight this field in the source line"}
              >
                <span>{field.label}{isContainer ? " · INSPECT" : ""}</span>
                <strong className="telemetry">{field.value}</strong>
              </button>
            );
          })}
        </div>

        {showMath && containerValidation ? (
          <div className="iso-math-inspector" id="iso-math-inspector" role="region" aria-label="ISO 6346 calculation breakdown">
            <div className="iso-math-heading">
              <span>ISO 6346 / DETERMINISTIC MATH</span>
              <span className="telemetry">PREFIX × WEIGHT</span>
            </div>
            <div className="iso-math-facts">
              <div><small>OWNER CODE</small><strong className="telemetry">{containerValidation.normalized.slice(0, 3)}</strong></div>
              <div><small>EQUIPMENT CATEGORY</small><strong className="telemetry">{containerValidation.normalized.slice(3, 4)}</strong></div>
              <div><small>SERIAL</small><strong className="telemetry">{containerValidation.normalized.slice(4, 10)}</strong></div>
              <div><small>PROVIDED CHECK DIGIT</small><strong className="telemetry is-invalid">{containerValidation.suppliedCheckDigit} · INVALID</strong></div>
              <div><small>CALCULATED CHECK DIGIT</small><strong className="telemetry is-valid">{containerValidation.calculatedCheckDigit} · EXPECTED</strong></div>
            </div>
            {calculation ? (
              <>
                <div className="iso-math-terms" aria-label="Weighted character values">
                  {calculation.terms.map((term) => (
                    <span key={term.position} className="telemetry">
                      {term.character} × {term.weight} = {term.product}
                    </span>
                  ))}
                </div>
                <div className="iso-math-result telemetry">
                  SUM {calculation.weightedSum} → MOD 11 = {calculation.remainder} → CHECK DIGIT {calculation.calculatedCheckDigit}
                </div>
              </>
            ) : null}
            <p>
              Letter values skip multiples of 11. The first ten characters are multiplied by successive
              powers of 2, summed, then reduced modulo 11 (a remainder of 10 maps to 0).
              A matching digit does not verify the physical equipment identity.
            </p>
          </div>
        ) : null}

        <div className="source-citation">
          <span className="telemetry">SOURCE REFERENCE</span>
          <strong className="telemetry">{selected.name} · PAGE 1 · LINE {selected.lineNumber}</strong>
        </div>
      </div>
      <small className="inspector-disclaimer">Sample text only — not a rendered source PDF or a live customer document.</small>
    </section>
  );
}
