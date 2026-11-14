import { createClient } from "@supabase/supabase-js";

/**
 * Server-only privileged Supabase client.
 * Never import this module into a Client Component and never expose the key
 * through a NEXT_PUBLIC_ environment variable.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("Server-side Supabase secret key is not configured.");
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
}
