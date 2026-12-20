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
    {
      auth: { persistSession: false, autoRefreshToken: false },
      // Fail within seconds instead of hanging if the database is unreachable,
      // so the user gets a clear message rather than an endless spinner.
      global: {
        fetch: (input, init) => {
          const timeout = AbortSignal.timeout(6_000);
          return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
        },
      },
    },
  );
}
