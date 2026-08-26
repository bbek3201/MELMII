import { createClient, SupabaseClient } from "@supabase/supabase-js";

// The MVP does not require login or persisted chat history (by design — see
// README limitations), so Supabase is not on the critical path of any
// request. This client is wired up for optional future use (e.g. logging
// anonymized usage counts, or storing a user's SOS contact if a settings
// screen is added later) and returns null when not configured, so nothing
// breaks in environments without Supabase credentials.

let cached: SupabaseClient | null | undefined;

export function getSupabaseClient(): SupabaseClient | null {
  if (cached !== undefined) return cached;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    cached = null;
    return cached;
  }

  cached = createClient(url, key);
  return cached;
}
