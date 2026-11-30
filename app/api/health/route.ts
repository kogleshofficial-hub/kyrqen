export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEALTH_TIMEOUT_MS = 2_500;

type DependencyStatus = "ok" | "not_configured" | "unreachable";

function jsonResponse(
  status: "ok" | "degraded",
  supabaseAuth: DependencyStatus,
  httpStatus: number
) {
  return Response.json(
    {
      service: "Kyrqen Pro",
      status,
      checked_at: new Date().toISOString(),
      version: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      checks: {
        application: "ok",
        supabase_auth: supabaseAuth
      }
    },
    {
      status: httpStatus,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        Pragma: "no-cache"
      }
    }
  );
}

/**
 * Public liveness/readiness endpoint.
 *
 * It exposes only dependency state, never the Supabase URL's credentials,
 * API key, response body, or upstream error message.
 */
export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return jsonResponse("degraded", "not_configured", 503);
  }

  let healthUrl: URL;
  try {
    const baseUrl = new URL(supabaseUrl);
    const isLocalDevelopment =
      process.env.NODE_ENV !== "production" &&
      (baseUrl.hostname === "localhost" || baseUrl.hostname === "127.0.0.1");

    if (baseUrl.protocol !== "https:" && !isLocalDevelopment) {
      return jsonResponse("degraded", "not_configured", 503);
    }

    healthUrl = new URL("/auth/v1/health", baseUrl);
  } catch {
    return jsonResponse("degraded", "not_configured", 503);
  }

  try {
    const response = await fetch(healthUrl, {
      method: "GET",
      headers: { apikey: supabaseKey },
      cache: "no-store",
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS)
    });

    return response.ok
      ? jsonResponse("ok", "ok", 200)
      : jsonResponse("degraded", "unreachable", 503);
  } catch {
    return jsonResponse("degraded", "unreachable", 503);
  }
}
