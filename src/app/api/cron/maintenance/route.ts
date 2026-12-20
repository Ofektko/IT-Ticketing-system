import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendMail } from "@/lib/mail";
import { log } from "@/lib/log";

/**
 * Daily housekeeping, called by Vercel Cron (see vercel.json). It keeps the
 * project inside the free plan:
 *  1. Deletes attachment files of tickets closed more than ATTACHMENT_RETENTION_DAYS
 *     ago (default 180). Ticket rows are kept, so statistics never lose history.
 *  2. Trims the rate-limit logs (form submissions, failed logins; only minutes are ever needed).
 *  3. Being a daily database query, it also stops the free project from pausing
 *     after a week without traffic (e.g. during holidays).
 *  4. Health check: if something needs attention (e-mails failing, free-plan space
 *     running out, tickets piling up), the managers get ONE short e-mail. Silence = all good.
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
  if (error) {
    log.error("cron.select_failed", { error });
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  let purged = 0;
  if (old?.length) {
    const { error: rmError } = await db.storage.from("attachments").remove(old.map((t) => t.attachment_path!));
    if (rmError) {
      log.error("cron.storage_remove_failed", { error: rmError });
      return Response.json({ ok: false, error: rmError.message }, { status: 500 });
    }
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
  await db.from("login_failures").delete().lt("created_at", dayAgo);

  const alerts = await healthAlerts(db);
  log.info("cron.maintenance", { purged, retentionDays: days, alerts: alerts.length });
  return Response.json({ ok: true, purged, retentionDays: days, alerts: alerts.length });
}

const MB = 1024 * 1024;
/** Free-plan limits (Supabase): 500 MB database, 1 GB file storage. Warn at 80%. */
const LIMITS = { db: 500 * MB, storage: 1024 * MB };

async function healthAlerts(db: ReturnType<typeof createAdminClient>) {
  const { data, error } = await db.rpc("system_health");
  const alerts: string[] = [];
  if (error || !data) {
    log.error("cron.system_health_failed", { error });
    alerts.push("בדיקת התקינות היומית לא הצליחה לרוץ מול מסד הנתונים.");
  } else {
    const h = data as { db_bytes: number; storage_bytes: number; email_failures_24h: number; overdue_open: number; new_unassigned_24h: number };
    if (h.email_failures_24h > 0)
      alerts.push(`${h.email_failures_24h} מיילים לא נשלחו ב-24 השעות האחרונות. כדאי לבדוק את "בדיקת שליחת מיילים" בהגדרות (ייתכן שסיסמת האפליקציה של Gmail בוטלה).`);
    if (h.db_bytes > LIMITS.db * 0.8)
      alerts.push(`מסד הנתונים תפוס ${Math.round(h.db_bytes / MB)}MB מתוך 500MB של התוכנית החינמית.`);
    if (h.storage_bytes > LIMITS.storage * 0.8)
      alerts.push(`אחסון הקבצים תפוס ${Math.round(h.storage_bytes / MB)}MB מתוך 1GB של התוכנית החינמית.`);
    if (h.new_unassigned_24h >= 5)
      alerts.push(`${h.new_unassigned_24h} פניות חדשות ממתינות יותר מיממה בלי שאף אחד לקח אותן.`);
    if (h.overdue_open >= 10)
      alerts.push(`${h.overdue_open} פניות פתוחות חרגו מיעד ה-SLA (משביתה או שגרתית, שעות עבודה).`);
  }
  if (!alerts.length) return alerts;

  const { data: managers } = await db.from("technicians").select("email").eq("role", "manager").eq("active", true);
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const text = `בדיקת התקינות היומית של מערכת הפניות מצאה:\n\n- ${alerts.join("\n- ")}\n\n${site}/admin`;
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.7"><p><b>בדיקת התקינות היומית של מערכת הפניות מצאה:</b></p><ul>${alerts
    .map((a) => `<li>${a.replace(/[<>&]/g, "")}</li>`)
    .join("")}</ul><p><a href="${site}/admin">כניסה למערכת</a></p></div>`;
  await Promise.all((managers ?? []).map((m) => sendMail(m.email, "⚠️ מערכת הפניות: נדרשת תשומת לב", html, text)));
  return alerts;
}
