import "server-only";
import { createAdminClient } from "./supabase/admin";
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

async function logFailure(ticketId: number, what: string, error: string) {
  await createAdminClient()
    .from("ticket_events")
    .insert({ ticket_id: ticketId, kind: "email", body: `שליחת מייל (${what}) נכשלה: ${error}`.slice(0, 1000) });
}

type RequesterMail =
  | { kind: "received" }
  | { kind: "resolved" }
  | { kind: "cancelled"; reason: string }
  | { kind: "transferred"; teamName: string; note: string };

export async function emailRequester(ticketId: number, mail: RequesterMail) {
  if (mail.kind === "received" && process.env.MAIL_ON_CREATE === "false") return;
  const t = await loadTicket(ticketId);
  if (!t?.requester_email) return; // e-mail is optional in the form

  const msg =
    mail.kind === "received" ? receivedEmail(t)
    : mail.kind === "resolved" ? resolvedEmail(t)
    : mail.kind === "transferred" ? transferredEmail(t, mail.teamName, mail.note)
    : cancelledEmail(t, mail.reason);

  const res = await sendMail(t.requester_email, msg.subject, msg.html, msg.text);
  if (!res.ok) await logFailure(ticketId, `לפונה – ${mail.kind}`, res.error);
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
  if (!res.ok) await logFailure(ticketId, `לצוות ${team.name}`, res.error);
}
