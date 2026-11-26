import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  document_id: z.string().uuid()
}).strict();

function response(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "Pragma": "no-cache",
      "Referrer-Policy": "no-referrer"
    }
  });
}

export async function POST(request: NextRequest) {
  if (request.headers.get("x-kyrqen-request") !== "1") {
    return response({ error: "Request verification failed." }, 403);
  }

  const origin = request.headers.get("origin");
  const expectedOrigin = process.env.NEXT_PUBLIC_APP_URL;
  if (origin && expectedOrigin) {
    try {
      if (new URL(origin).origin !== new URL(expectedOrigin).origin) {
        return response({ error: "Cross-origin requests are not accepted." }, 403);
      }
    } catch {
      return response({ error: "The application URL is not configured correctly." }, 500);
    }
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return response({ error: "Expected a JSON request." }, 400);
  }

  const parsed = RequestSchema.safeParse(rawBody);
  if (!parsed.success) return response({ error: "A valid document ID is required." }, 400);

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return response({ error: "Authentication required." }, 401);

  const { data: document, error: documentError } = await supabase
    .from("documents")
    .select("id, organization_id, storage_bucket, storage_path, file_name")
    .eq("id", parsed.data.document_id)
    .maybeSingle();

  if (documentError || !document) return response({ error: "Document not found." }, 404);

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("member_status")
    .eq("organization_id", document.organization_id)
    .eq("user_id", auth.user.id)
    .eq("member_status", "active")
    .maybeSingle();

  if (membershipError || !membership) return response({ error: "Document not found." }, 404);

  const bucket = document.storage_bucket || "shipment-documents";
  if (bucket !== "freight-documents" && bucket !== "shipment-documents") {
    return response({ error: "Document not found." }, 404);
  }

  const pathParts = document.storage_path.split("/");
  if (
    pathParts.length < 3
    || pathParts[0] !== document.organization_id
    || pathParts.some((part) => part === "." || part === ".." || part.length === 0)
  ) {
    return response({ error: "Document not found." }, 404);
  }

  const { data: signed, error: signingError } = await supabase.storage
    .from(bucket)
    .createSignedUrl(document.storage_path, 60, { download: document.file_name });

  if (signingError || !signed?.signedUrl) {
    console.error("[Kyrqen] Private signed URL creation failed:", signingError?.name ?? "unknown");
    return response({ error: "This document could not be opened right now." }, 502);
  }

  return response({
    signed_url: signed.signedUrl,
    expires_in_seconds: 60
  });
}
