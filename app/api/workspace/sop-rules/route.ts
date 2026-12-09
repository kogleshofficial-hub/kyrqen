import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dynamicTable } from "@/lib/supabase/dynamic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DOCUMENT_TYPES = [
  "bill_of_lading",
  "commercial_invoice",
  "packing_list",
  "consignment_note",
  "air_waybill",
  "certificate_of_origin",
  "customs_declaration",
  "delivery_order",
  "other"
] as const;

const FIELD_PATHS = new Set([
  "shipper",
  "consignee",
  "notify_party",
  "bill_of_lading_number",
  "booking_reference",
  "container_numbers",
  "gross_weight",
  "net_weight",
  "package_count",
  "cargo_description",
  "hs_codes",
  "document_specific_fields.marks_and_numbers",
  "document_specific_fields.purchase_order_number",
  "document_specific_fields.invoice_number",
  "document_specific_fields.country_of_origin"
]);

const RuleSchema = z.object({
  organizationId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  clientField: z.enum(["shipper", "consignee"]),
  clientValue: z.string().trim().min(2).max(200),
  ruleType: z.enum([
    "required_document_field",
    "document_field_contains",
    "document_type_required",
    "weight_variance_max_percent"
  ]),
  targetDocumentType: z.enum(DOCUMENT_TYPES).nullable().optional(),
  targetField: z.string().trim().max(120).nullable().optional(),
  expectedText: z.string().trim().min(1).max(200).nullable().optional(),
  maxVariancePct: z.number().min(0.01).max(25).nullable().optional(),
  severity: z.enum(["blocking", "warning"])
}).strict();

const DeleteSchema = z.object({
  organizationId: z.string().uuid(),
  ruleId: z.string().uuid()
}).strict();

const MANAGER_ROLES = new Set(["owner", "admin", "ops"]);

async function authorize(organizationId: string) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return { response: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };

  const { data: membership, error } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (error || !membership) {
    return { response: NextResponse.json({ error: "Workspace not found or unavailable." }, { status: 404 }) };
  }
  if (!MANAGER_ROLES.has(String(membership.role))) {
    return { response: NextResponse.json({ error: "Owner, admin or operations access is required to manage client SOP rules." }, { status: 403 }) };
  }

  return { userId: authData.user.id };
}

export async function POST(request: Request) {
  const parsed = RuleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "The SOP rule details are invalid." }, { status: 400 });

  const input = parsed.data;
  const auth = await authorize(input.organizationId);
  if ("response" in auth) return auth.response;

  if (input.ruleType === "weight_variance_max_percent") {
    if (typeof input.maxVariancePct !== "number") {
      return NextResponse.json({ error: "Enter a maximum weight variance percentage." }, { status: 400 });
    }
  } else {
    if (!input.targetDocumentType) {
      return NextResponse.json({ error: "Select the document type this rule applies to." }, { status: 400 });
    }
    if (input.ruleType === "required_document_field" || input.ruleType === "document_field_contains") {
      if (!input.targetField || !FIELD_PATHS.has(input.targetField)) {
        return NextResponse.json({ error: "Select a supported document field." }, { status: 400 });
      }
    }
    if (input.ruleType === "document_field_contains" && !input.expectedText?.trim()) {
      return NextResponse.json({ error: "Enter the text that must appear in the field." }, { status: 400 });
    }
  }

  const admin = createAdminClient();
  const { data, error } = await dynamicTable(admin, "organization_sop_rules").insert({
    organization_id: input.organizationId,
    name: input.name,
    client_field: input.clientField,
    client_value: input.clientValue,
    rule_type: input.ruleType,
    target_document_type: input.ruleType === "weight_variance_max_percent" ? null : input.targetDocumentType,
    target_field: ["required_document_field", "document_field_contains"].includes(input.ruleType) ? input.targetField : null,
    expected_text: input.ruleType === "document_field_contains" ? input.expectedText : null,
    max_variance_pct: input.ruleType === "weight_variance_max_percent" ? input.maxVariancePct : null,
    severity: input.severity,
    created_by: auth.userId
  }).select("id").single();

  const createdRule = data as { id: string } | null;
  if (error || !createdRule?.id) {
    return NextResponse.json({ error: "The SOP rule could not be saved. Apply the SOP rules database migration first." }, { status: 500 });
  }

  return NextResponse.json({ created: true, ruleId: createdRule.id }, {
    headers: { "Cache-Control": "private, no-store" }
  });
}

export async function DELETE(request: Request) {
  const parsed = DeleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "The SOP rule delete request is invalid." }, { status: 400 });

  const auth = await authorize(parsed.data.organizationId);
  if ("response" in auth) return auth.response;

  const admin = createAdminClient();
  const { data, error } = await dynamicTable(admin, "organization_sop_rules")
    .delete()
    .eq("organization_id", parsed.data.organizationId)
    .eq("id", parsed.data.ruleId)
    .select("id");

  const deletedRules = Array.isArray(data) ? data as Array<{ id: string }> : [];
  if (error) return NextResponse.json({ error: "The SOP rule could not be deleted." }, { status: 500 });
  if (deletedRules.length === 0) return NextResponse.json({ error: "The SOP rule was not found." }, { status: 404 });

  return NextResponse.json({ deleted: true }, {
    headers: { "Cache-Control": "private, no-store" }
  });
}
