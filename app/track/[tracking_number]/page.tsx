import { timingSafeEqual } from "node:crypto";
import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = { title: "Secure shipment tracking" };

function sameSecret(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function PublicTrackingPage({
  params,
  searchParams
}: {
  params: Promise<{ tracking_number: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const [{ tracking_number: trackingNumber }, { token }] = await Promise.all([params, searchParams]);
  let shipment: Record<string, unknown> | null = null;
  let events: Array<Record<string, unknown>> = [];

  try {
    if (token && token.length >= 32 && token.length <= 128) {
      const admin = createAdminClient();
      const { data: row } = await admin.from("shipments")
        .select("id,organization_id,tracking_number,carrier,origin_port,destination_port,status,updated_at,public_tracking_enabled")
        .eq("tracking_number", decodeURIComponent(trackingNumber))
        .eq("public_tracking_enabled", true)
        .maybeSingle();

      if (row) {
        const { data: secret } = await admin.from("public_tracking_secrets")
          .select("token")
          .eq("organization_id", row.organization_id)
          .eq("shipment_id", row.id)
          .maybeSingle();
        if (secret?.token && sameSecret(String(secret.token), token)) {
          shipment = row as Record<string, unknown>;
          const { data: timeline } = await admin.from("tracking_events")
            .select("event_code,event_description,location,occurred_at")
            .eq("organization_id", row.organization_id)
            .eq("shipment_id", row.id)
            .order("occurred_at", { ascending: false })
            .limit(12);
          events = (timeline ?? []) as Array<Record<string, unknown>>;
        }
      }
    }
  } catch {
    shipment = null;
    events = [];
  }

  if (!shipment) {
    return (
      <main className="track-shell">
        <section className="track-card">
          <div className="eyebrow">KYRQEN / SECURE TRACKING</div>
          <h1>Tracking link unavailable</h1>
          <p>This link is invalid, expired or has not been enabled by the logistics team. Contact the team that shared the tracking link.</p>
        </section>
      </main>
    );
  }

  const route = [shipment.origin_port, shipment.destination_port].filter(Boolean).join(" → ");
  return (
    <main className="track-shell">
      <section className="track-card">
        <div className="eyebrow">KYRQEN / SECURE SHIPMENT STATUS</div>
        <h1>Shipment tracking</h1>
        <p className="track-reference">{String(shipment.tracking_number ?? "")}</p>
        <div className="track-summary">
          <div><span>STATUS</span><strong>{String(shipment.status ?? "Unknown").replaceAll("_", " ")}</strong></div>
          <div><span>CARRIER</span><strong>{String(shipment.carrier ?? "Not provided")}</strong></div>
          <div><span>ROUTE</span><strong>{route || "Not provided"}</strong></div>
          <div><span>LAST UPDATED</span><strong>{new Date(String(shipment.updated_at)).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</strong></div>
        </div>
        <h2>Milestone history</h2>
        {events.length ? (
          <ol className="track-timeline">
            {events.map((event, index) => (
              <li key={String(event.occurred_at) + "-" + index}>
                <strong>{String(event.event_description || event.event_code).replaceAll("_", " ")}</strong>
                <span>{event.location ? String(event.location) + " · " : ""}{new Date(String(event.occurred_at)).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</span>
              </li>
            ))}
          </ol>
        ) : <p>No public milestones have been recorded yet.</p>}
        <p className="track-footnote">This page displays only shipment status fields approved for consignee sharing. It does not show source documents or internal notes.</p>
      </section>
    </main>
  );
}
