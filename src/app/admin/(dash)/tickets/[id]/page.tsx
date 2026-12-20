import { SLA_BREACH_LABEL } from "@/lib/sla";
import { detailRows } from "@/lib/details";
import { StatusSubmit } from "@/components/status-submit";
import { formatWorkHours } from "@/lib/duration";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { addComment, cancelTicket, transferTicket, updateTicket } from "../../actions";
import {
  categoryLabel, SETTABLE_STATUSES, STATUSES, STATUS_BAR, STATUS_STYLE, URGENCY_SHORT, URGENCY_STYLE, formatDate,
  type Status, type Urgency,
} from "@/lib/constants";

const KIND_LABEL: Record<string, string> = {
  note: "הערה פנימית",
  reply: "תשובה לפונה (גלויה)",
  transfer: "העברה בין צוותים",
  cancel: "ביטול (נשלח לפונה)",
  reopen: "הפונה פתח מחדש",
  email: "תקלת מייל",
  email_sent: "מייל",
};
const KIND_STYLE: Record<string, string> = {
  note: "border-amber-200 bg-amber-50",
  reply: "border-blue-200 bg-blue-50",
  transfer: "border-violet-200 bg-violet-50",
  cancel: "border-slate-300 bg-slate-100",
  reopen: "border-orange-200 bg-orange-50",
  email: "border-red-200 bg-red-50",
};
const SYSTEM_KINDS = ["status", "assign", "urgency", "email_sent"];

