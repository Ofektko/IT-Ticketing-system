import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Daily housekeeping, called by Vercel Cron (see vercel.json). It keeps the
 * project inside the free plan:
 *  1. Deletes attachment files of tickets closed more than ATTACHMENT_RETENTION_DAYS
 *     ago (default 180). Ticket rows are kept, so statistics never lose history.
 *  2. Trims the rate-limit log (only the last few minutes are ever needed).
 *  3. Being a daily database query, it also stops the free project from pausing
 *     after a week without traffic (e.g. during holidays).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || auth.length !== expected.length || !timingSafeEqual(Buffer.from(auth), Buffer.from(expected))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const db = createAdminClient();
  const days = Math.max(30, Number(process.env.ATTACHMENT_RETENTION_DAYS) || 180);
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();

  const { data: old, error } = await db
    .from("tickets")
    .select("id, attachment_path")
    .not("attachment_path", "is", null)
    .not("closed_at", "is", null)
    .lt("closed_at", cutoff)
    .limit(200);
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });

  let purged = 0;
  if (old?.length) {
    const { error: rmError } = await db.storage.from("attachments").remove(old.map((t) => t.attachment_path!));
    if (rmError) return Response.json({ ok: false, error: rmError.message }, { status: 500 });
    const ids = old.map((t) => t.id);
    await db.from("tickets").update({ attachment_path: null }).in("id", ids);
    await db.from("ticket_events").insert(
      ids.map((id) => ({
        ticket_id: id,
        kind: "note",
        body: `הקובץ המצורף נמחק אוטומטית – ${days} ימים לאחר סגירת הפנייה (מדיניות שמירת קבצים).`,
      })),
    );
    purged = ids.length;
  }

  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  await db.from("submission_log").delete().lt("created_at", dayAgo);

  return Response.json({ ok: true, purged, retentionDays: days });
}
