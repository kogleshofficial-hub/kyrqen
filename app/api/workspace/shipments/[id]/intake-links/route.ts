import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUIDSchema = z.string().uuid();
const CreateSchema = z.object({
  label: z.string().trim().min(2).max(120),
  recipientEmail: z.union([z.literal(""), z.email().max(254)]).optional(),
  expiresInHours: z.coerce.number().int().min(1).max(720).default(168),
  maxFiles: z.coerce.number().int().min(1).max(20).default(5),
  maxTotalBytes: z.coerce.number().int().min(1).max(83886080).optional()
}).strict();

const RevokeSchema = z.object({ tokenId: UUIDSchema }).strict();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function requireReviewer(shipmentId: string) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return { error: "unauthenticated" as const };

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select("id, organization_id, reference")
    .eq("id", shipmentId)
    .maybeSingle();

  if (shipmentError || !shipment) return { error: "not_found" as const };

  const { data: member, error: memberError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", shipment.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (memberError || !member) return { error: "not_found" as const };
  if (!["owner", "admin", "ops"].includes(String(member.role))) {
    return { error: "forbidden" as const };
  }

  return { supabase, shipment, user: authData.user };
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!UUIDSchema.safeParse(id).success) return json({ error: "Shipment not found." }, 404);
  if (!sameOrigin(request)) return json({ error: "Cross-origin request rejected." }, 403);

  const parsed = CreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return json({ error: "The intake-link settings are invalid.", details: parsed.error.flatten() }, 400);
  }

  const context = await requireReviewer(id);
  if ("error" in context) {
    if (context.error === "unauthenticated") return json({ error: "Authentication required." }, 401);
    if (context.error === "forbidden") return json({ error: "Your workspace role cannot create intake links." }, 403);
    return json({ error: "Shipment not found." }, 404);
  }

  const maxTotalBytes = parsed.data.maxTotalBytes ?? parsed.data.maxFiles * 4194304;
  if (maxTotalBytes < parsed.data.maxFiles || maxTotalBytes > 83886080) {
    return json({ error: "The total upload allowance is invalid." }, 400);
  }

  const { data, error } = await context.supabase.rpc("create_counterparty_intake_token", {
    p_shipment_id: context.shipment.id,
    p_label: parsed.data.label,
    p_recipient_email: parsed.data.recipientEmail || null,
    p_expires_in_hours: parsed.data.expiresInHours,
    p_max_files: parsed.data.maxFiles,
    p_max_total_bytes: maxTotalBytes
  });

  if (error || !data || typeof data !== "object" || !("token" in data) || typeof data.token !== "string") {
    console.error("[Kyrqen] Intake-link creation failed:", error?.code ?? "invalid_rpc_response");
    return json({ error: "The intake link could not be created. Check workspace access and try again." }, 500);
  }

  const tokenData = data as unknown as {
    token_id: string;
    token: string;
    expires_at: string;
    max_files: number;
    max_total_bytes: number;
  };

  // The bearer token is returned once in the URL. Only its SHA-256 digest is persisted.
  return json({
    tokenId: tokenData.token_id,
    path: "/portal/contribute/" + tokenData.token,
    expiresAt: tokenData.expires_at,
    maxFiles: tokenData.max_files,
    maxTotalBytes: tokenData.max_total_bytes
  });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!UUIDSchema.safeParse(id).success) return json({ error: "Shipment not found." }, 404);
  if (!sameOrigin(request)) return json({ error: "Cross-origin request rejected." }, 403);

  const parsed = RevokeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "The intake-link identifier is invalid." }, 400);

  const context = await requireReviewer(id);
  if ("error" in context) {
    if (context.error === "unauthenticated") return json({ error: "Authentication required." }, 401);
    if (context.error === "forbidden") return json({ error: "Your workspace role cannot revoke intake links." }, 403);
    return json({ error: "Shipment not found." }, 404);
  }

  const { error } = await context.supabase.rpc("revoke_counterparty_intake_token", {
    p_token_id: parsed.data.tokenId
  });

  if (error) {
    console.error("[Kyrqen] Intake-link revocation failed:", error.code);
    return json({ error: "The intake link could not be revoked." }, 500);
  }

  return json({ revoked: true });
}
