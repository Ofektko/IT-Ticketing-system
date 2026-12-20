import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { ORG } from "./org";
import { categoryLabel } from "./constants";
import { log } from "./log";

/**
 * Plain SMTP: works with any mailbox (a dedicated Gmail account with an App
 * Password, the organization's mail server, etc.). No vendor lock-in.
 * If SMTP_HOST is not set, e-mails are only logged (handy in development).
 */
let transporter: Transporter | null = null;
function getTransport() {
  if (!process.env.SMTP_HOST) return null;
  transporter ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === "true", // true for port 465
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
    connectionTimeout: 8000,
    socketTimeout: 10000,
  });
  return transporter;
}

export async function sendMail(to: string, subject: string, html: string, text: string) {
  const t = getTransport();
  if (!t) {
    log.info("mail.skipped", { reason: "SMTP not configured", subject });
    return { ok: true as const, skipped: true };
  }
  try {
    await t.sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to,
      subject,
      html,
      text,
    });
    return { ok: true as const, skipped: false };
  } catch (err) {
    // No recipient address in the log; the ticket timeline records who it was for.
    log.error("mail.failed", { subject, error: err });
    return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
  }
}

// ---------------------------------------------------------------- templates

const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? "";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(body: string) {
  return `<!doctype html><html lang="he" dir="rtl"><body style="margin:0;background:#f1f5f9;padding:24px 0">
<div dir="rtl" style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#0f172a;text-align:right">
${body}
<p style="margin-top:28px;color:#64748b;font-size:13px">${esc(ORG.shortName)}<br>הודעה זו נשלחה אוטומטית ממערכת הפניות.</p>
</div></body></html>`;
}

const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:bold">${label}</a>`;

const smallButton = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;border:1px solid #cbd5e1;color:#334155;text-decoration:none;padding:6px 14px;border-radius:8px;font-size:13px;font-weight:bold">${label}</a>`;

type TicketInfo = {
  id: number;
  tracking_token: string;
  requester_name: string;
  category: string;
  category_other: string | null;
};

const firstName = (full: string) => full.trim().split(/\s+/)[0];

/** Sent to the requester right after submitting (if they gave an e-mail). */
export function receivedEmail(t: TicketInfo) {
  const link = `${site()}/t/${t.tracking_token}`;
  const subject = `פנייתך התקבלה (פנייה מס' ${t.id})`;
  const html = layout(`
<h2 style="margin:0 0 12px">שלום ${esc(firstName(t.requester_name))},</h2>
<p>פנייתך בנושא <b>${esc(categoryLabel(t.category, t.category_other))}</b> התקבלה ונרשמה במערכת תחת מספר <b>${t.id}</b>.</p>
<p>ניתן לעקוב אחר סטטוס הטיפול בכל שלב:</p>
<p>${button(link, "מעקב אחר הפנייה")}</p>`);
  const text = `שלום ${firstName(t.requester_name)},\nפנייתך התקבלה (מס' ${t.id}).\nמעקב: ${link}`;
  return { subject, html, text };
}

