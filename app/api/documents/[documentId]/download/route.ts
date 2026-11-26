import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 
export async function GET(
  request: NextRequest,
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

  // The documents SELECT policy limits this lookup to organizations the user belongs to.
  const { data: document, error: documentError } = await supabase
    .from("documents")
    .select("organization_id, storage_bucket, storage_path, file_name")
    .eq("id", documentId)
    .maybeSingle();

  // Return the same response for missing and unauthorized records to avoid ID enumeration.
  if (documentError || !document) {
    return NextResponse.json(
      { error: "Document not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("member_status")
    .eq("organization_id", document.organization_id)
    .eq("user_id", authData.user.id)
    .eq("member_status", "active")
    .maybeSingle();

  if (membershipError || !membership) {
    return NextResponse.json(
      { error: "Document not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const bucket = document.storage_bucket || "shipment-documents";
  const pathParts = document.storage_path.split("/");
  if (
    (bucket !== "freight-documents" && bucket !== "shipment-documents")
    || pathParts.length < 3
    || pathParts[0] !== document.organization_id
    || pathParts.some((part) => part === "." || part === ".." || part.length === 0)
  ) {
    return NextResponse.json(
      { error: "Document not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const shouldDownload = request.nextUrl.searchParams.get("download") === "1";
  const { data: signed, error: signingError } = await supabase.storage
    .from(bucket)
    .createSignedUrl(
      document.storage_path,
      60,
      shouldDownload ? { download: document.file_name } : {}
    );

  if (signingError || !signed?.signedUrl) {
    console.error("[Kyrqen] Private document signing failed:", signingError?.name ?? "unknown");
    return NextResponse.json(
      { error: "This document could not be downloaded right now." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }

  const response = NextResponse.redirect(signed.signedUrl, 302);
  response.headers.set("Cache-Control", "no-store, max-age=0");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
