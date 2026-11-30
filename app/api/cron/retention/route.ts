import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type RetentionCandidate = {
  document_id: string;
  organization_id: string;
  storage_path: string;
  file_name: string;
  created_at: string;
  retention_days: number;
};

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  const authorization = request.headers.get("authorization") ?? "";
  if (!secret || !authorization.startsWith("Bearer ")) return false;

  const supplied = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(secret);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function response(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET?.trim()) {
    return response({ error: "Retention scheduler is not configured." }, 503);
  }
  if (!isAuthorized(request)) {
    return response({ error: "Unauthorized." }, 401);
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("list_kyrqen_retention_candidates", {
    p_limit: 25
  });

  if (error) {
    console.error("[Kyrqen retention] Candidate scan failed:", error.code);
    return response({ error: "The retention scan could not be completed." }, 500);
  }

  const candidates = (data ?? []) as RetentionCandidate[];
  let purged = 0;
  let skipped = 0;
  let failed = 0;

  for (const candidate of candidates) {
    // The candidate comes from a private database function. Still validate
    // tenant path ownership before asking Storage to remove the object.
    if (!candidate.storage_path.startsWith(candidate.organization_id + "/")) {
      failed += 1;
      console.error("[Kyrqen retention] Refused path outside tenant prefix:", candidate.document_id);
      continue;
    }

    const { error: storageError } = await admin.storage
      .from("shipment-documents")
      .remove([candidate.storage_path]);

    if (storageError) {
      failed += 1;
      console.error("[Kyrqen retention] Source deletion failed:", candidate.document_id, storageError.name);
      continue;
    }

    const { data: marked, error: markError } = await admin.rpc("mark_kyrqen_source_purged", {
      p_document_id: candidate.document_id
    });

    if (markError || !marked || typeof marked !== "object" || (marked as { success?: boolean }).success !== true) {
      failed += 1;
      console.error("[Kyrqen retention] Purge metadata update failed:", candidate.document_id, markError?.code ?? "invalid_response");
      continue;
    }

    purged += 1;
  }

  return response({
    success: failed === 0,
    scanned: candidates.length,
    purged,
    skipped,
    failed,
    next_run: "daily",
    metadata_preserved: true
  });
}
