import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { encryptWebhookSecret } from "@/lib/security/webhookSecrets";
import { resolvePublicHttpsWebhook } from "@/lib/security/signedWebhookDelivery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ManagerRoles = new Set(["owner","admin","org_admin"]);
const CreateSchema = z.object({
  organizationId: z.string().uuid(),
  endpointUrl: z.string().url().max(2000),
  description: z.string().trim().max(120).default("")
}).strict();
const OrganizationSchema = z.object({ organizationId: z.string().uuid() }).strict();
const EndpointSchema = z.object({
  organizationId: z.string().uuid(),
  endpointId: z.string().uuid()
}).strict();
const ToggleSchema = EndpointSchema.extend({ enabled: z.boolean() }).strict();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

async function getManager(organizationId: string) {
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return { response: json({ error: "Authentication required." }, 401) as Response };
  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (membershipError) return { response: json({ error: "Workspace permissions could not be verified." }, 500) as Response };
  if (!membership || !ManagerRoles.has(String(membership.role))) {
    return { response: json({ error: "Only workspace owners and administrators can manage webhooks." }, 403) as Response };
  }
  return { supabase, user: auth.user };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = OrganizationSchema.safeParse({ organizationId: url.searchParams.get("organizationId") });
  if (!parsed.success) return json({ error: "Workspace identifier is required." }, 400);
  const context = await getManager(parsed.data.organizationId);
  if ("response" in context) return context.response;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("organization_webhook_endpoints")
    .select("id,organization_id,endpoint_url,description,event_types,enabled,created_at,last_success_at,last_failure_at")
    .eq("organization_id", parsed.data.organizationId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[Kyrqen] Webhook endpoint listing failed:", error.code);
    return json({ error: "Webhook endpoints could not be loaded." }, 500);
  }
  return json({ endpoints: data ?? [] });
}

export async function POST(request: Request) {
  const raw = await request.json().catch(() => null);
  const parsed = CreateSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "Provide a workspace and a valid HTTPS endpoint URL." }, 400);

  const context = await getManager(parsed.data.organizationId);
  if ("response" in context) return context.response;

  if (!process.env.KYRQEN_WEBHOOK_ENCRYPTION_KEY?.trim()) {
    return json({ error: "Webhook secret encryption is not configured for this deployment." }, 503);
  }

  let target: Awaited<ReturnType<typeof resolvePublicHttpsWebhook>>;
  try {
    target = await resolvePublicHttpsWebhook(parsed.data.endpointUrl);
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : "The webhook destination is not allowed."
    }, 400);
  }

  const secret = "whsec_" + randomBytes(32).toString("base64url");
  let encrypted: ReturnType<typeof encryptWebhookSecret>;
  try {
    encrypted = encryptWebhookSecret(secret);
  } catch {
    return json({ error: "Webhook secret encryption is unavailable." }, 503);
  }

  const admin = createAdminClient();
  const { data: endpoint, error } = await admin
    .from("organization_webhook_endpoints")
    .insert({
      organization_id: parsed.data.organizationId,
      endpoint_url: target.url.toString(),
      description: parsed.data.description,
      encrypted_secret: encrypted.ciphertext,
      secret_iv: encrypted.iv,
      secret_auth_tag: encrypted.authTag,
      event_types: ["shipment.approved"],
      enabled: true,
      created_by: context.user.id
    })
    .select("id,organization_id,endpoint_url,description,event_types,enabled,created_at")
    .single();

  if (error || !endpoint) {
    console.error("[Kyrqen] Webhook endpoint creation failed:", error?.code ?? "no_endpoint");
    return json({ error: "The webhook endpoint could not be saved." }, 500);
  }

  await context.supabase.from("audit_logs").insert({
    organization_id: parsed.data.organizationId,
    actor_id: context.user.id,
    action: "organization.webhook_created",
    entity_type: "organization_webhook_endpoint",
    entity_id: endpoint.id,
    metadata: { endpoint_url: endpoint.endpoint_url, event_types: endpoint.event_types }
  });

  return json({
    success: true,
    endpoint,
    signing_secret: secret,
    secret_displayed_once: true,
    signature_format: "X-Kyrqen-Signature: t=<unix>,v1=<hex-hmac-sha256>"
  }, 201);
}

export async function PATCH(request: Request) {
  const raw = await request.json().catch(() => null);
  const parsed = ToggleSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "The endpoint identifier or enabled value is invalid." }, 400);

  const context = await getManager(parsed.data.organizationId);
  if ("response" in context) return context.response;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("organization_webhook_endpoints")
    .update({ enabled: parsed.data.enabled, updated_at: new Date().toISOString() })
    .eq("organization_id", parsed.data.organizationId)
    .eq("id", parsed.data.endpointId)
    .select("id,enabled")
    .maybeSingle();

  if (error || !data) return json({ error: "The webhook endpoint could not be updated." }, 404);
  await context.supabase.from("audit_logs").insert({
    organization_id: parsed.data.organizationId,
    actor_id: context.user.id,
    action: "organization.webhook_toggled",
    entity_type: "organization_webhook_endpoint",
    entity_id: data.id,
    metadata: { enabled: data.enabled }
  });
  return json({ success: true, endpoint: data });
}

export async function DELETE(request: Request) {
  const raw = await request.json().catch(() => null);
  const parsed = EndpointSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "The workspace and endpoint identifiers are invalid." }, 400);

  const context = await getManager(parsed.data.organizationId);
  if ("response" in context) return context.response;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("organization_webhook_endpoints")
    .delete()
    .eq("organization_id", parsed.data.organizationId)
    .eq("id", parsed.data.endpointId)
    .select("id")
    .maybeSingle();

  if (error || !data) return json({ error: "The webhook endpoint could not be removed." }, 404);
  await context.supabase.from("audit_logs").insert({
    organization_id: parsed.data.organizationId,
    actor_id: context.user.id,
    action: "organization.webhook_deleted",
    entity_type: "organization_webhook_endpoint",
    entity_id: data.id,
    metadata: {}
  });
  return json({ success: true });
}
