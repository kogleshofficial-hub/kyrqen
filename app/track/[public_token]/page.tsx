import { createHash } from "node:crypto";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Shipment tracking | Kyrqen",
  description: "Verified shipment route references and milestone updates."
};
export const dynamic = "force-dynamic";
export const revalidate = 0;

type PublicEvent = {
  event_code: string;
  label: string;
  location: string | null;
  occurred_at: string;
};

type PublicShipment = {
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

type TrackingResult = { shipment: PublicShipment; events: PublicEvent[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTrackingResult(value: unknown): TrackingResult | null {
  if (!isRecord(value) || !isRecord(value.shipment) || !Array.isArray(value.events)) return null;
  const row = value.shipment;
  const shipment: PublicShipment = {
    reference: typeof row.reference === "string" ? row.reference : null,
    tracking_number: typeof row.tracking_number === "string" ? row.tracking_number : null,
    carrier: typeof row.carrier === "string" ? row.carrier : null,
    vessel_or_flight_number: typeof row.vessel_or_flight_number === "string" ? row.vessel_or_flight_number : null,
    origin_port: typeof row.origin_port === "string" ? row.origin_port : null,
    destination_port: typeof row.destination_port === "string" ? row.destination_port : null,
    origin_unlocode: typeof row.origin_unlocode === "string" ? row.origin_unlocode : null,
    destination_unlocode: typeof row.destination_unlocode === "string" ? row.destination_unlocode : null,
    container_numbers: Array.isArray(row.container_numbers) ? row.container_numbers.filter((item): item is string => typeof item === "string") : [],
    status: typeof row.status === "string" ? row.status : "unknown",
    updated_at: typeof row.updated_at === "string" ? row.updated_at : ""
  };
  const allowedCodes = new Set(["document_verified", "departed_origin", "in_transit", "arrived_at_port", "customs_cleared", "delivered"]);
  const events = value.events.flatMap((event): PublicEvent[] => {
    if (!isRecord(event) || typeof event.event_code !== "string" || !allowedCodes.has(event.event_code)) return [];
    return [{
      event_code: event.event_code,
      label: typeof event.label === "string" ? event.label : "Shipment update",
      location: typeof event.location === "string" ? event.location : null,
      occurred_at: typeof event.occurred_at === "string" ? event.occurred_at : ""
    }];
  });
  return { shipment, events };
}

const milestones = [
  ["document_verified", "Document verified"],
  ["departed_origin", "Departed origin"],
  ["in_transit", "In transit"],
  ["arrived_at_port", "Arrived at port"],
  ["customs_cleared", "Customs cleared"],
  ["delivered", "Delivered"]
] as const;

function dateLabel(value: string) {
  if (!value) return "Time not supplied";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time not supplied";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC"
  }).format(date) + " UTC";
}

function DisplayValue({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-[10px] font-bold tracking-[0.14em] text-slate-500">{label}</p>
      <p className="mt-2 break-words text-sm font-semibold text-slate-900">{value || "Not provided"}</p>
    </div>
  );
}

export default async function PublicTrackingPage({
  params
}: {
  params: Promise<{ public_token: string }>;
}) {
  const { public_token: publicToken } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(publicToken)) notFound();

  const tokenHash = createHash("sha256").update(publicToken).digest("hex");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_kyrqen_public_tracking", {
    p_token_hash: tokenHash
  });
  if (error || !data) notFound();

  const result = readTrackingResult(data);
  if (!result) notFound();

  const { shipment, events } = result;
  const eventMap = new Map(events.map((event) => [event.event_code, event]));
  const primaryReference = shipment.reference ?? shipment.tracking_number ?? "Shipment";
  const route = [shipment.origin_unlocode, shipment.destination_unlocode].filter(Boolean).join("  →  ");

  return (
    <main className="min-h-screen bg-[#FAFAFA] px-4 py-8 text-slate-950 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-3xl">
        <header className="mb-7 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-950 text-base font-bold text-white">K</span>
            <span className="text-lg font-semibold tracking-tight">kyrqen</span>
          </div>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[9px] font-bold tracking-[0.12em] text-emerald-800">PUBLIC TRACKING</span>
        </header>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-6 sm:px-7">
            <p className="font-mono text-[10px] font-bold tracking-[0.16em] text-slate-500">SHIPMENT STATUS</p>
            <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight sm:text-3xl">{primaryReference}</h1>
            <p className="mt-2 text-sm text-slate-600">{shipment.carrier || "Carrier not supplied"}{shipment.vessel_or_flight_number ? " · " + shipment.vessel_or_flight_number : ""}</p>
          </div>

          <div className="grid gap-3 bg-slate-50 p-4 sm:grid-cols-2 sm:p-6">
            <DisplayValue label="ORIGIN" value={shipment.origin_port} />
            <DisplayValue label="DESTINATION" value={shipment.destination_port} />
            <DisplayValue label="ROUTE CODES" value={route || null} />
            <DisplayValue label="CONTAINER OR WAYBILL" value={shipment.container_numbers.length > 0 ? shipment.container_numbers.join(", ") : shipment.tracking_number ?? shipment.reference} />
          </div>

          <div className="px-5 py-6 sm:px-7 sm:py-8">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Shipment milestones</h2>
              <span className="font-mono text-[9px] text-slate-500">{events.length} RECORDED UPDATE{events.length === 1 ? "" : "S"}</span>
            </div>
            <ol className="space-y-0">
              {milestones.map(([code, label], index) => {
                const event = eventMap.get(code);
                return (
                  <li key={code} className="relative flex gap-4 pb-6 last:pb-0">
                    <div className="flex w-5 shrink-0 flex-col items-center">
                      <span className={"relative z-10 mt-1 h-3.5 w-3.5 rounded-full border-2 " + (event ? "border-emerald-600 bg-emerald-600" : "border-slate-300 bg-white")} />
                      {index < milestones.length - 1 ? <span className="absolute top-5 h-full w-px bg-slate-200" /> : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={"text-sm font-semibold " + (event ? "text-slate-950" : "text-slate-500")}>{label}</p>
                      {event ? (
                        <p className="mt-1 text-xs leading-5 text-slate-600">{dateLabel(event.occurred_at)}{event.location ? " · " + event.location : ""}</p>
                      ) : (
                        <p className="mt-1 text-xs text-slate-400">No verified event recorded</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 text-[10px] leading-5 text-slate-500 sm:px-7">
            This tracking page shows only approved shipment references and recorded milestone events shared by the freight operator. Commercial amounts, internal notes and workspace records are not displayed. Times are shown in UTC.
          </div>
        </section>
        <p className="mt-5 text-center text-[10px] text-slate-400">Tracking data last refreshed from the shipment record. Updated {dateLabel(shipment.updated_at)}.</p>
      </div>
    </main>
  );
}
