import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Shipment tracking | KYRQEN",
  description: "Shipment route references and recorded milestones.",
  robots: { index: false, follow: false }
};
export const dynamic = "force-dynamic";
export const revalidate = 0;

type PublicMilestone = {
  event: string;
  location: string | null;
  occurred_at: string | null;
};

type PublicTracking = {
  tracking_reference: string | null;
  status: string | null;
  origin_port: string | null;
  destination_port: string | null;
  carrier: string | null;
  container_numbers: string[];
  milestones: PublicMilestone[];
  updated_at: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readPublicTracking(value: unknown): PublicTracking | null {
  if (!isRecord(value)) return null;
  if (
    !("tracking_reference" in value)
    || !("status" in value)
    || !("origin_port" in value)
    || !("destination_port" in value)
    || !("carrier" in value)
    || !("container_numbers" in value)
    || !("milestones" in value)
    || !("updated_at" in value)
  ) return null;

  const milestones = Array.isArray(value.milestones)
    ? value.milestones.flatMap((item): PublicMilestone[] => {
        if (!isRecord(item) || typeof item.event !== "string") return [];
        return [{
          event: item.event.slice(0, 100),
          location: typeof item.location === "string" ? item.location.slice(0, 120) : null,
          occurred_at: typeof item.occurred_at === "string" ? item.occurred_at : null
        }];
      })
    : null;
  if (!milestones || !Array.isArray(value.container_numbers)) return null;

  return {
    tracking_reference: typeof value.tracking_reference === "string" ? value.tracking_reference.slice(0, 160) : null,
    status: typeof value.status === "string" ? value.status.slice(0, 60) : null,
    origin_port: typeof value.origin_port === "string" ? value.origin_port.slice(0, 160) : null,
    destination_port: typeof value.destination_port === "string" ? value.destination_port.slice(0, 160) : null,
    carrier: typeof value.carrier === "string" ? value.carrier.slice(0, 160) : null,
    container_numbers: value.container_numbers.filter((item): item is string => typeof item === "string").slice(0, 100),
    milestones,
    updated_at: typeof value.updated_at === "string" ? value.updated_at : null
  };
}

function dateLabel(value: string | null) {
  if (!value) return "Time not provided";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time not provided";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC"
  }).format(date) + " UTC";
}

function statusLabel(value: string | null) {
  if (!value) return "Status not provided";
  return value.replaceAll("_", " ").replace(/\s+/g, " ").replace(/^./, (letter) => letter.toUpperCase());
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

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_public_shipment_tracking", {
    raw_token: publicToken
  });
  if (error || !data) notFound();

  const shipment = readPublicTracking(data);
  if (!shipment) notFound();

  return (
    <main className="min-h-screen bg-[#FAFAFA] px-4 py-8 text-slate-950 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-3xl">
        <header className="mb-7 flex items-center justify-between gap-3">
          <a href="/" className="flex items-center gap-2.5" aria-label="KYRQEN home">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-950 text-base font-bold text-white">K</span>
            <span className="text-lg font-semibold tracking-[0.12em]">KYRQEN</span>
          </a>
          <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[9px] font-bold tracking-[0.12em] text-slate-700">PUBLIC SHIPMENT STATUS</span>
        </header>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-6 sm:px-7">
            <p className="font-mono text-[10px] font-bold tracking-[0.16em] text-slate-500">TRACKING REFERENCE</p>
            <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight sm:text-3xl">
              {shipment.tracking_reference || "Shipment"}
            </h1>
            <p className="mt-2 text-sm text-slate-600">{shipment.carrier || "Carrier not provided"}</p>
            <span className="mt-4 inline-flex rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
              {statusLabel(shipment.status)}
            </span>
          </div>

          <div className="grid gap-3 bg-slate-50 p-4 sm:grid-cols-2 sm:p-6">
            <DisplayValue label="ORIGIN" value={shipment.origin_port} />
            <DisplayValue label="DESTINATION" value={shipment.destination_port} />
            <DisplayValue label="CONTAINER REFERENCES" value={shipment.container_numbers.length > 0 ? shipment.container_numbers.join(", ") : null} />
            <DisplayValue label="CARRIER" value={shipment.carrier} />
          </div>

          <div className="px-5 py-6 sm:px-7 sm:py-8">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Shipment milestones</h2>
              <span className="font-mono text-[9px] text-slate-500">{shipment.milestones.length} RECORDED UPDATE{shipment.milestones.length === 1 ? "" : "S"}</span>
            </div>
            {shipment.milestones.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 p-5 text-sm text-slate-500">No shipment milestones have been recorded.</p>
            ) : (
              <ol className="space-y-0">
                {shipment.milestones.map((milestone, index) => (
                  <li key={milestone.event + "-" + index} className="relative flex gap-4 pb-6 last:pb-0">
                    <div className="flex w-5 shrink-0 flex-col items-center">
                      <span className="relative z-10 mt-1 h-3.5 w-3.5 rounded-full border-2 border-emerald-600 bg-emerald-600" />
                      {index < shipment.milestones.length - 1 ? <span className="absolute top-5 h-full w-px bg-slate-200" /> : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-950">{milestone.event}</p>
                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        {dateLabel(milestone.occurred_at)}
                        {milestone.location ? " · " + milestone.location : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 text-[10px] leading-5 text-slate-500 sm:px-7">
            This page shows only the shipment fields and milestone updates made available by the freight operator. It does not show commercial amounts, party contact details, internal notes or document files. Times are shown in UTC.
          </div>
        </section>
        <p className="mt-5 text-center text-[10px] text-slate-400">Last updated {dateLabel(shipment.updated_at)}.</p>
      </div>
    </main>
  );
}
