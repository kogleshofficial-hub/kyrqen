"use client";

import { useEffect, useState } from "react";

type LocalProgress = {
  checksRun: number;
  noFlagRuns: number;
  currentStreak: number;
  lastCheckDate: string | null;
};

const STORAGE_KEY = "kyrqen:local-check-progress:v1";
const PROGRESS_EVENT = "kyrqen:local-check-completed";
const EMPTY_PROGRESS: LocalProgress = {
  checksRun: 0,
  noFlagRuns: 0,
  currentStreak: 0,
  lastCheckDate: null
};

function readProgress(): LocalProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<LocalProgress>;
    return {
      checksRun: Number.isFinite(parsed.checksRun) ? Math.max(0, Number(parsed.checksRun)) : 0,
      noFlagRuns: Number.isFinite(parsed.noFlagRuns) ? Math.max(0, Number(parsed.noFlagRuns)) : 0,
      currentStreak: Number.isFinite(parsed.currentStreak) ? Math.max(0, Number(parsed.currentStreak)) : 0,
      lastCheckDate: typeof parsed.lastCheckDate === "string" ? parsed.lastCheckDate : null
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function WorkspaceReadiness({ approvedDocumentsCount }: { approvedDocumentsCount: number | null }) {
  const [localProgress, setLocalProgress] = useState<LocalProgress>(EMPTY_PROGRESS);

  useEffect(() => {
    const initialSync = window.setTimeout(() => setLocalProgress(readProgress()), 0);
    function onLocalCheck(event: Event) {
      const detail = (event as CustomEvent<LocalProgress>).detail;
      if (detail && typeof detail.checksRun === "number") setLocalProgress(detail);
      else setLocalProgress(readProgress());
    }
    window.addEventListener(PROGRESS_EVENT, onLocalCheck);
    window.addEventListener("storage", onLocalCheck);
    return () => {
      window.clearTimeout(initialSync);
      window.removeEventListener(PROGRESS_EVENT, onLocalCheck);
      window.removeEventListener("storage", onLocalCheck);
    };
  }, []);

  const steps = [
    {
      title: "Workspace access",
      detail: "You're signed in. Your organization data remains behind workspace access controls.",
      complete: true
    },
    {
      title: "Run your first packet check",
      detail: localProgress.checksRun > 0
        ? "A local packet check has been run in this browser."
        : "Start with a PDF or one of the sample packet presets below.",
      complete: localProgress.checksRun > 0
    },
    {
      title: "Approve your first document",
      detail: approvedDocumentsCount === null
        ? "Approval history is temporarily unavailable."
        : approvedDocumentsCount > 0
          ? approvedDocumentsCount.toLocaleString("en-US") + " approved document" + (approvedDocumentsCount === 1 ? "" : "s") + " recorded in this workspace."
          : "Review a document and record an approval when its source evidence is ready.",
      complete: approvedDocumentsCount !== null && approvedDocumentsCount > 0
    }
  ];
  const completedSteps = steps.filter((step) => step.complete).length;
  const progressPercent = Math.round((completedSteps / steps.length) * 100);

  return (
    <section className="kr-readiness-card" aria-labelledby="kr-readiness-title">
      <div className="kr-readiness-heading">
        <div>
          <span className="kr-readiness-kicker">WORKSPACE MOMENTUM</span>
          <h2 id="kr-readiness-title">Packet readiness progress</h2>
          <p>Three practical steps from first check to an operator-approved record.</p>
        </div>
        <strong className="kr-readiness-percent">{progressPercent}%</strong>
      </div>
      <div className="kr-readiness-track" role="progressbar" aria-label="Packet readiness progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent}>
        <span style={{ width: progressPercent + "%" }} />
      </div>
      <ol className="kr-readiness-steps">
        {steps.map((step, index) => (
          <li key={step.title} className={step.complete ? "is-complete" : index === completedSteps ? "is-current" : ""}>
            <span className="kr-readiness-step-marker" aria-hidden="true">{step.complete ? "✓" : index + 1}</span>
            <div><strong>{step.title}</strong><small>{step.detail}</small></div>
          </li>
        ))}
      </ol>
      <div className="kr-readiness-stats">
        <div><strong>{localProgress.checksRun.toLocaleString("en-US")}</strong><span>Local checks run</span></div>
        <div><strong>{localProgress.noFlagRuns.toLocaleString("en-US")}</strong><span>Checks with no configured flags</span></div>
        <div><strong>{localProgress.currentStreak.toLocaleString("en-US")} days</strong><span>Current browser activity streak</span></div>
      </div>
      <p className="kr-readiness-note">Local activity totals are stored on this device only and are not an audit record. A check with no configured flags is not customs clearance or shipment approval.</p>
    </section>
  );
}