export default async function TicketPage({ params, searchParams }: PageProps<"/admin/tickets/[id]">) {
  const staff = await requireStaff();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const { error: errorMsg } = await searchParams;

  const supabase = await createClient();
  const [{ data: t }, { data: events }, { data: handlers }, { data: teams }] = await Promise.all([
    supabase.from("tickets").select("*, overdue, sla_age, sla_target").eq("id", id).maybeSingle(),
    supabase
      .from("ticket_events")
      .select("id, kind, body, is_public, created_at, technicians(full_name)")
      .eq("ticket_id", id)
      .order("created_at"),
    supabase.from("handlers").select("id, full_name, active").order("full_name"),
    supabase.from("teams").select("slug, name").order("slug"),
  ]);
  if (!t) notFound();

  // Requester rating – managers only (RLS returns nothing to technicians anyway).
  const { data: feedback } =
    staff.role === "manager"
      ? await supabase.from("ticket_feedback").select("rating, comment, created_at").eq("ticket_id", id).maybeSingle()
      : { data: null };

  let attachmentUrl: string | null = null;
  if (t.attachment_path) {
    const { data } = await supabase.storage.from("attachments").createSignedUrl(t.attachment_path, 600);
    attachmentUrl = data?.signedUrl ?? null;
  }

  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const status = t.status as Status;
  const urgency = t.urgency as Urgency;
  const teamName = teams?.find((x) => x.slug === t.team)?.name ?? t.team;
  const otherTeams = (teams ?? []).filter((x) => x.slug !== t.team);
  // Active names, plus the current one even if it was since deactivated.
  const handlerOptions = (handlers ?? []).filter((h) => h.active || h.id === t.handler_id);
  const statusOptions = status === "cancelled" ? [...SETTABLE_STATUSES, "cancelled" as Status] : SETTABLE_STATUSES;

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <Link href="/admin" className="text-sm text-blue-700 hover:underline">→ חזרה לרשימה</Link>
      {errorMsg && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{String(errorMsg)}</p>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="card space-y-4 overflow-hidden pt-0">
            <div className={`-mx-5 h-1.5 ${STATUS_BAR[status]}`} />
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm text-slate-500">פנייה #{t.id} · {formatDate(t.created_at)}</p>
                <h1 className="text-xl font-bold">{categoryLabel(t.category, t.category_other)}</h1>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="badge bg-violet-100 text-violet-800">צוות {teamName}</span>
                <span className={`badge ${URGENCY_STYLE[urgency]}`}>{URGENCY_SHORT[urgency]}</span>
                <span className={`badge px-3 py-1 text-sm ${STATUS_STYLE[status]}`}>{STATUSES[status]}</span>
              </div>
            </div>
            {(t.work_stopped || t.overdue) && (
              <div className="flex flex-wrap gap-2">
                {t.work_stopped && (
                  <span className="rounded-xl bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-800 ring-1 ring-red-200">🚨 זוהתה כתקלה משביתה לפי תיאור הפנייה</span>
                )}
                {t.overdue && (
                  <span className="rounded-xl bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-800 ring-1 ring-red-200">⏰ {SLA_BREACH_LABEL} – פתוחה {formatWorkHours(t.sla_age)}, היעד ל{urgency === "critical" ? "תקלה משביתה" : "פנייה שגרתית"} הוא {formatWorkHours(t.sla_target)}</span>
                )}
              </div>
            )}
            {detailRows(t.details).length > 0 && (
              <dl className="grid gap-x-6 gap-y-2 rounded-xl bg-violet-50/60 p-4 text-sm ring-1 ring-violet-100 sm:grid-cols-2">
                {detailRows(t.details).map(([k, val], i) => (
                  <div key={i} className="flex gap-2">
                    <dt className="shrink-0 text-slate-500">{k}:</dt>
                    <dd className="font-semibold break-words">{val}</dd>
                  </div>
                ))}
              </dl>
            )}
            <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm leading-relaxed ring-1 ring-slate-100">{t.description}</p>
            {attachmentUrl && (
              <a href={attachmentUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary">
                📎 צפייה בקובץ המצורף
              </a>
            )}
            {status === "cancelled" && t.cancel_reason && (
              <p className="rounded-xl bg-red-50 p-3 text-sm text-red-900 ring-1 ring-red-200"><b>סיבת הביטול:</b> {t.cancel_reason}</p>
            )}
          </div>

          <div className="card">
            <h2 className="mb-3 font-semibold">היסטוריה והערות</h2>
            <ul className="space-y-3">
              {events?.map((e) => {
                const author =
                  (e.technicians as unknown as { full_name: string } | null)?.full_name ??
                  (e.kind === "reopen" ? t.requester_name : "מערכת");
                if (SYSTEM_KINDS.includes(e.kind)) {
                  return (
                    <li key={e.id} className="text-xs text-slate-500">
                      {author}: {e.body} · {formatDate(e.created_at)}
                    </li>
                  );
                }
                return (
                  <li key={e.id} className={`rounded-xl border p-3 text-sm ${KIND_STYLE[e.kind] ?? ""}`}>
                    <p className="mb-1 text-xs font-medium text-slate-600">{author} · {KIND_LABEL[e.kind] ?? e.kind}</p>
                    <p className="whitespace-pre-wrap">{e.body}</p>
                    <p className="mt-1 text-xs text-slate-400">{formatDate(e.created_at)}</p>
                  </li>
                );
              })}
              {!events?.length && <li className="text-sm text-slate-500">אין עדיין פעילות.</li>}
            </ul>

            <form action={addComment.bind(null, t.id)} className="mt-4 space-y-2 border-t pt-4">
              <textarea id="comment" name="body" rows={3} className="field" placeholder="כתבו הערה או תשובה… (ללא מידע מסווג)" required maxLength={5000} />
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="is_public" className="h-4 w-4" />
                  שליחה כתשובה לפונה (תוצג בעמוד המעקב שלו)
                </label>
                <button className="btn">הוספה</button>
              </div>
            </form>
          </div>
        </div>

        <aside className="space-y-4">
          <form
            action={updateTicket.bind(null, t.id)}
            key={`${status}-${urgency}-${t.handler_id}`}
            className="card space-y-3"
          >
            <h2 className="font-semibold">טיפול</h2>
            <div>
              <label className="label" htmlFor="status">סטטוס</label>
              <select id="status" name="status" defaultValue={status} className="field">
                {statusOptions.map((k) => <option key={k} value={k}>{STATUSES[k]}</option>)}
              </select>
              <p className="mt-1 text-xs text-slate-500">סימון &quot;טופלה&quot; שולח לפונה מייל עם בקשה לדירוג.</p>
            </div>
            <div>
              <label className="label" htmlFor="urgency">דחיפות</label>
              <select id="urgency" name="urgency" defaultValue={urgency} className="field">
                {Object.entries(URGENCY_SHORT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="handler_id">גורם מטפל</label>
              <select id="handler_id" name="handler_id" defaultValue={t.handler_id ?? ""} className="field">
                <option value="">— לא משויך —</option>
                {handlerOptions.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
              </select>
            </div>
            <StatusSubmit current={status} />
          </form>

          {otherTeams.length > 0 && (
            <form action={transferTicket.bind(null, t.id)} className="card space-y-3">
              <h2 className="font-semibold">העברה לצוות אחר</h2>
              {otherTeams.length === 1 ? (
                <input type="hidden" name="team" value={otherTeams[0].slug} />
              ) : (
                <select name="team" className="field" required defaultValue="">
                  <option value="" disabled>בחרו צוות…</option>
                  {otherTeams.map((x) => <option key={x.slug} value={x.slug}>{x.name}</option>)}
                </select>
              )}
              <textarea
                name="note"
                rows={2}
                required
                minLength={3}
                maxLength={2000}
                className="field"
                placeholder="הערת העברה (חובה) – למה מעבירים?"
              />
              <p className="text-xs text-slate-500">👁️ ההערה תוצג לפונה בדף המעקב ותישלח אליו במייל.</p>
              <button className="btn w-full bg-violet-600 hover:bg-violet-700">
                העברה לצוות {otherTeams.length === 1 ? otherTeams[0].name : ""}
              </button>
            </form>
          )}

          {status !== "cancelled" && (
            <details className="card">
              <summary className="cursor-pointer font-semibold text-red-700">ביטול פנייה</summary>
              <form action={cancelTicket.bind(null, t.id)} className="mt-3 space-y-3">
                <textarea
                  name="reason"
                  rows={3}
                  required
                  minLength={3}
                  maxLength={2000}
                  className="field"
                  placeholder="סיבת הביטול (חובה) – תישלח לפונה במייל"
                />
                <div>
                  <label className="label" htmlFor="cancel_handler">גורם מטפל <span className="text-red-600">*</span></label>
                  <select id="cancel_handler" name="handler_id" defaultValue={t.handler_id ?? ""} className="field" required>
                    <option value="" disabled>בחרו גורם מטפל…</option>
                    {handlerOptions.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
                  </select>
                </div>
                <button className="btn w-full bg-red-600 hover:bg-red-700">ביטול הפנייה ושליחת מייל לפונה</button>
              </form>
            </details>
          )}

          {feedback && (
            <div className="card space-y-1 border-amber-200 bg-amber-50 text-sm">
              <h2 className="font-semibold">משוב הפונה <span className="text-xs font-normal text-slate-500">(גלוי למנהלים בלבד)</span></h2>
              <p className="text-xl text-amber-500">{"★".repeat(feedback.rating)}<span className="text-slate-300">{"★".repeat(5 - feedback.rating)}</span></p>
              {feedback.comment && <p className="whitespace-pre-wrap">{feedback.comment}</p>}
              <p className="text-xs text-slate-500">{formatDate(feedback.created_at)}</p>
            </div>
          )}

          <div className="card space-y-2 text-sm">
            <h2 className="font-semibold">פרטי הפונה</h2>
            <Row k="שם מלא" v={t.requester_name} />
            <Row k="טלפון" v={t.requester_phone} ltr link={`tel:${t.requester_phone}`} />
            <Row k="מייל" v={t.requester_email} ltr link={t.requester_email ? `mailto:${t.requester_email}?subject=${encodeURIComponent(`פנייה #${t.id}`)}` : undefined} />
            <Row k="קומה" v={t.floor} />
            <Row k="חדר / אזור" v={t.room} />
            <Row k="תגובה ראשונה" v={formatDate(t.first_response_at)} />
            <Row k="טופלה" v={formatDate(t.resolved_at)} />
            {!t.requester_email && (
              <p className="rounded bg-amber-50 p-2 text-xs text-amber-900">הפונה לא השאיר מייל – הודעות סיום/ביטול לא יישלחו.</p>
            )}
            <p className="pt-2 text-xs text-slate-500">
              קישור מעקב לפונה:
              <span className="mt-1 block break-all rounded bg-slate-100 p-2 font-mono" dir="ltr">{site}/t/{t.tracking_token}</span>
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Row({ k, v, ltr, link }: { k: string; v: string | null; ltr?: boolean; link?: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-slate-500">{k}</span>
      {v && link ? (
        <a href={link} className="text-blue-700 hover:underline" dir={ltr ? "ltr" : undefined}>{v}</a>
      ) : (
        <span className="text-left font-medium" dir={ltr ? "ltr" : undefined}>{v ?? "—"}</span>
      )}
    </div>
  );
}
