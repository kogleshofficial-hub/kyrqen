import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractInvoicePair } from "@/lib/freight/extraction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BUCKET = "shipment-documents";
const MAX_PDF_BYTES = 2 * 1024 * 1024;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function isPdf(buffer: Buffer) {
  return buffer.subarray(0, 1024).includes(Buffer.from("%PDF-"));
}

function safeName(name: string) {
  return name.split(/[\\/]/).pop()?.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100) || "freight.pdf";
}

function normalizeLabel(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

type Finding = {
  type: string;
  severity: "review" | "warning";
  title: string;
  detail: string;
  amount: number | null;
};

async function saveSource(admin: ReturnType<typeof createAdminClient>, organizationId: string, userId: string, file: File, documentType: "other" | "commercial_invoice") {
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!file.name.toLowerCase().endsWith(".pdf") || bytes.length !== file.size || !isPdf(bytes)) {
    throw new Error("Both source files must be valid PDF documents.");
  }
  if (bytes.length < 1 || bytes.length > MAX_PDF_BYTES) throw new Error("Each comparison PDF must be no larger than 2 MB so the two-file request stays within the deployment request limit.");

  const id = randomUUID();
  const fileName = safeName(file.name);
  const storagePath = organizationId + "/" + id + "/" + fileName;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { error: uploadError } = await admin.storage.from(BUCKET).upload(storagePath, bytes, {
    contentType: "application/pdf", cacheControl: "3600", upsert: false
  });
  if (uploadError) throw new Error("The private document store rejected a comparison PDF.");

  const { error: insertError } = await admin.from("documents").insert({
    id,
    organization_id: organizationId,
    document_type: documentType,
    processing_status: "processing",
    file_name: fileName,
    content_type: "application/pdf",
    file_size: bytes.length,
    sha256,
    storage_path: storagePath,
    uploaded_by: userId
  });
  if (insertError) {
    await admin.storage.from(BUCKET).remove([storagePath]);
    throw new Error("The source PDF could not be registered.");
  }
  return { id, bytes, fileName };
}

