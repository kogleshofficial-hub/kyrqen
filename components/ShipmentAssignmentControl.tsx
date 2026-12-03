"use client";

import { useEffect, useState, type FormEvent } from "react";

type Member = {
  user_id: string;
  role: string;
  email: string | null;
  display_name: string | null;
};

type Props = { shipmentId: string };

export default function ShipmentAssignmentControl({ shipmentId }: Props) {
  const [members, setMembers] = useState<Member[]>([]);
  const [assignedUserId, setAssignedUserId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/workspace/shipments/" + shipmentId + "/assignment", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error ?? "Shipment assignment could not be loaded.");
        return payload;
      })
      .then((payload) => {
        if (cancelled) return;
        setMembers(Array.isArray(payload.members) ? payload.members as Member[] : []);
        setAssignedUserId(String(payload.assignment?.assigned_user_id ?? ""));
      })
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Shipment assignment could not be loaded.");
      });
    return () => { cancelled = true; };
  }, [shipmentId]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/workspace/shipments/" + shipmentId + "/assignment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignedUserId: assignedUserId || null })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? "The shipment assignment could not be saved.");
      setMessage(assignedUserId ? "Shipment assigned. New matched inbound packets will alert this operator." : "Shipment assignment cleared. Future unmatched or unassigned alerts will remain workspace-wide.");
      const refreshResponse = await fetch("/api/workspace/shipments/" + shipmentId + "/assignment", { cache: "no-store" });
      const refreshed = await refreshResponse.json().catch(() => ({}));
      if (!refreshResponse.ok) throw new Error(refreshed.error ?? "The saved assignment could not be reloaded.");
      setMembers(Array.isArray(refreshed.members) ? refreshed.members as Member[] : []);
      setAssignedUserId(String(refreshed.assignment?.assigned_user_id ?? ""));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The shipment assignment could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel protection-card shipment-assignment-panel">
      <div className="protection-heading">
        <div><div className="eyebrow">OPERATIONS OWNERSHIP</div><h2>Assigned operator</h2></div>
        <span>{members.length} workspace members</span>
      </div>
      {message ? <p className="protection-message" role="status">{message}</p> : null}
      {error ? <p className="protection-error" role="alert">{error}</p> : null}
      <form onSubmit={save}>
        <label>Operator responsible for this shipment
          <select value={assignedUserId} onChange={(event) => setAssignedUserId(event.target.value)}>
            <option value="">No individual assignment</option>
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {(member.display_name ?? member.email ?? member.user_id) + " · " + member.role}
              </option>
            ))}
          </select>
        </label>
        <button className="button button-secondary" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save assignment"}
        </button>
        <small>Assignment changes are recorded in the audit ledger. New inbound messages that uniquely match this shipment notify the assigned operator; other packets remain workspace notifications.</small>
      </form>
    </section>
  );
}
