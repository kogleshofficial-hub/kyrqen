import type { Metadata } from "next";
import { createHash } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PublicTrackingActions } from "@/components/public-tracking-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shipment tracking",
  description: "A secure public shipment status page powered by Kyrqen.",
  robots: { index: false, follow: false, noarchive: true }
};

type TrackingEvent = {
  event_code: string;
  label: string;
  location: string | null;
  occurred_at: string;
};

type TrackingPayload = {
  shipment: {
    reference: string | null;
    tracking_number: string | null;
    carrier: string | null;
    vessel_or_flight_number: string | null;
    origin_port: string | null;
    destination_port: string | null;
    origin_unlocode: string | null;
    destination_unlocode: string | null;
    container_numbers: string[];
    status: string;
    updated_at: string;
  };
  events: TrackingEvent[];
};

function display(value: string | null | undefined): string {
  return value?.trim() || "Not provided";
}

function dateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Time unavailable"
    : new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC"
      }).format(date) + " UTC";
}

function publicTrackingUrl(token: string): string {
  const canonicalOrigin = "https://kryqen.vercel.app";
  const previewHost = process.env.VERCEL_ENV === "preview"
    ? process.env.VERCEL_URL?.trim()
    : null;
  const configuredOrigin = previewHost
    ? "https://" + previewHost
    : process.env.NEXT_PUBLIC_APP_URL?.trim() || canonicalOrigin;

  try {
    const origin = new URL(configuredOrigin);
    const isLoopback = ["localhost", "127.0.0.1", "::1"].includes(origin.hostname);
    if (origin.protocol !== "https:" && !isLoopback) {
      return new URL("/track/" + token, canonicalOrigin).toString();
    }
    return new URL("/track/" + token, origin).toString();
  } catch {
    return new URL("/track/" + token, canonicalOrigin).toString();
  }
}

export default async function PublicTrackingPage({
  params
}: {
  params: Promise<{ public_token: string }>;
}) {
  const { public_token: token } = await params;

  // 256-bit base64url tokens are 43 characters. Reject malformed tokens before
  // contacting Supabase so invalid URLs have the same public response.
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();

  const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_kyrqen_public_tracking", {
    p_token_hash: tokenHash
  });

  if (error || !data) notFound();

  const tracking = data as unknown as TrackingPayload;
  const shipment = tracking.shipment;
  const events = Array.isArray(tracking.events) ? tracking.events : [];
  const trackingUrl = publicTrackingUrl(token);
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-6 lg:py-12">
      <div className="mx-auto max-w-4xl">
        <header className="flex items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight text-slate-950">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-950 text-sm font-bold text-white">K</span>
            <span>kyrqen</span>
          </Link>
          <span className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Shipment status</span>
        </header>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Public tracking view</p>
              <h1 className="mt-2 break-all text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                {display(shipment.reference ?? shipment.tracking_number)}
              </h1>
              <p className="mt-2 text-sm text-slate-600">Latest available operational milestones for this shipment.</p>
            </div>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              {shipment.status.replaceAll("_", " ")}
            </span>
          </div>

          <PublicTrackingActions
            trackingUrl={trackingUrl}
            reference={display(shipment.reference ?? shipment.tracking_number)}
            carrier={shipment.carrier}
            origin={shipment.origin_port}
            destination={shipment.destination_port}
            status={shipment.status}
          />

          <div className="mt-7 grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:p-5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Origin</p>
              <p className="mt-1 text-base font-semibold text-slate-950">{display(shipment.origin_port)}</p>
              <p className="font-mono text-xs text-slate-500">{display(shipment.origin_unlocode)}</p>
            </div>
            <div className="hidden h-px w-16 bg-slate-300 sm:block" aria-hidden="true" />
            <div className="sm:text-right">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Destination</p>
              <p className="mt-1 text-base font-semibold text-slate-950">{display(shipment.destination_port)}</p>
              <p className="font-mono text-xs text-slate-500">{display(shipment.destination_unlocode)}</p>
            </div>
          </div>

          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs font-medium text-slate-500">Carrier</p>
              <p className="mt-1 font-semibold text-slate-900">{display(shipment.carrier)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs font-medium text-slate-500">Carrier reference</p>
              <p className="mt-1 break-all font-mono text-sm font-semibold text-slate-900">{display(shipment.tracking_number)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4 sm:col-span-2 lg:col-span-1">
              <p className="text-xs font-medium text-slate-500">Vessel / voyage</p>
              <p className="mt-1 font-semibold text-slate-900">{display(shipment.vessel_or_flight_number)}</p>
            </div>
          </div>

          {shipment.container_numbers?.length ? (
            <section className="mt-7">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Container identifiers</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {shipment.container_numbers.map((container) => (
                  <span key={container} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-semibold text-slate-800">
                    {container}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          <section className="mt-9">
            <div className="flex items-end justify-between gap-3">
              <h2 className="text-lg font-semibold tracking-tight text-slate-950">Shipment milestones</h2>
              <span className="text-xs text-slate-500">Times shown in UTC</span>
            </div>
            {events.length ? (
              <ol className="mt-5 space-y-0">
                {events.map((event, index) => (
                  <li key={event.event_code + event.occurred_at} className="relative flex gap-4 pb-6 last:pb-0">
                    <div className="flex w-5 flex-col items-center">
                      <span className="mt-1.5 h-3 w-3 rounded-full border-2 border-emerald-600 bg-white" />
                      {index < events.length - 1 ? <span className="mt-1 w-px flex-1 bg-slate-200" /> : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900">{event.label}</p>
                      {event.location ? <p className="mt-1 text-sm text-slate-600">{event.location}</p> : null}
                      <p className="mt-1 text-xs text-slate-500">{dateTime(event.occurred_at)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                No public milestones have been recorded yet. The shipment may be progressing outside connected carrier systems.
              </p>
            )}
          </section>

          <p className="mt-8 border-t border-slate-200 pt-5 text-xs leading-6 text-slate-500">
            This page displays shipment information shared by the responsible logistics operator. Milestones depend on the events recorded by that organisation and its connected sources; they are not a customs clearance certificate or a live carrier guarantee.
          </p>
        </section>

        <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>Deterministic Intelligence for Global Trade.</span>
          <span>Updated {dateTime(shipment.updated_at)}</span>
        </footer>
      </div>
    </main>
  );
}
