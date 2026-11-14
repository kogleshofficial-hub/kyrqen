import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const InputSchema = z.object({
  organizationId: z.string().uuid(),
  shipmentId: z.string().uuid(),
  demurrageDeadline: z.string().datetime().nullable().optional(),
  dailyRate: z.number().finite().min(0).max(100000000).nullable().optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
  customsRequired: z.boolean(),
  consigneeEmail: z.string().email().max(320).nullable().optional(),
  consigneePhone: z.string().regex(/^\\+[1-9]\\d{7,14}$/).nullable().optional(),
  notificationConsent: z.boolean().default(false)
});

export async function POST(request: Request) {
  try {
    if (request.headers.get("x-kyrqen-request") !== "1") return NextResponse.json({ error: "Request verification failed." }, { status: 403 });
    const body = InputSchema.safeParse(await request.json());
    if (!body.success) return NextResponse.json({ error: "Invalid shipment risk settings.", details: body.error.flatten() }, { status: 400 });

    const supabase = await createClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

    const db = supabase as unknown as { from: (table: string) => any };
    const { data: membership, error: membershipError } = await db.from("organization_members")
      .select("role").eq("organization_id", body.data.organizationId).eq("user_id", auth.user.id).maybeSingle();
    if (membershipError || !membership || !["owner", "admin", "ops"].includes(membership.role)) {
      return NextResponse.json({ error: "You are not allowed to change this shipment." }, { status: 403 });
    }

    if (body.data.notificationConsent && !body.data.consigneeEmail && !body.data.consigneePhone) {
      return NextResponse.json({ error: "Add a consignee email or phone before recording notification consent." }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: shipment } = await admin.from("shipments").select("id,status")
      .eq("id", body.data.shipmentId).eq("organization_id", body.data.organizationId).maybeSingle();
    if (!shipment) return NextResponse.json({ error: "Shipment not found in this organization." }, { status: 404 });

    let hasCustomsDeclaration = false;
    if (body.data.customsRequired) {
      const { count } = await admin.from("documents").select("id", { count: "exact", head: true })
        .eq("organization_id", body.data.organizationId)
        .eq("shipment_id", body.data.shipmentId)
        .eq("document_type", "customs_declaration")
        .in("processing_status", ["processed", "needs_review"]);
      hasCustomsDeclaration = (count ?? 0) > 0;
    }

    const deadline = body.data.demurrageDeadline ? Date.parse(body.data.demurrageDeadline) : null;
    const hoursRemaining = deadline === null ? null : (deadline - Date.now()) / 3_600_000;
    let riskLevel: "on_track" | "at_risk" | "critical_delay" = "on_track";
    if (shipment.status !== "delivered") {
      if (hoursRemaining !== null && hoursRemaining <= 0) riskLevel = "critical_delay";
      else if (hoursRemaining !== null && hoursRemaining <= 48) riskLevel = "at_risk";
      else if (body.data.customsRequired && !hasCustomsDeclaration) riskLevel = "at_risk";
    }

    const patch = {
      demurrage_deadline: body.data.demurrageDeadline ?? null,
      estimated_demurrage_daily_rate: body.data.dailyRate ?? null,
      demurrage_currency: body.data.currency ?? null,
      customs_required: body.data.customsRequired,
      consignee_email: body.data.consigneeEmail ?? null,
      consignee_phone: body.data.consigneePhone ?? null,
      consignee_notification_consent_at: body.data.notificationConsent ? new Date().toISOString() : null,
      risk_level: riskLevel
    };

    const { error: updateError } = await admin.from("shipments").update(patch)
      .eq("id", body.data.shipmentId).eq("organization_id", body.data.organizationId);
    if (updateError) return NextResponse.json({ error: "Shipment settings could not be saved." }, { status: 500 });

    await admin.from("audit_logs").insert({
      organization_id: body.data.organizationId,
      actor_id: auth.user.id,
      action: "shipment_risk_settings_updated",
      entity_type: "shipment",
      entity_id: body.data.shipmentId,
      metadata: { risk_level: riskLevel, customs_required: body.data.customsRequired }
    });

    return NextResponse.json({
      success: true,
      riskLevel,
      hoursRemaining: hoursRemaining === null ? null : Math.round(hoursRemaining * 10) / 10,
      hasCustomsDeclaration
    });
  } catch (error) {
    console.error("[Kyrqen] Shipment risk update failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Unable to update shipment risk settings." }, { status: 500 });
  }
}
