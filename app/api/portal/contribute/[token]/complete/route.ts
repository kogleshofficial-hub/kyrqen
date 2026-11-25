import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAnonymousClient } from "@/lib/supabase/anonymous";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const CompletionSchema = z.object({
  uploadId: z.string().uuid()
}).strict();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) return json({ error: "The intake link is invalid." }, 404);
  if (!sameOrigin(request)) return json({ error: "Cross-origin request rejected." }, 403);

  const parsed = CompletionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "The upload completion request is invalid." }, 400);

  const supabase = createAnonymousClient();
  const { data: pathData, error: pathError } = await supabase.rpc("get_counterparty_upload_path", {
    p_token: token,
    p_upload_id: parsed.data.uploadId
  });

  const storagePath = typeof pathData === "string" ? pathData : null;
  if (pathError || !storagePath) {
    return json({ error: "This upload reservation is invalid or expired." }, 403);
  }

  const { data: file, error: downloadError } = await supabase
    .storage
    .from("shipment-documents")
    .download(storagePath);

  if (downloadError || !file) {
    console.warn("[Kyrqen] Portal upload read-back failed:", downloadError?.name ?? "not_found");
    return json({ error: "The uploaded PDF could not be verified. Retry the upload." }, 422);
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length < 5 || bytes.length > 4194304 || !bytes.subarray(0, 1024).includes(Buffer.from("%PDF-"))) {
    await supabase.storage.from("shipment-documents").remove([storagePath]);
    await supabase.rpc("reject_counterparty_intake_upload", {
      p_token: token,
      p_upload_id: parsed.data.uploadId,
      p_reason: "The uploaded object was not a valid PDF within the 4 MiB limit."
    });
    return json({ error: "The uploaded file is not a valid PDF or exceeds 4 MiB." }, 422);
  }

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("complete_counterparty_intake_upload", {
    p_token: token,
    p_upload_id: parsed.data.uploadId,
    p_sha256: sha256
  });

  if (error || !data) {
    console.error("[Kyrqen] Portal upload finalization failed:", error?.code ?? "empty_response");
    return json({ error: "The PDF was stored but could not be registered. Contact the shipment owner." }, 500);
  }

  return json({
    accepted: true,
    documentId: (data as Record<string, unknown>).document_id ?? null,
    uploadId: parsed.data.uploadId,
    sha256
  });
}
