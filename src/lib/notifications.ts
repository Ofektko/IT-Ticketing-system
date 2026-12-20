import "server-only";
import { createAdminClient } from "./supabase/admin";
import { log } from "./log";
import { cancelledEmail, transferredEmail, receivedEmail, resolvedEmail, sendMail, teamEmail } from "./mail";

/**
 * All outgoing e-mail goes through here. Sending never throws: a failure is
 * written to the ticket timeline as an internal note so technicians see it.
 */

const TICKET_FIELDS =
  "id, tracking_token, requester_name, requester_email, requester_phone, floor, room, category, category_other, team";

async function loadTicket(id: number) {
  const db = createAdminClient();
  const { data } = await db.from("tickets").select(TICKET_FIELDS).eq("id", id).single();
  return data;
}

const MAIL_LABEL = {
  received: "אישור קבלת פנייה",
  resolved: "הפנייה טופלה + בקשת דירוג",
  cancelled: "הודעת ביטול",
  transferred: "הודעת העברה בין צוותים",
} as const;

/** a***@gmail.com – enough to spot a typo without repeating the address everywhere. */
const maskEmail = (e: string) => e.replace(/^(.{1,3})[^@]*(@.*)$/, "$1***$2");

/**
 * Every send attempt is written to the ticket's internal timeline, so staff can see
 * whether the requester was e-mailed: sent (email_sent), skipped, or failed (email, red).
 */
async function logMail(ticketId: number, what: string, to: string, res: Awaited<ReturnType<typeof sendMail>>) {
  const body = !res.ok
    ? `שליחת מייל (${what}) אל ${maskEmail(to)} נכשלה: ${res.error}`
    : res.skipped
      ? `מייל (${what}) לא נשלח – שרת הדואר לא מוגדר`
      : `נשלח מייל (${what}) אל ${maskEmail(to)}`;
  const { error } = await createAdminClient()
    .from("ticket_events")
    .insert({ ticket_id: ticketId, kind: res.ok && !res.skipped ? "email_sent" : "email", body: body.slice(0, 1000) });
  if (error) log.error("mail.timeline_insert_failed", { ticketId, error });
}

type RequesterMail =
  | { kind: "received" }
  | { kind: "resolved" }
  | { kind: "cancelled"; reason: string }
  | { kind: "transferred"; teamName: string; note: string };

export async function emailRequester(ticketId: number, mail: RequesterMail) {
  if (mail.kind === "received" && process.env.MAIL_ON_CREATE === "false") return;
  const t = await loadTicket(ticketId);
  if (!t) return;
  if (!t.requester_email) {
    // E-mail is optional in the form. Worth noting when the requester misses the rating request.
    if (mail.kind === "resolved" || mail.kind === "cancelled")
      await createAdminClient().from("ticket_events").insert({
        ticket_id: ticketId, kind: "email_sent",
        body: `לא נשלח מייל (${MAIL_LABEL[mail.kind]}) – הפונה לא השאיר כתובת מייל`,
      });
    return;
  }

  const msg =
    mail.kind === "received" ? receivedEmail(t)
    : mail.kind === "resolved" ? resolvedEmail(t)
    : mail.kind === "transferred" ? transferredEmail(t, mail.teamName, mail.note)
    : cancelledEmail(t, mail.reason);

  const res = await sendMail(t.requester_email, msg.subject, msg.html, msg.text);
  await logMail(ticketId, `לפונה – ${MAIL_LABEL[mail.kind]}`, t.requester_email, res);
}

export async function emailTeam(ticketId: number, opts: { transferredFrom?: string; reopened?: boolean } = {}) {
  const db = createAdminClient();
  const t = await loadTicket(ticketId);
  if (!t) return;
  const { data: team } = await db.from("teams").select("name, notify_email").eq("slug", t.team).single();
  if (!team?.notify_email) return;

  let fromName: string | undefined;
  if (opts.transferredFrom) {
    const { data: from } = await db.from("teams").select("name").eq("slug", opts.transferredFrom).single();
    fromName = from?.name ?? opts.transferredFrom;
  }

  const msg = teamEmail(t, { teamName: team.name, transferredFrom: fromName, reopened: opts.reopened });
  const res = await sendMail(team.notify_email, msg.subject, msg.html, msg.text);
  await logMail(ticketId, `לצוות ${team.name}`, team.notify_email, res);
}
