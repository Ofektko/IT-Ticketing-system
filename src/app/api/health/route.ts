import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

/**
 * For an external uptime monitor: 200 when the site AND the database answer, 503 otherwise.
 * Reveals nothing but up/down.
 */
export async function GET() {
  const started = Date.now();
  const { error } = await createAdminClient().from("teams").select("slug").limit(1);
  if (error) log.error("health.db_unreachable", { error });
  return Response.json(
    { ok: !error, ms: Date.now() - started },
    { status: error ? 503 : 200, headers: { "cache-control": "no-store" } },
  );
}
