"use client";

import { useEffect, useMemo, useState } from "react";

export type ActiveShipment = {
  id: string;
  organization_id: string;
  reference: string | null;
  tracking_number: string | null;
  destination_port: string | null;
  status: string;
  vessel_eta: string | null;
  demurrage_deadline: string | null;
  free_time_days: number;
};

type Props = { shipments: ActiveShipment[] };

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return [
    date.getFullYear(), "-", pad(date.getMonth() + 1), "-", pad(date.getDate()),
    "T", pad(date.getHours()), ":", pad(date.getMinutes())
  ].join("");
}

function countdown(deadline: string | null, now: number) {
  if (!deadline) return { label: "ETA not set", state: "unknown" };
  const delta = new Date(deadline).getTime() - now;
  if (!Number.isFinite(delta)) return { label: "Deadline unavailable", state: "unknown" };
  if (delta <= 0) {
    const elapsed = Math.abs(delta);
    const days = Math.floor(elapsed / 86_400_000);
    const hours = Math.floor((elapsed % 86_400_000) / 3_600_000);
    return { label: "Past deadline by " + days + "d " + hours + "h", state: "overdue" };
  }
  const days = Math.floor(delta / 86_400_000);
  const hours = Math.floor((delta % 86_400_000) / 3_600_000);
  const minutes = Math.floor((delta % 3_600_000) / 60_000);
  return {
    label: days + "d " + hours + "h " + minutes + "m remaining",
    state: days <= 1 ? "urgent" : days <= 3 ? "soon" : "safe"
  };
}

export function ActiveShipmentsBoard({ shipments }: Props) {
  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState<string | null>(null);
  const [eta, setEta] = useState("");
  const [freeDays, setFreeDays] = useState("5");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const ordered = useMemo(() => shipments
    .filter((shipment) => shipment.status !== "delivered")
    .map((shipment) => ({
      shipment,
      risk: countdown(shipment.demurrage_deadline, now)
    }))
    .sort((a, b) => {
      const deadlineA = a.shipment.demurrage_deadline ? new Date(a.shipment.demurrage_deadline).getTime() : Number.POSITIVE_INFINITY;
      const deadlineB = b.shipment.demurrage_deadline ? new Date(b.shipment.demurrage_deadline).getTime() : Number.POSITIVE_INFINITY;
      return deadlineA - deadlineB;
    }), [shipments, now]);

  function beginEdit(shipment: ActiveShipment) {
    setEditing(shipment.id);
    setEta(localDateTime(shipment.vessel_eta));
    setFreeDays(String(shipment.free_time_days ?? 5));
    setError(null);
    setSuccess(null);
  }

  async function save(shipment: ActiveShipment) {
    setError(null);
    setSuccess(null);
    const days = Number(freeDays);
    if (!Number.isInteger(days) || days < 0 || days > 60) {
      setError("Free-time days must be a whole number from 0 to 60.");
      return;
    }
    const etaIso = eta ? new Date(eta).toISOString() : null;
    setBusy(true);
    try {
      const response = await fetch("/api/shipments/free-time", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-kyrqen-request": "1" },
        body: JSON.stringify({
          organization_id: shipment.organization_id,
          shipment_id: shipment.id,
          vessel_eta: etaIso,
          free_time_days: days
        })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not update the shipment free-time settings.");
      setSuccess("Free-time settings saved. The deadline has been recalculated.");
      setEditing(null);
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save free-time settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel risk-board">
      <div className="panel-header">
        <h2>Free-time and demurrage watch</h2>
        <span>{ordered.length} ACTIVE SHIPMENTS</span>
      </div>
      {ordered.length === 0 ? (
        <p className="risk-board-empty">No active shipments are available for deadline tracking.</p>
      ) : (
        <div className="risk-board-list">
          {ordered.map(({ shipment, risk }) => (
            <article className="risk-shipment" key={shipment.id}>
              <div className="risk-shipment-main">
                <div className="risk-shipment-reference">
                  <strong>{shipment.reference ?? shipment.tracking_number ?? "Shipment needs a reference"}</strong>
                  <span>{shipment.destination_port ?? "Destination not set"} · {shipment.status.replaceAll("_", " ")}</span>
                </div>
                <div className={"risk-countdown risk-" + risk.state}>
                  <strong>{risk.label}</strong>
                  <small>{shipment.demurrage_deadline
                    ? "Estimated free-time deadline " + new Date(shipment.demurrage_deadline).toLocaleString()
                    : "Add an ETA and agreed free-time period to start tracking"}</small>
                </div>
                <button className="button button-secondary risk-edit-button" type="button" onClick={() => beginEdit(shipment)}>
                  Set free time
                </button>
              </div>
              {editing === shipment.id ? (
                <div className="risk-edit-form">
                  <label>
                    <span>Vessel ETA / arrival time</span>
                    <input type="datetime-local" value={eta} onChange={(event) => setEta(event.target.value)} />
                  </label>
                  <label>
                    <span>Agreed free-time days</span>
                    <input type="number" min="0" max="60" step="1" value={freeDays} onChange={(event) => setFreeDays(event.target.value)} />
                  </label>
                  <div>
                    <button className="button button-primary" type="button" disabled={busy} onClick={() => save(shipment)}>
                      {busy ? "Saving..." : "Save deadline"}
                    </button>
                    <button className="button button-secondary" type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
      {error ? <p className="dashboard-error" role="alert">{error}</p> : null}
      {success ? <p className="risk-board-success" role="status">{success}</p> : null}
      <p className="document-register-footnote">This is an operational estimate based on the ETA and free-time duration entered by your team. Confirm terminal terms and local calendars before relying on the deadline.</p>
    </section>
  );
}
