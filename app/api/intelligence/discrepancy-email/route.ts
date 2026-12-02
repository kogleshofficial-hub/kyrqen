import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { buildDiscrepancyEmailDraft, type AmendmentDocument } from "@/lib/intelligence/financial-protection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({ shipmentId: z.string().uuid() }).strict();

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const parsed = RequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A valid shipmentId is required." }, { status: 400 });

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments").select("id, organization_id, reference, tracking_number")
    .eq("id", parsed.data.shipmentId).maybeSingle();
  if (shipmentError || !shipment) return NextResponse.json({ error: "Shipment not found or unavailable." }, { status: 404 });

  const { data: membership } = await supabase.from("organization_members")
    .select("role").eq("organization_id", shipment.organization_id).eq("user_id", user.id).maybeSingle();
  if (!membership || !["owner", "admin", "org_admin", "ops", "senior_operator", "junior_clerk", "finance"].includes(String(membership.role))) {
    return NextResponse.json({ error: "Your workspace role cannot generate amendment requests." }, { status: 403 });
  }

  const { data: documents, error: documentsError } = await supabase
    .from("documents")
    .select("id, file_name, document_type, extracted_data, field_evidence, extraction_review_status")
    .eq("organization_id", shipment.organization_id)
    .eq("shipment_id", shipment.id)
    .order("created_at", { ascending: true })
    .limit(80);
  if (documentsError) return NextResponse.json({ error: "The shipment source documents could not be loaded." }, { status: 500 });

  const amendmentDocuments: AmendmentDocument[] = (documents ?? []).map((document) => ({
    id: document.id,
    fileName: document.file_name,
    documentType: document.document_type,
    extractedData: record(document.extracted_data),
    fieldEvidence: record(document.field_evidence)
  }));
  const draft = buildDiscrepancyEmailDraft({
    shipmentReference: shipment.reference ?? shipment.tracking_number,
    documents: amendmentDocuments
  });

  return NextResponse.json({
    ...draft,
    documentCount: amendmentDocuments.length,
    sent: false,
    disclaimer: "This message is an unsent draft generated only from stored document fields and evidence. Verify the original PDFs, recipient and amendment details before sending. Kyrqen has not changed the approved shipment record."
  }, { headers: { "Cache-Control": "private, no-store" } });
}
