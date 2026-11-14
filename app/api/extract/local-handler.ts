import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { extractFreightPdfLocally } from "@/lib/freight/local-extraction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const BUCKET = "shipment-documents";
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_UPLOADS_PER_MINUTE = 5;
const ALLOWED_ROLES = ["owner", "admin", "ops"] as const;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

function isPdf(buffer: Buffer) {
  return buffer.subarray(0, 1024).includes(Buffer.from("%PDF-"));
}

function safeFileName(name: string) {
  return (name.split(/[\\/]/).pop() ?? "shipment.pdf")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 100) || "shipment.pdf";
}

export async function POST(request: Request) {
  let documentId: string | null = null;

  try {
    if (request.headers.get("x-kyrqen-request") !== "1") {
      return json({ error: "Request verification failed." }, 403);
    }

    const origin = request.headers.get("origin");
    if (origin) {
      try {
        if (new URL(origin).origin !== new URL(request.url).origin) {
          return json({ error: "Cross-origin upload requests are not accepted." }, 403);
        }
      } catch {
        return json({ error: "The request origin is invalid." }, 400);
      }
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (contentLength > MAX_FILE_BYTES + 64 * 1024) {
      return json({ error: "The request is too large. Maximum PDF size is 4 MB." }, 413);
    }
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
      return json({ error: "Expected multipart/form-data." }, 415);
    }

    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return json({ error: "Invalid multipart request." }, 400);
    }

    const organizationResult = z.string().uuid().safeParse(formData.get("organizationId"));
    const fileValue = formData.get("file");
    if (!organizationResult.success) return json({ error: "A valid organizationId is required." }, 400);
    if (!(fileValue instanceof File)) return json({ error: "A PDF file is required." }, 400);

    const organizationId = organizationResult.data.toLowerCase();
    const file = fileValue;
    if (file.size < 1) return json({ error: "The uploaded file is empty." }, 400);
    if (file.size > MAX_FILE_BYTES) return json({ error: "Maximum PDF size is 4 MB." }, 413);
    if (!file.name.toLowerCase().endsWith(".pdf")) return json({ error: "Only PDF documents are accepted." }, 415);
    if (file.type && file.type.toLowerCase() !== "application/pdf") {
      return json({ error: "The file content type must be application/pdf." }, 415);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length !== file.size || !isPdf(buffer)) {
      return json({ error: "The uploaded file does not have a valid PDF signature." }, 400);
    }

    const { data: membership, error: membershipError } = await supabase
      .from("organization_members")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", authData.user.id)
      .maybeSingle();

    if (membershipError) {
      console.error("[Kyrqen] Membership lookup failed:", membershipError.code);
      return json({ error: "Unable to verify workspace membership." }, 500);
    }
    if (!membership || !ALLOWED_ROLES.includes(membership.role as (typeof ALLOWED_ROLES)[number])) {
      return json({ error: "You do not have permission to upload to this workspace." }, 403);
    }

    const since = new Date(Date.now() - 60_000).toISOString();
    const { count, error: rateError } = await supabase
      .from("documents")
      .select("id", { count: "exact", head: true })
      .eq("uploaded_by", authData.user.id)
      .gte("created_at", since);
    if (rateError) return json({ error: "Unable to verify upload limits." }, 500);
    if ((count ?? 0) >= MAX_UPLOADS_PER_MINUTE) {
      return json({ error: "Upload limit reached. Try again shortly." }, 429);
    }

    const sha256 = createHash("sha256").update(buffer).digest("hex");
    const { data: duplicate, error: duplicateError } = await supabase
      .from("documents")
      .select("id, processing_status, file_name")
      .eq("organization_id", organizationId)
      .eq("sha256", sha256)
      .maybeSingle();
    if (duplicateError) return json({ error: "Unable to check for duplicate documents." }, 500);
    if (duplicate) {
      return json({
        success: true,
        duplicate: true,
        document: { id: duplicate.id, status: duplicate.processing_status, file_name: duplicate.file_name },
        shipment: null,
        validation: { is_complete: false, missing_fields: [], requires_human_review: true },
        message: "This exact PDF is already registered in this workspace.",
      });
    }

    documentId = randomUUID();
    const fileName = safeFileName(file.name);
    const storagePath = organizationId + "/" + documentId + "/" + fileName;
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, buffer, {
      contentType: "application/pdf",
      cacheControl: "3600",
      upsert: false,
    });
    if (uploadError) {
      documentId = null;
      console.error("[Kyrqen] Private storage upload failed:", uploadError.message);
      return json({ error: "Unable to store this document in private storage." }, 502);
    }

    const { error: insertError } = await supabase.from("documents").insert({
      id: documentId,
      organization_id: organizationId,
      document_type: "unknown",
      processing_status: "processing",
      file_name: fileName,
      content_type: "application/pdf",
      file_size: buffer.length,
      sha256,
      storage_path: storagePath,
      uploaded_by: authData.user.id,
    });
    if (insertError) {
      await supabase.storage.from(BUCKET).remove([storagePath]);
      documentId = null;
      console.error("[Kyrqen] Document register insert failed:", insertError.code);
      return json({ error: "Unable to register the uploaded document." }, 500);
    }

    let extraction;
    try {
      extraction = await extractFreightPdfLocally(buffer);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Local PDF text extraction failed.";
      const { error: reviewUpdateError } = await supabase.from("documents").update({
        processing_status: "needs_review",
        processing_error: message.slice(0, 500),
        extracted_data: { engine: "kyrqen-local-freight-v0.1", extraction_available: false },
        missing_fields: ["machine_readable_pdf_text"],
      }).eq("id", documentId).eq("organization_id", organizationId);

      if (reviewUpdateError) throw new Error("The stored PDF could not be moved into the review queue.");

      const { error: auditError } = await supabase.from("audit_logs").insert({
        organization_id: organizationId,
        actor_id: authData.user.id,
        action: "document_saved_extraction_needs_review",
        entity_type: "document",
        entity_id: documentId,
        metadata: { engine: "kyrqen-local-freight-v0.1", reason: "no_machine_readable_text_or_parse_error" },
      });
      if (auditError) console.error("[Kyrqen] Review audit insert failed:", auditError.code);

      return json({
        success: true,
        document: { id: documentId, status: "needs_review", file_name: fileName },
        shipment: null,
        extraction: null,
        validation: {
          is_complete: false,
          missing_fields: ["machine_readable_pdf_text"],
          requires_human_review: true,
        },
        message: "The PDF was stored privately, but automatic text extraction was not possible. It remains in the review queue; no shipment was created.",
      });
    }

    const requiredFields = [
      "tracking_number", "carrier", "shipper", "consignee", "origin_port", "destination_port",
    ] as const;
    const missingFields = requiredFields.filter((field) => !extraction[field]);

    const { error: updateError } = await supabase.from("documents").update({
      document_type: extraction.document_type,
      processing_status: "needs_review",
      processing_error: null,
      extracted_data: JSON.parse(JSON.stringify(extraction)),
      missing_fields: missingFields,
    }).eq("id", documentId).eq("organization_id", organizationId);
    if (updateError) throw new Error("Extraction completed, but the review record could not be saved.");

    const { error: auditError } = await supabase.from("audit_logs").insert({
      organization_id: organizationId,
      actor_id: authData.user.id,
      action: "document_extracted_pending_human_review",
      entity_type: "document",
      entity_id: documentId,
      metadata: {
        engine: extraction.engine,
        page_count: extraction.page_count,
        evidence_fields: Object.keys(extraction.evidence),
        missing_fields: missingFields,
      },
    });
    if (auditError) console.error("[Kyrqen] Extraction audit insert failed:", auditError.code);

    return json({
      success: true,
      document: { id: documentId, status: "needs_review", file_name: fileName },
      shipment: null,
      extraction: {
        tracking_number: extraction.tracking_number,
        carrier: extraction.carrier,
        origin_port: extraction.origin_port,
        destination_port: extraction.destination_port,
        document_type: extraction.document_type,
        shipment_reference: extraction.shipment_reference,
        container_numbers: extraction.container_numbers,
        gross_weight: extraction.gross_weight,
        weight_unit: extraction.weight_unit,
        incoterms: extraction.incoterms,
        warnings: extraction.warnings,
        evidence: extraction.evidence,
      },
      validation: {
        is_complete: missingFields.length === 0,
        missing_fields: missingFields,
        requires_human_review: true,
      },
      engine: extraction.engine,
      message: "PDF saved and locally extracted. Verify every field against the source PDF before approval. No shipment record was changed.",
    });
  } catch (error) {
    if (documentId) {
      try {
        const supabase = await createClient();
        await supabase.from("documents").update({
          processing_status: "failed",
          processing_error: "The document was stored, but processing could not be completed. An authorised operator can retry it.",
        }).eq("id", documentId);
      } catch {
        // Keep the original PDF available in private storage for recovery.
      }
    }
    console.error("[Kyrqen] Local extraction route failed:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Document upload could not be completed. Check the document register and try again." }, 500);
  }
}
