import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const InputSchema = z.object({
  organizationId: z.string().uuid(),
  shipmentId: z.string().uuid(),
  channel: z.enum(["email", "whatsapp"]),
  milestone: z.enum(["departed_origin", "arrived_at_port", "customs_cleared", "out_for_delivery"]),
  idempotencyKey: z.string().uuid()
});

const MILESTONES: Record<string, string> = {
  departed_origin: "Departed Origin",
  arrived_at_port: "Arrived at Port",
  customs_cleared: "Customs Cleared",
  out_for_delivery: "Out for Delivery"
};

function htmlEscape(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character] ?? character);
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  let deliveryId: string | null = null;
  const admin = (() => {
    try { return createAdminClient(); } catch { return null; }
  })();

  try {
    if (request.headers.get("x-kyrqen-request") !== "1") return json({ error: "Request verification failed." }, 403);
    const parsed = InputSchema.safeParse(await request.json());
    if (!parsed.success) return json({ error: "Invalid notification request.", details: parsed.error.flatten() }, 400);
    if (!admin) return json({ error: "Server notification credentials are not configured." }, 503);

    const supabase = await createClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return json({ error: "Authentication required." }, 401);

    const { data: membership } = await supabase.from("organization_members")
      .select("role")
      .eq("organization_id", parsed.data.organizationId)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (!membership || !["owner", "admin", "ops"].includes(membership.role)) return json({ error: "You cannot send consignee updates for this workspace." }, 403);

    const { data: shipment } = await admin.from("shipments")
      .select("id,organization_id,tracking_number,reference,carrier,origin_port,destination_port,status,consignee_email,consignee_phone,consignee_notification_consent_at")
      .eq("id", parsed.data.shipmentId)
      .eq("organization_id", parsed.data.organizationId)
      .maybeSingle();
    if (!shipment || !shipment.tracking_number) return json({ error: "The shipment or its tracking reference is missing." }, 404);
    if (!shipment.consignee_notification_consent_at) return json({ error: "Record the consignee's permission before sending an update." }, 409);

    const recipient = parsed.data.channel === "email" ? shipment.consignee_email : shipment.consignee_phone;
    if (!recipient) return json({ error: "The selected channel has no saved consignee contact." }, 409);

    const { data: previous } = await admin.from("notification_deliveries")
      .select("id,delivery_status,provider_message_id")
      .eq("organization_id", parsed.data.organizationId)
      .eq("idempotency_key", parsed.data.idempotencyKey)
      .maybeSingle();
    if (previous?.delivery_status === "sent") return json({ success: true, duplicate: true, providerMessageId: previous.provider_message_id });
    if (previous) return json({ error: "This notification request is already being processed or failed. Use a new confirmation to retry." }, 409);

    const { data: secretRow } = await admin.from("public_tracking_secrets")
      .select("token")
      .eq("organization_id", parsed.data.organizationId)
      .eq("shipment_id", shipment.id)
      .maybeSingle();
    const trackingToken = (secretRow?.token as string | undefined) ?? randomBytes(32).toString("hex");

    if (!secretRow) {
      const { error: tokenError } = await admin.from("public_tracking_secrets").insert({
        organization_id: parsed.data.organizationId,
        shipment_id: shipment.id,
        token: trackingToken
      });
      if (tokenError) return json({ error: "The secure tracking link could not be created." }, 500);
    }

    await admin.from("shipments").update({ public_tracking_enabled: true })
      .eq("id", shipment.id).eq("organization_id", parsed.data.organizationId);

    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!appUrl) return json({ error: "NEXT_PUBLIC_APP_URL is not configured." }, 503);
    const trackingUrl = new URL("/track/" + encodeURIComponent(shipment.tracking_number), appUrl);
    trackingUrl.searchParams.set("token", trackingToken);
    const milestone = MILESTONES[parsed.data.milestone];
    const route = [shipment.origin_port, shipment.destination_port].filter(Boolean).join(" → ");
    const reference = shipment.reference || shipment.tracking_number;
    const subject = "Shipment update: " + milestone + " | Kyrqen";
    const plainText = [
      "Kyrqen shipment update",
      "Reference: " + reference,
      "Milestone: " + milestone,
      route ? "Route: " + route : "",
      "Track your shipment securely: " + trackingUrl.toString(),
      "This update was sent by the logistics team managing your shipment."
    ].filter(Boolean).join("\n");
    const html = "<div style=\"font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#17202b\">" +
      "<p style=\"font-size:12px;letter-spacing:2px;color:#9b5b45;font-weight:bold\">KYRQEN / SHIPMENT UPDATE</p>" +
      "<h1 style=\"font-size:24px\">" + htmlEscape(milestone) + "</h1>" +
      "<p>Your shipment has a new operational milestone.</p>" +
      "<p><strong>Reference:</strong> " + htmlEscape(reference) + "</p>" +
      (route ? "<p><strong>Route:</strong> " + htmlEscape(route) + "</p>" : "") +
      "<p><a href=\"" + trackingUrl.toString() + "\" style=\"display:inline-block;padding:12px 18px;background:#a6533d;color:#fff;text-decoration:none;border-radius:5px\">View secure shipment status</a></p>" +
      "<p style=\"font-size:12px;color:#6b7280\">This update was sent by the logistics team managing your shipment.</p></div>";

    const { data: delivery, error: deliveryInsertError } = await admin.from("notification_deliveries").insert({
      organization_id: parsed.data.organizationId,
      shipment_id: shipment.id,
      channel: parsed.data.channel,
      milestone: parsed.data.milestone,
      recipient,
      idempotency_key: parsed.data.idempotencyKey,
      delivery_status: "queued",
      created_by: auth.user.id
    }).select("id").single();
    if (deliveryInsertError || !delivery) {
      return json({ error: deliveryInsertError?.code === "23505" ? "Duplicate notification request." : "Notification could not be logged." }, 409);
    }
    deliveryId = delivery.id as string;

    let providerMessageId: string | null = null;
    try {
      if (parsed.data.channel === "email") {
        const apiKey = process.env.RESEND_API_KEY;
        const from = process.env.RESEND_FROM_EMAIL;
        if (!apiKey || !from) throw new Error("Resend email credentials are not configured.");
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
          body: JSON.stringify({ from, to: [recipient], subject, text: plainText, html }),
          signal: AbortSignal.timeout(15_000)
        });
        const result = await response.json() as { id?: string; message?: string };
        if (!response.ok || !result.id) throw new Error("Resend rejected the email (" + response.status + ").");
        providerMessageId = result.id;
      } else {
        const sid = process.env.TWILIO_ACCOUNT_SID;
        const token = process.env.TWILIO_AUTH_TOKEN;
        const from = process.env.TWILIO_WHATSAPP_FROM;
        const contentSid = process.env.TWILIO_WHATSAPP_CONTENT_SID;
        if (!sid || !token || !from || !contentSid) throw new Error("Approved Twilio WhatsApp sender and template credentials are not configured.");
        const form = new URLSearchParams({
          From: from.startsWith("whatsapp:") ? from : "whatsapp:" + from,
          To: "whatsapp:" + recipient,
          ContentSid: contentSid,
          ContentVariables: JSON.stringify({ "1": String(reference), "2": milestone, "3": trackingUrl.toString() })
        });
        const authHeader = Buffer.from(sid + ":" + token).toString("base64");
        const response = await fetch("https://api.twilio.com/2010-04-01/Accounts/" + encodeURIComponent(sid) + "/Messages.json", {
          method: "POST",
          headers: { Authorization: "Basic " + authHeader, "Content-Type": "application/x-www-form-urlencoded" },
          body: form,
          signal: AbortSignal.timeout(15_000)
        });
        const result = await response.json() as { sid?: string; message?: string };
        if (!response.ok || !result.sid) throw new Error("Twilio rejected the WhatsApp message (" + response.status + ").");
        providerMessageId = result.sid;
      }
    } catch (sendError) {
      await admin.from("notification_deliveries").update({
        delivery_status: "failed",
        error_code: (sendError instanceof Error ? sendError.message : "provider_error").slice(0, 500)
      }).eq("id", deliveryId);
      return json({ error: sendError instanceof Error ? sendError.message : "Notification provider failed." }, 502);
    }

    await admin.from("notification_deliveries").update({
      delivery_status: "sent",
      provider_message_id: providerMessageId,
      sent_at: new Date().toISOString(),
      error_code: null
    }).eq("id", deliveryId);

    await admin.from("tracking_events").insert({
      organization_id: parsed.data.organizationId,
      shipment_id: shipment.id,
      event_code: parsed.data.milestone,
      event_description: milestone + " notification sent to consignee",
      source: "kyrqen_notification",
      payload: { channel: parsed.data.channel, delivery_id: deliveryId },
      created_by: auth.user.id
    });

    await admin.from("audit_logs").insert({
      organization_id: parsed.data.organizationId,
      actor_id: auth.user.id,
      action: "consignee_milestone_notification_sent",
      entity_type: "shipment",
      entity_id: shipment.id,
      metadata: { milestone: parsed.data.milestone, channel: parsed.data.channel, delivery_id: deliveryId }
    });

    return json({ success: true, deliveryId, providerMessageId, trackingUrl: trackingUrl.toString() });
  } catch (error) {
    console.error("[Kyrqen] Notification send failed:", error instanceof Error ? error.message : "unknown");
    if (admin && deliveryId) {
      await admin.from("notification_deliveries").update({ delivery_status: "failed", error_code: "internal_error" }).eq("id", deliveryId);
    }
    return json({ error: "Unable to send the consignee notification." }, 500);
  }
}
