import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_SOURCE_BYTES = 4 * 1024 * 1024;
const BUCKET = "shipment-documents";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await params;
  if (!UUID_PATTERN.test(documentId)) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  // The RLS-scoped SELECT only returns source metadata for a member of the
  // document's organization. The private object is downloaded with that same
  // user-scoped client; no service-role URL or public bucket is involved.
  const { data: document, error: documentError } = await supabase
    .from("documents")
    .select("storage_path, file_name, content_type, file_size, source_file_purged_at")
    .eq("id", documentId)
    .maybeSingle();

  if (documentError || !document) {
    return NextResponse.json(
      { error: "Document not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (document.source_file_purged_at) {
    return NextResponse.json(
      { error: "This source PDF has expired under the workspace retention policy. Extracted fields, evidence metadata and the audit trail remain available." },
      { status: 410, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (document.content_type !== "application/pdf" || document.file_size > MAX_SOURCE_BYTES) {
    return NextResponse.json(
      { error: "This source is not an eligible PDF document." },
      { status: 415, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data: blob, error: downloadError } = await supabase.storage
    .from(BUCKET)
    .download(document.storage_path);

  if (downloadError || !blob || blob.size !== document.file_size || blob.size > MAX_SOURCE_BYTES) {
    console.error("[Kyrqen] Authorized source download failed:", downloadError?.name ?? "size_mismatch");
    return NextResponse.json(
      { error: "This source document could not be opened right now." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (!Buffer.from(bytes).subarray(0, 1024).includes(Buffer.from("%PDF-"))) {
    return NextResponse.json(
      { error: "The stored source does not have a valid PDF signature." },
      { status: 422, headers: { "Cache-Control": "no-store" } }
    );
  }

  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": 'inline; filename="source.pdf"',
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"
    }
  });
}
