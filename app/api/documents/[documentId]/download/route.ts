import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isEligiblePdfPreviewRecord, matchesPdfPreviewRecordSize } from "@/lib/extraction/pdfPreviewGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BUCKET = "shipment-documents";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await params;
  const inline = new URL(request.url).searchParams.get("inline") === "1";
  const raw = new URL(request.url).searchParams.get("raw") === "1";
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
    .select("storage_path, file_name, file_size, content_type")
    .eq("id", documentId)
    .maybeSingle();

  // Return the same response for missing and unauthorized records to avoid ID enumeration.
  if (documentError || !document) {
    return NextResponse.json(
      { error: "Document not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (raw) {
    if (!isEligiblePdfPreviewRecord(document.content_type, document.file_size)) {
      return NextResponse.json(
        { error: "This source is not eligible for the bounded PDF evidence preview." },
        { status: 415, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { data: signed, error: signingError } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(document.storage_path, 120, { download: false });

    if (signingError || !signed?.signedUrl) {
      console.error("[Kyrqen] Private PDF preview signing failed:", signingError?.name ?? "unknown");
      return NextResponse.json(
        { error: "This source PDF could not be opened right now." },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    try {
      const sourceResponse = await fetch(signed.signedUrl, {
        method: "GET",
        cache: "no-store",
        signal: request.signal
      });
      if (!sourceResponse.ok) {
        return NextResponse.json(
          { error: "The source PDF could not be retrieved." },
          { status: 502, headers: { "Cache-Control": "no-store" } }
        );
      }

      const sourceBytes = await sourceResponse.arrayBuffer();
      if (!matchesPdfPreviewRecordSize(sourceBytes.byteLength, document.file_size)) {
        return NextResponse.json(
          { error: "The stored source size does not match its document record." },
          { status: 502, headers: { "Cache-Control": "no-store" } }
        );
      }
      const pdfHeader = new TextDecoder("ascii").decode(
        sourceBytes.slice(0, Math.min(sourceBytes.byteLength, 1024))
      );
      if (!pdfHeader.includes("%PDF-")) {
        return NextResponse.json(
          { error: "The stored source does not contain a valid PDF header." },
          { status: 415, headers: { "Cache-Control": "no-store" } }
        );
      }

      return new NextResponse(sourceBytes, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Length": String(sourceBytes.byteLength),
          "Content-Disposition": "inline",
          "Cache-Control": "private, no-store, max-age=0",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff"
        }
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return NextResponse.json(
          { error: "The source preview request was cancelled." },
          { status: 499, headers: { "Cache-Control": "no-store" } }
        );
      }
      console.error("[Kyrqen] Private PDF preview retrieval failed.");
      return NextResponse.json(
        { error: "The source PDF preview could not be retrieved." },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  if (inline) {
    const { data: sourceFile, error: downloadError } = await supabase.storage
      .from(BUCKET)
      .download(document.storage_path);
    if (downloadError || !sourceFile) {
      console.error("[Kyrqen] Private inline source retrieval failed:", downloadError?.name ?? "unknown");
      return NextResponse.json(
        { error: "This source document could not be opened right now." },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }
    return new NextResponse(sourceFile.stream(), {
      status: 200,
      headers: {
        "Content-Type": document.content_type || "application/pdf",
        "Content-Length": String(sourceFile.size),
        "Content-Disposition": "inline; filename*=UTF-8''" + encodeURIComponent(document.file_name),
        "Cache-Control": "private, no-store, max-age=0",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }
  const { data: signed, error: signingError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(document.storage_path, 120, { download: document.file_name });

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
