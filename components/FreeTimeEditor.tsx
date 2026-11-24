"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Props = {
  shipmentId: string;
  vesselEta: string | null;
  freeTimeDays: number;
  demurrageDeadline: string | null;
};

function toLocalDateTime(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function fromLocalDateTime(value: string): string | null {
  if (!value.trim()) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function FreeTimeEditor({
  shipmentId,
  vesselEta,
  freeTimeDays,
  demurrageDeadline
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [etaValue, setEtaValue] = useState(() => toLocalDateTime(vesselEta));
  const [freeDaysValue, setFreeDaysValue] = useState(String(freeTimeDays ?? 5));
  const [deadlineValue, setDeadlineValue] = useState(() => toLocalDateTime(demurrageDeadline));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setEtaValue(toLocalDateTime(vesselEta));
    setFreeDaysValue(String(freeTimeDays ?? 5));
    setDeadlineValue(toLocalDateTime(demurrageDeadline));
  }, [vesselEta, freeTimeDays, demurrageDeadline]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);

    const parsedDays = Number(freeDaysValue);
    if (!Number.isInteger(parsedDays) || parsedDays < 0 || parsedDays > 90) {
      setError("Free-time days must be a whole number from 0 to 90.");
      return;
    }
    if (etaValue && !fromLocalDateTime(etaValue)) {
      setError("Enter a valid vessel ETA.");
      return;
    }
    if (deadlineValue && !fromLocalDateTime(deadlineValue)) {
      setError("Enter a valid demurrage deadline.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/shipments/" + shipmentId + "/free-time", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-kyrqen-request": "1"
        },
        body: JSON.stringify({
          vesselEta: fromLocalDateTime(etaValue),
          freeTimeDays: parsedDays,
          demurrageDeadline: fromLocalDateTime(deadlineValue)
        })
      });
      const payload = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !payload.success) {
        throw new Error(payload.error ?? "Shipment free-time details could not be saved.");
      }
      setSaved(true);
      setOpen(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Shipment free-time details could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <details
      className="free-time-editor"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Set ETA / free time</summary>
      <form className="free-time-editor-form" onSubmit={save}>
        <label>
          Vessel ETA
          <input
            type="datetime-local"
            value={etaValue}
            onChange={(event) => setEtaValue(event.target.value)}
            disabled={saving}
          />
        </label>
        <label>
          Free time (days)
          <input
            type="number"
            min={0}
            max={90}
            step={1}
            value={freeDaysValue}
            onChange={(event) => setFreeDaysValue(event.target.value)}
            disabled={saving}
          />
        </label>
        <label>
          Confirmed demurrage deadline (optional)
          <input
            type="datetime-local"
            value={deadlineValue}
            onChange={(event) => setDeadlineValue(event.target.value)}
            disabled={saving}
          />
        </label>
        <p>Leave the deadline blank to show an estimate from ETA plus free-time days. Confirm the contractual free-time start with the terminal or carrier.</p>
        {error ? <span className="free-time-editor-error" role="alert">{error}</span> : null}
        {saved ? <span className="free-time-editor-success" role="status">Saved.</span> : null}
        <button className="button button-secondary" type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save dates"}
        </button>
      </form>
    </details>
  );
}
