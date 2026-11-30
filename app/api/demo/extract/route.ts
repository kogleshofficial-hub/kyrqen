import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseFreightPdfDeterministically } from "@/lib/extraction/pdfFreightParser";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import { validateIataAirWaybillNumber } from "@/lib/compliance/tradeValidator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const RATE_LIMIT = 3;
const RATE_WINDOW_SECONDS = 60 * 60;

type RateLimitResult = {
  allowed?: boolean;
  remaining?: number;
  reset_at?: string;
};

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"
    }
  });
}

function isPdf(bytes: Buffer): boolean {
  return bytes.subarray(0, 1024).includes(Buffer.from("%PDF-"));
}

function safeFileName(value: string): string {
  return (value.split(/[\\/]/).pop() ?? "sample.pdf")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 100) || "sample.pdf";
}

function rateLimitKey(ip: string, secret: string): string {
  return createHmac("sha256", secret).update(ip).digest("hex");
}

function cleanValue(value: unknown): boolean {
  return value !== null && value !== undefined && value !== ""
    && !(Array.isArray(value) && value.length === 0);
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.startsWith("multipart/form-data")) {
      return json({ error: "Upload one PDF using multipart/form-data." }, 415);
    }

    const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL;
    const requestOrigin = request.headers.get("origin");
    if (requestOrigin && configuredOrigin) {
      try {
        if (new URL(requestOrigin).origin !== new URL(configuredOrigin).origin) {
          return json({ error: "Cross-origin requests are not accepted." }, 403);
        }
      } catch {
        return json({ error: "Invalid request origin." }, 403);
      }
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (contentLength > MAX_FILE_BYTES + 64 * 1024) {
      return json({ error: "The sample PDF must be 2 MB or smaller." }, 413);
    }

    const formData = await request.formData().catch(() => null);
    const file = formData?.get("file");
    if (!(file instanceof File)) {
      return json({ error: "Choose one PDF file to inspect." }, 400);
    }
    if (file.size < 1) return json({ error: "The selected file is empty." }, 400);
    if (file.size > MAX_FILE_BYTES) {
      return json({ error: "The sample PDF must be 2 MB or smaller." }, 413);
    }
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      return json({ error: "The public demonstration accepts PDF files only." }, 415);
    }
    if (file.type && file.type.toLowerCase() !== "application/pdf") {
      return json({ error: "The selected file is not marked as a PDF." }, 415);
    }

    const ip = request.headers.get("x-real-ip")?.trim();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!ip || !serviceRoleKey) {
      return json({
        error: "The public sample service is temporarily unavailable. Please use a workspace upload instead."
      }, 503);
    }

    const admin = createAdminClient();
    const { data: rawLimit, error: rateError } = await admin.rpc("claim_public_demo_rate_limit", {
      p_key_hash: rateLimitKey(ip, serviceRoleKey),
      p_limit: RATE_LIMIT,
      p_window_seconds: RATE_WINDOW_SECONDS
    });

    if (rateError) {
      console.error("[Kyrqen demo] Rate-limit check failed:", rateError.code);
      return json({ error: "The public sample service is temporarily unavailable." }, 503);
    }

    const limit = rawLimit as RateLimitResult | null;
    if (limit?.allowed !== true) {
      return json({
        error: "This network has reached the sample limit. Try again after the reset time.",
        reset_at: limit?.reset_at ?? null
      }, 429);
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.length !== file.size || !isPdf(bytes)) {
      return json({ error: "The uploaded file does not have a valid PDF signature." }, 400);
    }

    const parsed = await parseFreightPdfDeterministically(
      new Uint8Array(bytes),
      safeFileName(file.name),
      { enableCloudOcr: false }
    );

    if (parsed.text.trim().length < 40) {
      return json({
        error: "Kyrqen could not find a readable PDF text layer. This sample endpoint does not run OCR on scanned image-only PDFs.",
        extraction_method: "deterministic_pdf_text",
        document: { file_name: safeFileName(file.name), pages: parsed.totalPages },
        warnings: parsed.warnings
      }, 422);
    }

    const extraction = {
      ...parsed.extraction,
      trade_terms: parsed.extraction.incoterms
    };

    const containers = extraction.container_numbers.map((containerNumber) => {
      const validation = validateISO6346ContainerNumber(containerNumber);
      return {
        container_number: containerNumber,
        valid: validation.valid,
        expected_check_digit: validation.calculatedCheckDigit ?? null,
        suggested_correction: validation.suggestedCorrection ?? null
      };
    });

    const masterAwb = extraction.document_specific_fields.master_air_waybill_number;
    const masterAwbValidation = masterAwb
      ? validateIataAirWaybillNumber(masterAwb)
      : null;

    const missingFields = [
      ...(!cleanValue(extraction.shipment_reference) && !cleanValue(extraction.bill_of_lading_number)
        && !cleanValue(extraction.booking_reference) ? ["shipment_reference"] : []),
      ...(!cleanValue(extraction.shipper) ? ["shipper"] : []),
      ...(!cleanValue(extraction.consignee) ? ["consignee"] : []),
      ...(!cleanValue(extraction.gross_weight) ? ["gross_weight"] : []),
      ...(containers.some((item) => !item.valid) ? ["container_numbers_invalid_check_digit"] : []),
      ...(masterAwbValidation && !masterAwbValidation.valid ? ["master_air_waybill_invalid_check_digit"] : [])
    ];

    const response = {
      success: true,
      document: {
        file_name: safeFileName(file.name),
        pages: parsed.totalPages,
        text_characters: parsed.textCharacters,
        stored: false
      },
      extraction,
      field_evidence: parsed.fieldEvidence,
      container_validation: containers,
      master_awb_validation: masterAwbValidation,
      validation: {
        is_complete: missingFields.length === 0,
        missing_fields: [...new Set(missingFields)],
        requires_human_review: true,
        shipment_created: false
      },
      extraction_method: "deterministic_pdf_text",
      warnings: [
        ...parsed.warnings,
        "Public demonstration only: no source file or extracted record was saved.",
        "Only a readable PDF text layer is processed. Scanned-image OCR is not enabled in this public sandbox.",
        "This result is an unverified draft preview, not a shipment record or customs decision."
      ]
    };

    return json(response, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown_error";
    if (/PDF_PAGE_LIMIT|PDF_TEXT_LIMIT/.test(message)) {
      return json({ error: message }, 422);
    }
    console.error("[Kyrqen demo] Extraction failed:", message);
    return json({ error: "The sample PDF could not be processed. Try a readable, unencrypted PDF." }, 422);
  }
}
