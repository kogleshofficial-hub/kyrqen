"use client";

import { useState } from "react";

type Props = {
  trackingUrl: string;
  reference: string;
  carrier: string | null;
  origin: string | null;
  destination: string | null;
  status: string;
};

async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Use the selection-based fallback for browsers without clipboard permission.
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

export function PublicTrackingActions({
  trackingUrl,
  reference,
  carrier,
  origin,
  destination,
  status
}: Props) {
  const [message, setMessage] = useState<string | null>(null);

  const whatsappMessage = [
    "Shipment status update",
    "Reference: " + reference,
    carrier ? "Carrier: " + carrier : null,
    "Route: " + (origin || "Origin not provided") + " → " + (destination || "Destination not provided"),
    "Status: " + status.replaceAll("_", " "),
    "Tracking: " + trackingUrl,
    "Milestones reflect information recorded by the responsible logistics operator."
  ].filter(Boolean).join("\n");

  async function copyLink() {
    const copied = await copyText(trackingUrl);
    setMessage(copied
      ? "Tracking link copied."
      : "Copy was unavailable. Select the link below and copy it manually.");
  }

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900">Share this shipment</p>
        <p className="mt-1 break-all font-mono text-xs leading-5 text-slate-500">{trackingUrl}</p>
        <p className="mt-1 text-xs text-slate-500">Anyone with this link can view the limited shipment status shown on this page.</p>
      </div>
      <div className="mt-3 flex shrink-0 flex-col gap-2 sm:mt-0 sm:w-48">
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-950 px-4 text-sm font-semibold text-white transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
        >
          Copy tracking link
        </button>
        <a
          href={"https://wa.me/?text=" + encodeURIComponent(whatsappMessage)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
        >
          Share on WhatsApp ↗
        </a>
        <p className="min-h-4 text-center text-xs text-slate-600" role="status" aria-live="polite">{message ?? ""}</p>
      </div>
    </section>
  );
}
