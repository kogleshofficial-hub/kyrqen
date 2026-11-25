import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { getSupabasePublicConfig } from "@/lib/supabase/config";

/**
 * An isolated publishable-key client for public bearer-token routes.
 * It deliberately does not read or persist a browser/user session.
 */
export function createAnonymousClient() {
  const { url, publishableKey } = getSupabasePublicConfig();
  return createSupabaseClient<Database>(url, publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false
    }
  });
}
