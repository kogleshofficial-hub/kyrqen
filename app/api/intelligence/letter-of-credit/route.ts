import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { reviewLetterOfCredit } from "@/lib/compliance/letterOfCredit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  shipmentId: z.string().uuid(),
  creditText: z.string().trim().min(20).max(30_000)
}).strict();

const REVIEW_ROLES = new Set(["owner", "admin", "org_admin", "ops", "senior_operator", "finance"]);

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" }
  });
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

const MAX_REQUEST_BYTES = 128_000;

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return json({ error: "Cross-origin request rejected." }, 403);
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return json({ error: "The request is larger than the permitted review size." }, 413);
  }

  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return json({ error: "The request must use application/json." }, 415);
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "Authentication required." }, 401);

  const requestText = await request.text().catch(() => "");
  if (new TextEncoder().encode(requestText).byteLength > MAX_REQUEST_BYTES) {
    return json({ error: "The request is larger than the permitted review size." }, 413);
  }

  let requestBody: unknown = null;
  try {
    requestBody = JSON.parse(requestText);
  } catch {
    return json({ error: "The request body must contain valid JSON." }, 400);
  }

  const parsed = RequestSchema.safeParse(requestBody);
  if (!parsed.success) {
    return json({ error: "A valid shipmentId and tagged MT700 text (20–30,000 characters) are required." }, 400);
  }

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select("id, organization_id, reference")
    .eq("id", parsed.data.shipmentId)
    .maybeSingle();

  if (shipmentError || !shipment) return json({ error: "Shipment not found in an accessible workspace." }, 404);

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", shipment.organization_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (membershipError || !membership || !REVIEW_ROLES.has(String(membership.role))) {
    return json({ error: "Your workspace role cannot run a Letter of Credit review." }, 403);
  }

  const { data: documents, error: documentsError } = await supabase
    .from("documents")
    .select("file_name, document_type, processing_status, extraction_review_status, extracted_data")
    .eq("organization_id", shipment.organization_id)
    .eq("shipment_id", shipment.id)
    .eq("processing_status", "processed")
    .eq("extraction_review_status", "approved")
    .order("created_at", { ascending: true })
    .limit(100);

  if (documentsError) return json({ error: "Approved shipment documents could not be loaded." }, 500);
  if (!documents?.length) {
    return json({ error: "This shipment has no approved and processed source documents to compare. Approve the relevant source documents first." }, 409);
  }

  try {
    const reviewDocuments = documents.map((document) => ({
      file_name: document.file_name,
      document_type: document.document_type,
      processing_status: document.processing_status,
      extraction_review_status: document.extraction_review_status,
      extracted_data: document.extracted_data && typeof document.extracted_data === "object" && !Array.isArray(document.extracted_data)
        ? document.extracted_data as Record<string, unknown>
        : null
    }));
    const report = reviewLetterOfCredit(parsed.data.creditText, reviewDocuments);
    return json({
      shipmentReference: shipment.reference,
      sourceDocumentCount: documents.length,
      report
    });
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : "The Letter of Credit text could not be reviewed."
    }, 422);
  }
}