/** Sent when a ticket is marked resolved – 1–5 star rating, plus a one-click way back if it isn't fixed. */
export function resolvedEmail(t: TicketInfo) {
  const base = `${site()}/t/${t.tracking_token}`;
  const stars = [1, 2, 3, 4, 5]
    .map(
      (n) =>
        `<a href="${base}?rate=${n}#feedback" style="display:inline-block;text-decoration:none;font-size:30px;color:#f59e0b;padding:0 4px" title="${n}">★<span style="display:block;font-size:12px;color:#64748b;text-align:center">${n}</span></a>`,
    )
    .join("");
  const subject = `שמחנו לטפל בפנייתך! (פנייה מס' ${t.id})`;
  const html = layout(`
<h2 style="margin:0 0 12px">שמחנו לטפל בפנייתך! 🎉</h2>
<p>היי ${esc(firstName(t.requester_name))}, פנייה מס' <b>${t.id}</b> (${esc(categoryLabel(t.category, t.category_other))}) טופלה.</p>
<p style="margin-bottom:4px"><b>איך היה השירות?</b></p>
<div style="direction:ltr;text-align:center;margin:8px 0 16px">${stars}</div>
<p>רוצה לשתף אותנו במשהו שחשוב לך שנדע? <a href="${base}#feedback" style="color:#2563eb;font-weight:bold">לכתיבת משוב</a></p>
<p style="color:#64748b;font-size:13px;margin-bottom:6px">הבעיה לא נפתרה?</p>
<p style="margin-top:0">${smallButton(`${base}?reopen=1#reopen`, "↻ פתיחה מחדש")}</p>`);
  const text = `שמחנו לטפל בפנייתך! 🎉\nהיי ${firstName(t.requester_name)}, פנייה מס' ${t.id} טופלה.\nדירוג השירות ומשוב (משהו שחשוב לך שנדע): ${base}#feedback\nהבעיה לא נפתרה? פתיחה מחדש: ${base}?reopen=1#reopen`;
  return { subject, html, text };
}

/** Sent when a ticket is cancelled – includes the technician's reason. */
export function cancelledEmail(t: TicketInfo, reason: string) {
  const link = `${site()}/t/${t.tracking_token}?reopen=1#reopen`;
  const subject = `הפנייה בוטלה (פנייה מס' ${t.id})`;
  const html = layout(`
<p style="margin-top:0">היי ${esc(firstName(t.requester_name))}, פנייה מס' <b>${t.id}</b> (${esc(categoryLabel(t.category, t.category_other))}) בוטלה.</p>
<p style="background:#f8fafc;border-right:4px solid #94a3b8;padding:10px 14px;margin:12px 0"><b>סיבה:</b> ${esc(reason).replace(/\n/g, "<br>")}</p>
<p style="color:#64748b;font-size:13px;margin-bottom:6px">עדיין צריך עזרה?</p>
<p style="margin-top:0">${smallButton(link, "↻ פתיחה מחדש")}</p>`);
  const text = `היי ${firstName(t.requester_name)}, פנייה מס' ${t.id} בוטלה.\nסיבה: ${reason}\nפתיחה מחדש: ${link}`;
  return { subject, html, text };
}

/** Sent when a ticket moves to another team – includes the technician's transfer note. */
export function transferredEmail(t: TicketInfo, teamName: string, note: string) {
  const link = `${site()}/t/${t.tracking_token}`;
  const subject = `עדכון בפנייתך: הועברה לצוות ${teamName} (פנייה מס' ${t.id})`;
  const html = layout(`
<h2 style="margin:0 0 12px">היי ${esc(firstName(t.requester_name))},</h2>
<p>פנייתך (מס' <b>${t.id}</b>, ${esc(categoryLabel(t.category, t.category_other))}) הועברה לטיפול <b>צוות ${esc(teamName)}</b>.</p>
<p style="background:#f5f3ff;border-right:4px solid #8b5cf6;padding:10px 14px;margin:12px 0"><b>הערת הצוות:</b><br>${esc(note).replace(/\n/g, "<br>")}</p>
<p>אין צורך לפתוח פנייה חדשה – הטיפול ממשיך באותה פנייה.</p>
<p>${button(link, "מעקב אחר הפנייה")}</p>`);
  const text = `היי ${firstName(t.requester_name)},\nפנייתך (מס' ${t.id}) הועברה לצוות ${teamName}.\nהערת הצוות: ${note}\nמעקב: ${link}`;
  return { subject, html, text };
}

/** Sent to a team mailbox when a ticket arrives (new or transferred). */
export function teamEmail(
  t: TicketInfo & { requester_phone: string; floor: string; room: string },
  opts: { teamName: string; transferredFrom?: string; reopened?: boolean },
) {
  const link = `${site()}/admin/tickets/${t.id}`;
  const what = opts.transferredFrom
    ? `הועברה מצוות ${opts.transferredFrom}`
    : opts.reopened ? "הפונה פתח מחדש פנייה" : "פנייה חדשה";
  const subject = `[${opts.teamName}] ${what} #${t.id}: ${categoryLabel(t.category, t.category_other)}`;
  const html = layout(`
<h2 style="margin:0 0 12px">${esc(what)} לצוות ${esc(opts.teamName)}</h2>
<table style="border-collapse:collapse;font-size:14px">
<tr><td style="padding:3px 0 3px 16px;color:#64748b">מס' פנייה</td><td><b>${t.id}</b></td></tr>
<tr><td style="padding:3px 0 3px 16px;color:#64748b">סוג</td><td>${esc(categoryLabel(t.category, t.category_other))}</td></tr>
<tr><td style="padding:3px 0 3px 16px;color:#64748b">פונה</td><td>${esc(t.requester_name)}</td></tr>
<tr><td style="padding:3px 0 3px 16px;color:#64748b">טלפון</td><td dir="ltr" style="text-align:right">${esc(t.requester_phone)}</td></tr>
<tr><td style="padding:3px 0 3px 16px;color:#64748b">מיקום</td><td>קומה ${esc(t.floor)} · ${esc(t.room)}</td></tr>
</table>
<p style="margin-top:16px">${button(link, "פתיחת הפנייה במערכת")}</p>
<p style="color:#64748b;font-size:13px">תיאור הפנייה${opts.transferredFrom ? " והערת ההעברה" : ""} זמינים במערכת בלבד.</p>`);
  const text = `${what} #${t.id} לצוות ${opts.teamName}\n${link}`;
  return { subject, html, text };
}
