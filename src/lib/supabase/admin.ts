import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Privileged client (bypasses RLS). Used ONLY on the server for the
 * anonymous flows: submitting a ticket and viewing it by its secret
 * tracking token. Never import this into a Client Component.
 */
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
