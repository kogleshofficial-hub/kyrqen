"use client";

import { useEffect, useState } from "react";

const walkthrough = [
  {
    label: "Drop the packet",
    heading: "Start with the source files.",
    body: "Add a Bill of Lading, Commercial Invoice and Packing List. The public sample uses fictional documents so you can explore the review flow without creating an account."
  },
  {
    label: "Check the evidence",
    heading: "Open the exact source line.",
    body: "Review the extracted value beside its source reference. A check result is a signal to investigate, not a substitute for the original document."
  },
  {
    label: "Fix the mismatch",
    heading: "Ask for the authoritative value.",
    body: "Prepare a correction request that names the conflicting fields. Kyrqen does not silently rewrite a shipping document."
  },
  {
    label: "Approve with a person",
    heading: "Keep the commit with your operator.",
    body: "An authorized team member resolves the findings and approves the shipment. The public walkthrough never writes to a production database."
  }
];

export function DemoVideoModal({ videoUrl }: { videoUrl?: string }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button className="kr-button kr-button-secondary" type="button" onClick={() => { setStep(0); setOpen(true); }}>
        Watch 60-second demo <span aria-hidden="true">↗</span>
      </button>
      {open ? (
        <div className="kr-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
          <section className="kr-demo-modal" role="dialog" aria-modal="true" aria-labelledby="kr-demo-title">
            <div className="kr-modal-top">
              <div><span className="kr-label">KYRQEN / PRODUCT WALKTHROUGH</span><h2 id="kr-demo-title">See the review path.</h2></div>
              <button className="kr-modal-close" type="button" onClick={() => setOpen(false)} aria-label="Close demo">×</button>
            </div>
            {videoUrl ? (
              <div className="kr-video-frame">
                <iframe
                  src={videoUrl}
                  title="Kyrqen 60-second product demo"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            ) : (
              <div className="kr-walkthrough">
                <div className="kr-walkthrough-steps" role="tablist" aria-label="Demo steps">
                  {walkthrough.map((item, index) => (
                    <button className={step === index ? "is-active" : ""} key={item.label} type="button" role="tab" aria-selected={step === index} onClick={() => setStep(index)}>
                      <span>0{index + 1}</span>{item.label}
                    </button>
                  ))}
                </div>
                <div className="kr-walkthrough-card">
                  <span className="kr-label">STEP 0{step + 1} / 04</span>
                  <h3>{walkthrough[step].heading}</h3>
                  <p>{walkthrough[step].body}</p>
                  <div className="kr-walkthrough-actions">
                    <button type="button" className="kr-button kr-button-secondary" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>Previous</button>
                    <button type="button" className="kr-button kr-button-primary" onClick={() => step === walkthrough.length - 1 ? setOpen(false) : setStep(step + 1)}>{step === walkthrough.length - 1 ? "Close walkthrough" : "Next step"}</button>
                  </div>
                </div>
              </div>
            )}
            <p className="kr-modal-disclaimer">Public demo · Fictional shipment data · No source file changes or production writes.</p>
          </section>
        </div>
      ) : null}
    </>
  );
}
