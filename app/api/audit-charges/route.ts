import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database.types";
import { CHARGE_CODES, type ChargeCode } from "@/lib/compliance/chargeLineItems";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  shipmentId: z.string().uuid(),
  quoteDocumentId: z.string().uuid(),
  invoiceDocumentId: z.string().uuid()
}).strict();

type ChargeItem = {
  code: ChargeCode;
  label: string;
  amount: number;
  currency: string | null;
  source_snippet: string | null;
};

type ChargeVariance = {
  code: ChargeCode;
  label: string;
  quoted_amount: number;
  invoiced_amount: number;
  variance_amount: number;
  direction: "overbilled" | "underbilled" | "matched";
  exceeds_one_unit: boolean;
};

const LABELS: Record<ChargeCode, string> = {
  base_ocean_freight: "Base ocean freight",
  baf_fuel_surcharge: "BAF / fuel surcharge",
  thc_terminal_handling: "THC / terminal handling",
  documentation_fee: "Documentation fee",
  detention_demurrage: "Detention / demurrage",
  total_amount: "Total amount"
};

const ALIASES: ReadonlyArray<{ code: ChargeCode; pattern: RegExp }> = [
  { code: "baf_fuel_surcharge", pattern: /\b(baf|bunker|fuel|fuel surcharge)\b/i },
  { code: "thc_terminal_handling", pattern: /\b(thc|terminal handling|terminal charge)\b/i },
  { code: "documentation_fee", pattern: /\b(documentation|document fee|doc fee|b\/?l fee)\b/i },
  { code: "detention_demurrage", pattern: /\b(detention|demurrage|per diem|storage)\b/i },
  { code: "base_ocean_freight", pattern: /\b(base ocean|ocean freight|basic freight|sea freight|freight charge)\b/i },
  { code: "total_amount", pattern: /\b(grand total|total amount|invoice total|total charges|amount due|total payable|total)\b/i }
];

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function sameOrigin(request: Request): boolean {
  if (request.headers.get("x-kyrqen-request") !== "1") return false;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function cleanText(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim().slice(0, 500)
    : null;
}

function sourceRole(data: Record<string, unknown>): string {
  return [
    data.document_role,
    data.document_subtype,
    data.source_document_type,
    data.record_type
  ].filter((item): item is string => typeof item === "string").join(" ").toLowerCase();
}

function isQuoteDocument(document: {
  document_type: string;
  file_name: string;
  extracted_data: unknown;
}): boolean {
  const data = asRecord(document.extracted_data) ?? {};
  return /quote|booking|rate confirmation|freight offer|booking confirmation/i.test(
    document.file_name + " " + sourceRole(data)
  );
}

function isInvoiceDocument(document: {
  document_type: string;
  file_name: string;
  extracted_data: unknown;
}): boolean {
  const data = asRecord(document.extracted_data) ?? {};
  return document.document_type === "commercial_invoice" ||
    /carrier invoice|final invoice|invoice|tax invoice/i.test(
      document.file_name + " " + sourceRole(data)
    );
}

function currencyFrom(data: Record<string, unknown>): string | null {
  const candidate = cleanText(data.currency) ?? cleanText(data.declared_currency);
  return candidate?.toUpperCase().match(/^[A-Z]{3}$/)?.[0] ?? null;
}

function chargeCodeFrom(value: unknown): ChargeCode | null {
  if (typeof value !== "string") return null;
  const normalized = value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const explicit = CHARGE_CODES.find((code) => code === normalized.replace(/ /g, "_"));
  if (explicit) return explicit;
  return ALIASES.find((item) => item.pattern.test(normalized))?.code ?? null;
}

function amountFrom(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Number(value.toFixed(2));
  }
  if (typeof value !== "string") return null;
  const normalized = value.replace(/,/g, "").replace(/[^0-9.-]/g, "");
  if (!normalized || normalized === "." || normalized === "-") return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? Number(parsed.toFixed(2)) : null;
}

