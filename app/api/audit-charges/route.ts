import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const ChargeCodeSchema = z.enum([
  "base_ocean_freight",
  "baf_fuel_surcharge",
  "thc_terminal_handling",
  "documentation_fee",
  "detention_demurrage",
  "total_amount"
]);

const RequestSchema = z.object({
  organization_id: z.string().uuid(),
  shipment_id: z.string().uuid().nullable().optional(),
  quote_document_id: z.string().uuid().nullable().optional(),
  invoice_document_id: z.string().uuid().nullable().optional(),
  currency: z.string().regex(/^[A-Za-z]{3}$/),
  line_items: z.array(z.object({
    charge_code: ChargeCodeSchema,
    quoted_amount: z.number().finite().min(0).max(999999999),
    invoiced_amount: z.number().finite().min(0).max(999999999)
  }).strict()).min(1).max(6)
}).strict().superRefine((value, context) => {
  const codes = value.line_items.map((item) => item.charge_code);
  if (new Set(codes).size !== codes.length) {
    context.addIssue({
      code: "custom",
      path: ["line_items"],
      message: "Each charge code may appear only once."
    });
  }
});

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "code"
  }).format(amount);
}

function makeDisputeDraft(
  reference: string | null,
  currency: string,
  items: Array<{ charge_code: string; quoted_amount: number; invoiced_amount: number }>
) {
  const overcharges = items.filter((item) =>
    item.charge_code !== "total_amount" &&
    item.invoiced_amount - item.quoted_amount > 1
  );
  const subjectRef = reference ? " for shipment " + reference : "";
  const lines = overcharges.map((item) => {
    const difference = item.invoiced_amount - item.quoted_amount;
    return "- " + item.charge_code.replaceAll("_", " ") +
      ": quoted " + formatMoney(item.quoted_amount, currency) +
      ", invoiced " + formatMoney(item.invoiced_amount, currency) +
      ", variance " + formatMoney(difference, currency);
  });

  return [
    "Subject: Request for review of freight invoice variance" + subjectRef,
    "",
    "Dear Billing Team,",
    "",
    "We are reconciling the final freight invoice against the agreed quotation" + subjectRef +
      " and identified the following line-item differences greater than " + formatMoney(1, currency) + ":",
    "",
    ...lines,
    "",
    "Please review the supporting quotation and invoice, confirm the basis for these charges, and issue a corrected invoice or supporting explanation where appropriate.",
    "",
    "Thank you,",
    "Freight Operations"
  ].join("\n");
}

