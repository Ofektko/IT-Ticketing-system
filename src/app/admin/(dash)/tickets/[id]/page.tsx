import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { addComment, updateTicket } from "../../actions";
import {
  CATEGORIES, STATUSES, STATUS_STYLE, URGENCY_SHORT, URGENCY_STYLE, formatDate,
  type Category, type Status, type Urgency,
} from "@/lib/constants";

export default async function TicketPage({ params }: PageProps<"/admin/tickets/[id]">) {
  await requireStaff();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();

  const supabase = await createClient();
  const [{ data: t }, { data: events }, { data: techs }] = await Promise.all([
    supabase.from("tickets").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("ticket_events")
      .select("id, kind, body, is_public, created_at, technicians(full_name)")
      .eq("ticket_id", id)
      .order("created_at"),
    supabase.from("technicians").select("id, full_name").eq("active", true).order("full_name"),
  ]);
  if (!t) notFound();

  let attachmentUrl: string | null = null;
  if (t.attachment_path) {
    const { data } = await supabase.storage.from("attachments").createSignedUrl(t.attachment_path, 600);
    attachmentUrl = data?.signedUrl ?? null;
  }

  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const status = t.status as Status;
  const urgency = t.urgency as Urgency;

  return (
    <div className="space-y-4">
      <Link href="/admin" className="text-sm text-blue-700 hover:underline">→ חזרה לרשימה</Link>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="card space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm text-slate-500">קריאה #{t.id} · {formatDate(t.created_at)}</p>
                <h1 className="text-xl font-bold">{t.subject}</h1>
              </div>
              <div className="flex gap-2">
                <span className={`badge ${URGENCY_STYLE[urgency]}`}>{URGENCY_SHORT[urgency]}</span>
                <span className={`badge ${STATUS_STYLE[status]}`}>{STATUSES[status]}</span>
              </div>
            </div>
            <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm leading-relaxed">{t.description}</p>
            {attachmentUrl && (
              <a href={attachmentUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary">
                📎 צפייה בקובץ המצורף
              </a>
            )}
          </div>

          <div className="card">
            <h2 className="mb-3 font-semibold">היסטוריה ותגובות</h2>
            <ul className="space-y-3">
              {events?.map((e) => {
                const author = (e.technicians as unknown as { full_name: string } | null)?.full_name ?? "מערכת";
                const isSystem = ["status", "assign", "urgency"].includes(e.kind);
                return (
                  <li key={e.id} className={
                    isSystem ? "text-xs text-slate-500"
                      : `rounded-lg p-3 text-sm ${e.is_public ? "border border-blue-200 bg-blue-50" : "border border-amber-200 bg-amber-50"}`
                  }>
                    {!isSystem && (
                      <p className="mb-1 text-xs font-medium text-slate-600">
                        {author} · {e.is_public ? "תשובה לפונה (גלויה)" : "הערה פנימית"}
                      </p>
                    )}
                    <p className="whitespace-pre-wrap">{isSystem ? `${author}: ${e.body}` : e.body}</p>
                    <p className="mt-1 text-xs text-slate-400">{formatDate(e.created_at)}</p>
                  </li>
                );
              })}
              {!events?.length && <li className="text-sm text-slate-500">אין עדיין פעילות.</li>}
            </ul>

            <form action={addComment.bind(null, t.id)} className="mt-4 space-y-2 border-t pt-4">
              <textarea name="body" rows={3} className="field" placeholder="כתבו הערה או תשובה…" required maxLength={5000} />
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
            key={`${status}-${urgency}-${t.assigned_to}`}
            className="card space-y-3"
          >
            <h2 className="font-semibold">טיפול</h2>
            <div>
              <label className="label" htmlFor="status">סטטוס</label>
              <select id="status" name="status" defaultValue={status} className="field">
                {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="urgency">דחיפות</label>
              <select id="urgency" name="urgency" defaultValue={urgency} className="field">
                {Object.entries(URGENCY_SHORT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="assigned_to">מטפל</label>
              <select id="assigned_to" name="assigned_to" defaultValue={t.assigned_to ?? ""} className="field">
                <option value="">— לא משויך —</option>
                {techs?.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
              </select>
            </div>
            <button className="btn w-full">שמירה</button>
          </form>

          <div className="card space-y-2 text-sm">
            <h2 className="font-semibold">פרטי הפונה</h2>
            <Row k="שם" v={t.requester_name} />
            <Row k="טלפון" v={t.requester_phone} ltr link={t.requester_phone ? `tel:${t.requester_phone}` : undefined} />
            <Row k="מייל" v={t.requester_email} ltr link={t.requester_email ? `mailto:${t.requester_email}?subject=${encodeURIComponent(`קריאה #${t.id}: ${t.subject}`)}` : undefined} />
            <Row k="מחלקה" v={t.department} />
            <Row k="מיקום" v={t.location} />
            <Row k="קטגוריה" v={CATEGORIES[t.category as Category]} />
            <Row k="תגובה ראשונה" v={formatDate(t.first_response_at)} />
            <Row k="נפתרה" v={formatDate(t.resolved_at)} />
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
