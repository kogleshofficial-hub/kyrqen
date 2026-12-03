import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dynamicTable } from "@/lib/supabase/dynamic";
import { createWebhookSecret, encryptWebhookSecret } from "@/lib/integrations/webhook-secrets";
import { resolvePublicHttpsEndpoint } from "@/lib/integrations/webhook-endpoint";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ManageRoles = new Set(["owner", "admin", "org_admin"]);
const CreateSchema = z.object({
  organizationId: z.string().uuid(),
  endpointUrl: z.string().url().max(2000),
  description: z.string().trim().max(160).optional().default("")
}).strict();
const UpdateSchema = z.object({
  organizationId: z.string().uuid(),
  endpointId: z.string().uuid(),
  enabled: z.boolean()
}).strict();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" }
  });
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!origin || !appUrl) return true;
  try {
    return new URL(origin).origin === new URL(appUrl).origin;
  } catch {
    return false;
  }
}

async function authorizeWorkspace(organizationId: string, userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("organization_members")
    .select("role").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle();
  if (error || !data || !ManageRoles.has(String(data.role))) return false;
  return true;
}

export async function GET() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const { data: organizations, error: organizationsError } = await supabase
    .from("organizations").select("id, name, slug").order("created_at", { ascending: true });
  if (organizationsError) return json({ error: "Workspace access could not be loaded." }, 500);
  const ids = (organizations ?? []).map((organization) => organization.id);
  if (!ids.length) return json({ organizations: [], endpoints: [] });

  const admin = createAdminClient();
  const result = await dynamicTable(admin, "organization_webhook_endpoints")
    .select("id, organization_id, endpoint_url, description, event_types, enabled, created_at, updated_at, last_success_at, last_failure_at")
    .in("organization_id", ids)
    .order("created_at", { ascending: false })
    .limit(200);
  if (result.error) return json({ error: "Webhook endpoints could not be loaded." }, 500);
  return json({ organizations: organizations ?? [], endpoints: Array.isArray(result.data) ? result.data : [] });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Cross-origin requests are not accepted." }, 403);
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const parsed = CreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Webhook configuration is invalid.", details: parsed.error.flatten() }, 400);
  if (!await authorizeWorkspace(parsed.data.organizationId, authData.user.id)) {
    return json({ error: "Only workspace owners and administrators can manage webhook endpoints." }, 403);
  }

  let resolved: Awaited<ReturnType<typeof resolvePublicHttpsEndpoint>>;
  try {
    resolved = await resolvePublicHttpsEndpoint(parsed.data.endpointUrl);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Webhook URL is not allowed." }, 400);
  }

  const admin = createAdminClient();
  const countResult = await dynamicTable(admin, "organization_webhook_endpoints")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", parsed.data.organizationId);
  if (countResult.error) return json({ error: "Webhook endpoint limit could not be checked." }, 500);
  if ((countResult.count ?? 0) >= 20) return json({ error: "A workspace can configure at most 20 webhook endpoints." }, 409);

  const secret = createWebhookSecret();
  let encrypted;
  try {
    encrypted = encryptWebhookSecret(secret);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Webhook secret encryption is not configured." }, 503);
  }

  const inserted = await dynamicTable(admin, "organization_webhook_endpoints").insert({
    organization_id: parsed.data.organizationId,
    endpoint_url: resolved.url.toString(),
    description: parsed.data.description,
    ...encrypted,
    event_types: ["shipment.approved"],
    enabled: true,
    created_by: authData.user.id
  }).select("id, organization_id, endpoint_url, description, event_types, enabled, created_at").single();

  if (inserted.error || !inserted.data) return json({ error: "Webhook endpoint could not be saved." }, 500);
  return json({
    endpoint: inserted.data,
    signing_secret: secret,
    secret_notice: "Copy this signing secret now. It is shown only once and cannot be retrieved later."
  }, 201);
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Cross-origin requests are not accepted." }, 403);
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const parsed = UpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Webhook endpoint update is invalid." }, 400);
  if (!await authorizeWorkspace(parsed.data.organizationId, authData.user.id)) {
    return json({ error: "Only workspace owners and administrators can manage webhook endpoints." }, 403);
  }

  const admin = createAdminClient();
  const result = await dynamicTable(admin, "organization_webhook_endpoints")
    .update({ enabled: parsed.data.enabled, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.endpointId)
    .eq("organization_id", parsed.data.organizationId)
    .select("id, organization_id, endpoint_url, description, event_types, enabled, updated_at")
    .maybeSingle();
  if (result.error || !result.data) return json({ error: "Webhook endpoint could not be updated." }, 404);
  return json({ endpoint: result.data });
}