function normalizeChargeItems(dataValue: unknown): ChargeItem[] {
  const data = asRecord(dataValue);
  if (!data) return [];
  const currency = currencyFrom(data);
  const result = new Map<ChargeCode, ChargeItem>();
  const arrays = [
    data.charge_line_items,
    data.charge_lines,
    data.line_items
  ];

  for (const arrayValue of arrays) {
    if (!Array.isArray(arrayValue)) continue;
    for (const entryValue of arrayValue) {
      const entry = asRecord(entryValue);
      if (!entry) continue;
      const code = chargeCodeFrom(entry.code ?? entry.key ?? entry.category ?? entry.description ?? entry.label ?? entry.name);
      if (!code) continue;
      const amount = amountFrom(entry.amount ?? entry.total ?? entry.value ?? entry.charge_amount);
      if (amount === null) continue;
      const lineCurrency = cleanText(entry.currency)?.toUpperCase().match(/^[A-Z]{3}$/)?.[0] ?? currency;
      result.set(code, {
        code,
        label: cleanText(entry.label) ?? cleanText(entry.description) ?? LABELS[code],
        amount,
        currency: lineCurrency,
        source_snippet: cleanText(entry.source_snippet) ?? cleanText(entry.description)
      });
    }
  }

  const charges = asRecord(data.charges);
  if (charges) {
    for (const [key, value] of Object.entries(charges)) {
      const code = chargeCodeFrom(key);
      if (!code || result.has(code)) continue;
      const entry = asRecord(value);
      const amount = amountFrom(entry?.amount ?? value);
      if (amount === null) continue;
      result.set(code, {
        code,
        label: cleanText(entry?.label) ?? LABELS[code],
        amount,
        currency: cleanText(entry?.currency)?.toUpperCase().match(/^[A-Z]{3}$/)?.[0] ?? currency,
        source_snippet: cleanText(entry?.source_snippet)
      });
    }
  }

  return CHARGE_CODES.flatMap((code) => {
    const item = result.get(code);
    return item ? [item] : [];
  });
}

function totalFor(items: ChargeItem[]): number | null {
  const explicit = items.find((item) => item.code === "total_amount");
  if (explicit) return explicit.amount;
  const components = items.filter((item) => item.code !== "total_amount");
  if (components.length === 0) return null;
  const cents = components.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
  return Number((cents / 100).toFixed(2));
}

function varianceRows(quoteItems: ChargeItem[], invoiceItems: ChargeItem[]): ChargeVariance[] {
  const quoteMap = new Map(quoteItems.map((item) => [item.code, item]));
  const invoiceMap = new Map(invoiceItems.map((item) => [item.code, item]));
  return CHARGE_CODES.flatMap((code) => {
    const quote = quoteMap.get(code);
    const invoice = invoiceMap.get(code);
    if (!quote || !invoice) return [];
    const varianceCents = Math.round(invoice.amount * 100) - Math.round(quote.amount * 100);
    const variance = Number((varianceCents / 100).toFixed(2));
    return [{
      code,
      label: LABELS[code],
      quoted_amount: quote.amount,
      invoiced_amount: invoice.amount,
      variance_amount: variance,
      direction: variance > 0 ? "overbilled" : variance < 0 ? "underbilled" : "matched",
      exceeds_one_unit: Math.abs(varianceCents) > 100
    }];
  });
}

