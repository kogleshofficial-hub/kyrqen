"use client";

import { useRef, useState } from "react";

type Props = {
  shipmentId: string;
  reference: string | null;
  carrier: string | null;
  originPort: string | null;
  destinationPort: string | null;
  status: string;
  enabled: boolean;
};

async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to the selection-based copy path for mobile browsers.
  }

  try {
    const field = document.createElement("textarea");
    field.value = value;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    field.style.pointerEvents = "none";
    document.body.appendChild(field);
    field.focus();
    field.select();
    field.setSelectionRange(0, field.value.length);
    const copied = document.execCommand("copy");
    field.remove();
    return copied;
  } catch {
    return false;
  }
}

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
  const trackingInputRef = useRef<HTMLInputElement>(null);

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
      const copied = await copyText(payload.trackingUrl);
      setMessage(
        copied
          ? "New link created and copied."
          : "New link created. Use “Copy link” below, or select the link field to copy it manually."
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Tracking link creation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function copyExistingLink() {
    if (!trackingUrl) return;
    const copied = await copyText(trackingUrl);
    if (copied) {
      setMessage("Tracking link copied.");
      return;
    }

    trackingInputRef.current?.focus();
    trackingInputRef.current?.select();
    setMessage("The link is selected. Use Copy from your keyboard or device menu.");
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
          <button
            type="button"
            onClick={copyExistingLink}
            className="inline-flex min-h-10 items-center text-xs font-semibold text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-950"
          >
            Copy link again
          </button>
          <input
            ref={trackingInputRef}
            aria-label="Public tracking link"
            readOnly
            value={trackingUrl}
            onFocus={(event) => event.currentTarget.select()}
            className="w-full max-w-[230px] rounded border border-slate-200 bg-slate-50 px-2 py-2 font-mono text-[10px] text-slate-700"
          />
          <a
            href={"https://wa.me/?text=" + encodeURIComponent(shareText)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center text-xs font-semibold text-emerald-700 underline decoration-emerald-300 underline-offset-4 hover:text-emerald-800"
          >
            Share status on WhatsApp ↗
          </a>
          <a
            href={trackingUrl}
            target="_blank"
            rel="noreferrer"
            className="max-w-[230px] break-all font-mono text-[10px] text-slate-600 underline underline-offset-2"
          >
            Open public tracking page ↗
          </a>
        </>
      ) : null}
      {message ? <p className="max-w-[230px] text-left text-[11px] leading-5 text-slate-600" role="status">{message}</p> : null}
    </div>
  );
}