export async function POST(request: Request) {
  if (request.headers.get("x-kyrqen-request") !== "1") {
    return json({ error: "Request verification failed." }, 403);
  }

  const origin = request.headers.get("origin");
  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL;
  if (origin && configuredOrigin) {
    try {
      if (new URL(origin).origin !== new URL(configuredOrigin).origin) {
        return json({ error: "Cross-origin requests are not accepted." }, 403);
      }
    } catch {
      return json({ error: "Invalid request origin." }, 403);
    }
  }

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 32 * 1024) return json({ error: "Audit request is too large." }, 413);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: "Expected a valid JSON request." }, 400);
  }
  const parsed = RequestSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message ?? "Invalid audit data." }, 400);
  }

  const input = parsed.data;
  const organizationId = input.organization_id.toLowerCase();
  const currency = input.currency.toUpperCase();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError) return json({ error: "Unable to verify finance permissions." }, 500);
  if (!membership || !["owner", "admin", "finance"].includes(membership.role)) {
    return json({ error: "Only workspace owners, admins or finance members can create charge audits." }, 403);
  }

  const linkedDocumentIds = [...new Set(
    [input.quote_document_id, input.invoice_document_id].filter((id): id is string => Boolean(id))
  )];
  if (linkedDocumentIds.length > 0) {
    const { data: linkedDocuments, error } = await supabase
      .from("documents")
      .select("id, document_type")
      .eq("organization_id", organizationId)
      .in("id", linkedDocumentIds);
    if (error) return json({ error: "Unable to verify the source documents." }, 500);
    if ((linkedDocuments ?? []).length !== linkedDocumentIds.length) {
      return json({ error: "A source document does not belong to this workspace." }, 404);
    }
    if (input.invoice_document_id) {
      const invoiceDocument = (linkedDocuments ?? []).find((document) => document.id === input.invoice_document_id);
      if (invoiceDocument?.document_type !== "commercial_invoice") {
        return json({ error: "The final invoice source must be a commercial invoice document." }, 422);
      }
    }
  }

  if (input.shipment_id) {
    const { data: shipment, error } = await supabase
      .from("shipments")
      .select("reference")
      .eq("organization_id", organizationId)
      .eq("id", input.shipment_id)
      .maybeSingle();
    if (error) return json({ error: "Unable to verify the shipment." }, 500);
    if (!shipment) return json({ error: "The selected shipment does not belong to this workspace." }, 404);
  }

  const detailItems = input.line_items.filter((item) => item.charge_code !== "total_amount");
  const suppliedTotal = input.line_items.find((item) => item.charge_code === "total_amount");
  const quotedDetailTotal = detailItems.reduce((sum, item) => sum + item.quoted_amount, 0);
  const invoicedDetailTotal = detailItems.reduce((sum, item) => sum + item.invoiced_amount, 0);

  const totalItem = suppliedTotal ?? (detailItems.length > 0 ? {
    charge_code: "total_amount" as const,
    quoted_amount: Number(quotedDetailTotal.toFixed(2)),
    invoiced_amount: Number(invoicedDetailTotal.toFixed(2))
  } : null);

  const completeItems = totalItem
    ? [...detailItems, totalItem]
    : input.line_items;

  const findings = completeItems.map((item) => ({
    charge_code: item.charge_code,
    quoted_amount: Number(item.quoted_amount.toFixed(2)),
    invoiced_amount: Number(item.invoiced_amount.toFixed(2)),
    variance_amount: Number((item.invoiced_amount - item.quoted_amount).toFixed(2)),
    requires_review: Math.abs(item.invoiced_amount - item.quoted_amount) > 1
  }));

  const totalForDecision = totalItem ?? completeItems[0];
  const discrepancyTotal = Number(
    (detailItems.length > 0
      ? detailItems.reduce((sum, item) => sum + Math.abs(item.invoiced_amount - item.quoted_amount), 0)
      : Math.abs(totalForDecision.invoiced_amount - totalForDecision.quoted_amount)
    ).toFixed(2)
  );
  const overchargeExists = detailItems.some((item) => item.invoiced_amount - item.quoted_amount > 1)
    || (!detailItems.length && totalForDecision.invoiced_amount - totalForDecision.quoted_amount > 1);

  let shipmentReference: string | null = null;
  if (input.shipment_id) {
    const { data } = await supabase
      .from("shipments")
      .select("reference")
      .eq("organization_id", organizationId)
      .eq("id", input.shipment_id)
      .maybeSingle();
    shipmentReference = data?.reference ?? null;
  }

  const disputeEmailDraft = overchargeExists
    ? makeDisputeDraft(shipmentReference, currency, completeItems)
    : null;

  const rpcArgs: {
    p_organization_id: string;
    p_currency: string;
    p_line_items: Json;
    p_dispute_email_draft?: string;
    p_shipment_id?: string;
    p_quote_document_id?: string;
    p_invoice_document_id?: string;
  } = {
    p_organization_id: organizationId,
    p_currency: currency,
    p_line_items: findings as unknown as Json
  };
  if (disputeEmailDraft) rpcArgs.p_dispute_email_draft = disputeEmailDraft;
  if (input.shipment_id) rpcArgs.p_shipment_id = input.shipment_id;
  if (input.quote_document_id) rpcArgs.p_quote_document_id = input.quote_document_id;
  if (input.invoice_document_id) rpcArgs.p_invoice_document_id = input.invoice_document_id;

  const { data: auditId, error: auditError } = await supabase.rpc("create_invoice_charge_audit", rpcArgs);

  if (auditError || !auditId) {
    console.error("[Kyrqen] Charge audit could not be saved:", auditError?.code ?? "no_id");
    return json({ error: "The charge audit could not be saved. Refresh and try again." }, 500);
  }

  const quotedTotal = totalItem?.quoted_amount ?? quotedDetailTotal;
  const invoicedTotal = totalItem?.invoiced_amount ?? invoicedDetailTotal;

  return json({
    success: true,
    audit_id: auditId,
    status: findings.some((item) => item.requires_review) ? "needs_review" : "matched",
    currency,
    quoted_total: Number(quotedTotal.toFixed(2)),
    invoiced_total: Number(invoicedTotal.toFixed(2)),
    discrepancy_total: discrepancyTotal,
    line_items: findings,
    dispute_email_draft: disputeEmailDraft,
    note: "A variance is flagged when its absolute value is greater than 1.00 currency unit. Review the source invoice before disputing a charge."
  });
}