function disputeEmail(input: {
  shipmentReference: string;
  carrier: string | null;
  currency: string;
  invoiceReference: string;
  findings: ChargeVariance[];
  totalVariance: number;
}): string {
  const subject = "Query on carrier invoice " + input.invoiceReference;
  const componentRows = input.findings
    .filter((item) => item.code !== "total_amount" && item.direction === "overbilled" && item.exceeds_one_unit)
    .map((item) =>
      item.label + ": quoted " + input.currency + " " + item.quoted_amount.toFixed(2) +
      ", invoiced " + input.currency + " " + item.invoiced_amount.toFixed(2) +
      ", difference " + input.currency + " " + item.variance_amount.toFixed(2)
    );
  const totalFinding = input.findings.find((item) =>
    item.code === "total_amount" && item.direction === "overbilled" && item.exceeds_one_unit
  );
  const rows = componentRows.length > 0
    ? componentRows
    : totalFinding
      ? ["Invoice total: quoted " + input.currency + " " + totalFinding.quoted_amount.toFixed(2) +
        ", invoiced " + input.currency + " " + totalFinding.invoiced_amount.toFixed(2) +
        ", difference " + input.currency + " " + totalFinding.variance_amount.toFixed(2)]
      : [];

  const greeting = input.carrier ? "Hello " + input.carrier + " billing team," : "Hello Billing Team,";
  const body = rows.length > 0
    ? [
        greeting,
        "",
        "We are checking the final carrier invoice for shipment " + input.shipmentReference + " (" + input.invoiceReference + ").",
        "The following lines are higher than the amounts shown on the rate quote or booking confirmation:",
        "",
        ...rows,
        "",
        "The total of the listed increases is " + input.currency + " " + input.totalVariance.toFixed(2) + ".",
        "Could you please check these lines and confirm the basis for the differences, or issue a corrected invoice if they were billed in error?",
        "",
        "Regards,"
      ].join("\n")
    : [
        greeting,
        "",
        "We compared the final carrier invoice " + input.invoiceReference + " against the available quote for shipment " + input.shipmentReference + ".",
        "No line item exceeded the one-unit review threshold in this comparison.",
        "Please confirm the invoice is final and that no additional charges remain to be billed.",
        "",
        "Regards,"
      ].join("\n");

  return "Subject: " + subject + "\n\n" + body;
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Request verification failed." }, 403);

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return json({ error: "A valid JSON request body is required." }, 400);
  }

  const parsed = RequestSchema.safeParse(input);
  if (!parsed.success) return json({ error: "Select a shipment, quote and final invoice." }, 400);
  if (parsed.data.quoteDocumentId === parsed.data.invoiceDocumentId) {
    return json({ error: "The quote and final invoice must be two different documents." }, 400);
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select("id, organization_id, reference, carrier")
    .eq("id", parsed.data.shipmentId)
    .maybeSingle();

  if (shipmentError || !shipment) return json({ error: "Shipment not found in an accessible workspace." }, 404);

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", shipment.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError || !membership) return json({ error: "Workspace membership could not be verified." }, 403);
  if (!["owner", "admin", "finance"].includes(membership.role)) {
    return json({ error: "Only workspace owners, admins or finance users can run a carrier charge audit." }, 403);
  }

  const { data: documents, error: documentsError } = await supabase
    .from("documents")
    .select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, extracted_data, file_name")
    .eq("organization_id", shipment.organization_id)
    .in("id", [parsed.data.quoteDocumentId, parsed.data.invoiceDocumentId]);

  if (documentsError) return json({ error: "The selected source documents could not be loaded." }, 500);
  if (!documents || documents.length !== 2) {
    return json({ error: "Both source documents must belong to this workspace." }, 409);
  }
  if (documents.some((document) => document.shipment_id !== null && document.shipment_id !== shipment.id)) {
    return json({ error: "A selected document is already linked to a different shipment." }, 409);
  }
  if (documents.some((document) =>
    document.extraction_review_status !== "approved" ||
    document.processing_status !== "processed" ||
    !document.extracted_data
  )) {
    return json({ error: "Both source documents must be processed and approved before the charge audit." }, 409);
  }

  const quoteDocument = documents.find((document) => document.id === parsed.data.quoteDocumentId);
  const invoiceDocument = documents.find((document) => document.id === parsed.data.invoiceDocumentId);
  if (!quoteDocument || !invoiceDocument) return json({ error: "The selected documents could not be matched." }, 404);
  if (!isQuoteDocument(quoteDocument)) {
    return json({ error: "The selected quote must be identifiable by a quote or booking label in its filename or recorded document role." }, 422);
  }
  if (!isInvoiceDocument(invoiceDocument)) {
    return json({ error: "The selected final invoice must be identified as a commercial invoice or carry an invoice label in its filename or recorded document role." }, 422);
  }

  const quoteData = asRecord(quoteDocument.extracted_data);
  const invoiceData = asRecord(invoiceDocument.extracted_data);
  if (!quoteData || !invoiceData) return json({ error: "The selected documents have no structured extraction data." }, 422);

  const quoteItems = normalizeChargeItems(quoteData);
  const invoiceItems = normalizeChargeItems(invoiceData);
  if (quoteItems.length === 0 || invoiceItems.length === 0) {
    return json({
      error: "Kyrqen could not find labelled carrier charge lines in both approved documents. Check that the quote and invoice contain readable charge descriptions and amounts, then reprocess the source documents."
    }, 422);
  }

  const quoteCurrency = quoteItems.find((item) => item.currency)?.currency ?? currencyFrom(quoteData);
  const invoiceCurrency = invoiceItems.find((item) => item.currency)?.currency ?? currencyFrom(invoiceData);
  if (!quoteCurrency || !invoiceCurrency) {
    return json({ error: "A three-letter currency code is missing from one of the source documents." }, 422);
  }
  if (quoteCurrency !== invoiceCurrency) {
    return json({ error: "The quote and invoice use different currencies. Convert neither automatically; confirm the contractual billing currency first." }, 422);
  }
  if ([...quoteItems, ...invoiceItems].some((item) => item.currency && item.currency !== quoteCurrency)) {
    return json({ error: "One or more charge lines use a different currency from the document. Resolve the source currency before comparing amounts." }, 422);
  }

  const quotedTotal = totalFor(quoteItems);
  const invoicedTotal = totalFor(invoiceItems);
  const variances = varianceRows(quoteItems, invoiceItems);
  const componentOverchargeCents = variances
    .filter((item) => item.code !== "total_amount" && item.direction === "overbilled" && item.exceeds_one_unit)
    .reduce((sum, item) => sum + Math.round(item.variance_amount * 100), 0);
  const totalOverchargeCents = variances.find((item) => item.code === "total_amount")?.direction === "overbilled" &&
      (variances.find((item) => item.code === "total_amount")?.exceeds_one_unit ?? false)
    ? Math.round((variances.find((item) => item.code === "total_amount")?.variance_amount ?? 0) * 100)
    : 0;
  const positiveOverchargeCents = componentOverchargeCents > 0 ? componentOverchargeCents : totalOverchargeCents;
  const positiveOverchargeTotal = Number((positiveOverchargeCents / 100).toFixed(2));
  const invoiceReference = cleanText(invoiceData.primary_reference_number)
    ?? cleanText(invoiceData.bill_of_lading_number)
    ?? invoiceDocument.file_name;
  const shipmentReference = shipment.reference ?? shipment.id;
  const emailDraft = disputeEmail({
    shipmentReference,
    carrier: shipment.carrier,
    currency: quoteCurrency,
    invoiceReference,
    findings: variances,
    totalVariance: positiveOverchargeTotal
  });

  const { data: auditId, error: auditError } = await supabase.rpc(
    "kyrqen_create_carrier_charge_audit",
    {
      p_shipment_id: shipment.id,
      p_quote_document_id: quoteDocument.id,
      p_invoice_document_id: invoiceDocument.id,
      p_currency: quoteCurrency,
      p_quoted_total: quotedTotal,
      p_invoiced_total: invoicedTotal,
      p_discrepancy_total: positiveOverchargeTotal,
      p_quoted_line_items: quoteItems as unknown as Json,
      p_invoiced_line_items: invoiceItems as unknown as Json,
      p_line_item_variances: variances as unknown as Json,
      p_findings: variances.filter((item) => item.exceeds_one_unit) as unknown as Json,
      p_dispute_email_draft: emailDraft
    }
  );

  if (auditError || !auditId) {
    console.error("[Kyrqen] Carrier charge audit could not be saved:", auditError?.code);
    return json({ error: "The comparison could not be saved. No documents were linked." }, 500);
  }

  return json({ error: "The charge comparison was calculated, but its audit record could not be saved." }, 500);
  }

  return json({
    success: true,
    auditId,
    status: "needs_review",
    currency: quoteCurrency,
    quotedTotal,
    invoicedTotal,
    overchargeTotal: positiveOverchargeTotal,
    threshold: 1,
    lineItemVariances: variances,
    disputeEmailDraft: emailDraft,
    sourceDocuments: {
      quote: { id: quoteDocument.id, fileName: quoteDocument.file_name },
      invoice: { id: invoiceDocument.id, fileName: invoiceDocument.file_name }
    }
  });
}
