"use client";

import { useState } from "react";

type Props = {
  shipmentId: string;
  reference: string | null;
  carrier: string | null;
  originPort: string | null;
  destinationPort: string | null;
  status: string;
  enabled: boolean;
};

export function TrackingShareButton({
  shipmentId,
  reference,
  carrier,
  originPort,
  destinationPort,
  status,
  enabled
}: Props) {
  const [busy, setBusy] = useState(false);
  const [trackingUrl, setTrackingUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function issueAndCopy() {
    setBusy(true);
    setMessage(null);

    try {
      const response = await fetch("/api/tracking/issue", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-kyrqen-request": "1"
        },
        body: JSON.stringify({ shipmentId })
      });

      const payload = await response.json() as { trackingUrl?: string; error?: string };
      if (!response.ok || !payload.trackingUrl) {
        throw new Error(payload.error ?? "The tracking link could not be created.");
      }

      setTrackingUrl(payload.trackingUrl);
      try {
        await navigator.clipboard.writeText(payload.trackingUrl);
        setMessage("New link created and copied.");
      } catch {
        setMessage("New link created. Select and copy the link below.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Tracking link creation failed.");
    } finally {
      setBusy(false);
    }
  }

  const shareText = [
    "Kyrqen shipment update",
    "Reference: " + (reference || "Pending reference"),
    "Carrier: " + (carrier || "Not provided"),
    "Route: " + (originPort || "Origin pending") + " → " + (destinationPort || "Destination pending"),
    "Status: " + status.replaceAll("_", " "),
    trackingUrl ?? ""
  ].filter(Boolean).join("\n");

  return (
    <div className="flex min-w-[190px] flex-col items-start gap-2">
      <button
        type="button"
        onClick={issueAndCopy}
        disabled={busy}
        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
        aria-label={enabled ? "Rotate and copy public tracking link" : "Enable and copy public tracking link"}
      >
        {busy ? "Creating link…" : enabled ? "Refresh & copy link" : "Enable & copy link"}
      </button>
      {trackingUrl ? (
        <>
          <a
            href={"https://wa.me/?text=" + encodeURIComponent(shareText)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center text-xs font-semibold text-emerald-700 underline decoration-emerald-300 underline-offset-4 hover:text-emerald-800"
          >
            Share status on WhatsApp ↗
          </a>
          <a href={trackingUrl} target="_blank" rel="noreferrer" className="max-w-[230px] break-all font-mono text-[10px] text-slate-600 underline underline-offset-2">
            {trackingUrl}
          </a>
        </>
      ) : null}
      {message ? <p className="max-w-[230px] text-left text-[11px] leading-5 text-slate-600" role="status">{message}</p> : null}
    </div>
  );
}