export async function POST(request: Request) {
  const admin = (() => { try { return createAdminClient(); } catch { return null; } })();
  const savedIds: string[] = [];
  try {
    if (request.headers.get("x-kyrqen-request") !== "1") return json({ error: "Request verification failed." }, 403);
    if (!admin) return json({ error: "Server-side Supabase credentials are not configured." }, 503);
    const supabase = await createClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return json({ error: "Authentication required." }, 401);

    const form = await request.formData();
    const input = z.object({
      organizationId: z.string().uuid(),
      shipmentId: z.string().uuid().optional()
    }).safeParse({
      organizationId: form.get("organizationId"),
      shipmentId: form.get("shipmentId") || undefined
    });
    if (!input.success) return json({ error: "A valid organizationId is required." }, 400);
    const quoteFile = form.get("quoteFile");
    const invoiceFile = form.get("invoiceFile");
    if (!(quoteFile instanceof File) || !(invoiceFile instanceof File)) return json({ error: "Upload both the original quote and final invoice PDFs." }, 400);
    if (quoteFile.size + invoiceFile.size > 4 * 1024 * 1024) return json({ error: "The combined PDF request must be 4 MB or smaller." }, 413);

    const { data: membership } = await supabase.from("organization_members").select("role")
      .eq("organization_id", input.data.organizationId).eq("user_id", auth.user.id).maybeSingle();
    if (!membership || !["owner", "admin", "finance"].includes(membership.role)) return json({ error: "Invoice audits require owner, admin or finance access." }, 403);

    if (input.data.shipmentId) {
      const { data: shipment } = await admin.from("shipments").select("id")
        .eq("id", input.data.shipmentId).eq("organization_id", input.data.organizationId).maybeSingle();
      if (!shipment) return json({ error: "The selected shipment does not belong to this workspace." }, 404);
    }

    const quote = await saveSource(admin, input.data.organizationId, auth.user.id, quoteFile, "other");
    savedIds.push(quote.id);
    const invoice = await saveSource(admin, input.data.organizationId, auth.user.id, invoiceFile, "commercial_invoice");
    savedIds.push(invoice.id);

    const extracted = await extractInvoicePair(quote.bytes, quote.fileName, invoice.bytes, invoice.fileName);
    const currency = extracted.currency?.trim().toUpperCase() ?? null;
    const findings: Finding[] = [];

    if (currency && !/^[A-Z]{3}$/.test(currency)) {
      findings.push({ type: "currency_unusual", severity: "warning", title: "Check currency", detail: "The detected currency is not a valid three-letter ISO code.", amount: null });
    }
    if (extracted.quote_total !== null && extracted.invoice_total !== null && currency) {
      const delta = Math.round((extracted.invoice_total - extracted.quote_total) * 100) / 100;
      if (delta > 0.01) findings.push({
        type: "total_increase", severity: "review", title: "Final invoice exceeds the quoted total",
        detail: "The extracted final invoice is higher than the extracted quote. Confirm the scope, taxes, duties and agreed amendments before disputing.",
        amount: delta
      });
      else if (delta < -0.01) findings.push({
        type: "total_decrease", severity: "warning", title: "Final invoice is below the quoted total",
        detail: "The final invoice is lower than the quote; confirm whether any quoted services were omitted.",
        amount: delta
      });
    }

    if (extracted.quote_gross_weight !== null && extracted.invoice_gross_weight !== null) {
      if (Math.abs(extracted.quote_gross_weight - extracted.invoice_gross_weight) > 0.001) {
        findings.push({
          type: "weight_mismatch", severity: "review", title: "Gross weight differs between source documents",
          detail: "Quote weight: " + extracted.quote_gross_weight + " " + (extracted.weight_unit ?? "unit not stated") + "; invoice weight: " + extracted.invoice_gross_weight + " " + (extracted.weight_unit ?? "unit not stated") + ". Verify the billable-weight basis.",
          amount: null
        });
      }
    }

    const quoteLines = extracted.quote_lines;
    const invoiceLines = extracted.invoice_lines;
    const seen = new Set<string>();
    for (const line of invoiceLines) {
      const key = normalizeLabel((line.code ?? "") + " " + line.description);
      if (key && seen.has(key)) {
        findings.push({
          type: "possible_duplicate_charge", severity: "review", title: "Possible duplicate invoice charge",
          detail: "The invoice contains repeated charge descriptions for: " + line.description + ". Confirm whether the lines represent distinct services.",
          amount: line.amount
        });
      }
      seen.add(key);

      const match = quoteLines.find((quoted) =>
        (line.code && quoted.code && line.code.toLowerCase() === quoted.code.toLowerCase()) ||
        normalizeLabel(quoted.description) === normalizeLabel(line.description)
      );
      if (!match) {
        findings.push({
          type: "unquoted_charge", severity: "review", title: "Charge not clearly matched to the quote",
          detail: "Invoice line '" + line.description + "' has no exact description or code match in the quote. It may be legitimate, but requires supporting approval.",
          amount: line.amount
        });
      } else if (line.amount !== null && match.amount !== null && line.amount - match.amount > 0.01) {
        findings.push({
          type: "line_amount_increase", severity: "review", title: "Matched charge is higher than quoted",
          detail: "'" + line.description + "' is " + (line.amount - match.amount).toFixed(2) + " higher in the invoice, in " + (currency ?? "an unconfirmed currency") + ". Verify units, quantities and contract terms.",
          amount: Math.round((line.amount - match.amount) * 100) / 100
        });
      }
    }

    if (extracted.notes.length) findings.push({
      type: "document_notes", severity: "warning", title: "Extraction notes",
      detail: extracted.notes.join(" "),
      amount: null
    });

    const draftLines = findings.map((finding) => "- " + finding.title + ": " + finding.detail);
    const discrepancy = extracted.quote_total !== null && extracted.invoice_total !== null && currency
      ? Math.max(0, Math.round((extracted.invoice_total - extracted.quote_total) * 100) / 100)
      : null;
    const disputeDraft = [
      "Subject: Request for itemised clarification of freight invoice",
      "",
      "Hello,",
      "",
      "We are reconciling your final invoice against the original quote and shipment documents. Could you please review the points below and provide the supporting rate schedule, service evidence and any approved amendments?",
      "",
      ...(draftLines.length ? draftLines : ["Our automated comparison did not identify a clear discrepancy, but we would appreciate confirmation of the billed amounts."]),
      "",
      "Please confirm whether any additional services or rate changes were approved before the invoice was issued.",
      "",
      "We have not treated automated extraction as a final determination. Our team will verify the source documents and contract terms before submitting any dispute.",
      "",
      "Regards,",
      "Freight Operations Team"
    ].join("\n");

    await admin.from("documents").update({
      processing_status: "needs_review",
      extracted_data: { source_role: "original_quote", currency, total: extracted.quote_total, lines: extracted.quote_lines }
    }).eq("id", quote.id);
    await admin.from("documents").update({
      processing_status: "needs_review",
      extracted_data: { source_role: "final_invoice", currency, total: extracted.invoice_total, lines: extracted.invoice_lines }
    }).eq("id", invoice.id);

    const { data: audit, error: auditError } = await admin.from("invoice_audits").insert({
      organization_id: input.data.organizationId,
      shipment_id: input.data.shipmentId ?? null,
      quote_document_id: quote.id,
      invoice_document_id: invoice.id,
      status: "needs_review",
      currency,
      quoted_total: extracted.quote_total,
      invoiced_total: extracted.invoice_total,
      discrepancy_total: discrepancy,
      findings,
      dispute_email_draft: disputeDraft,
      created_by: auth.user.id
    }).select("id").single();
    if (auditError || !audit) throw new Error("The comparison was completed but its audit record could not be saved.");

    await admin.from("audit_logs").insert({
      organization_id: input.data.organizationId,
      actor_id: auth.user.id,
      action: "freight_invoice_audit_created",
      entity_type: "invoice_audit",
      entity_id: audit.id,
      metadata: { finding_count: findings.length, currency, discrepancy_total: discrepancy }
    });

    return json({
      success: true,
      auditId: audit.id,
      currency,
      quotedTotal: extracted.quote_total,
      invoicedTotal: extracted.invoice_total,
      discrepancyTotal: discrepancy,
      findings,
      disputeEmailDraft: disputeDraft,
      requiresHumanReview: true
    });
  } catch (error) {
    if (admin) {
      for (const id of savedIds) {
        await admin.from("documents").update({
          processing_status: "failed",
          processing_error: "Invoice comparison failed. An authorized finance user can review the retained source file."
        }).eq("id", id);
      }
    }
    console.error("[Kyrqen] Invoice audit failed:", error instanceof Error ? error.message : "unknown");
    return json({ error: error instanceof Error ? error.message : "Invoice audit failed." }, 500);
  }
}
