import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { STATUSES, STATUS_STYLE, categoryLabel, formatDate, type Status } from "@/lib/constants";
import { reopenTicket, submitFeedback } from "./actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STEPS: Status[] = ["new", "in_progress", "resolved"];

export const metadata = { title: "מעקב פנייה" };

export default async function TrackPage({ params, searchParams }: PageProps<"/t/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  if (!UUID.test(token)) notFound();

  const db = createAdminClient();
  // Only safe, non-internal fields are selected for the public page.
  const { data: t } = await db
    .from("tickets")
    .select("id, category, category_other, floor, room, status, cancel_reason, created_at, updated_at")
    .eq("tracking_token", token)
    .maybeSingle();
  if (!t) notFound();

  const { data: events } = await db
    .from("ticket_events")
    .select("id, kind, body, created_at")
    .eq("ticket_id", t.id)
    .eq("is_public", true)
    .order("created_at");

  const { data: myFeedback } = await db
    .from("ticket_feedback")
    .select("rating")
    .eq("ticket_id", t.id)
    .maybeSingle();
  const rating = myFeedback?.rating ?? null;

  const status = t.status as Status;
  const stepIndex = status === "waiting" ? 1 : status === "cancelled" ? -1 : STEPS.indexOf(status);
  const presetRating = Number(sp.rate) || 0;
  const done = sp.done;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10">
      {sp.new && (
        <Banner tone="green" title="הפנייה נשלחה בהצלחה ✓">
          מספר הפנייה שלך: <b>#{t.id}</b>. שמרו את הקישור לעמוד הזה (סימנייה / העתקה) כדי לעקוב אחר הטיפול.
        </Banner>
      )}
      {done === "feedback" && <Banner tone="green" title="תודה על המשוב! 🙏">הדירוג שלך נשמר ויעזור לנו להשתפר.</Banner>}
      {done === "reopen" && <Banner tone="green" title="הפנייה נפתחה מחדש">צוות ה-IT קיבל עדכון ויחזור לטפל בה.</Banner>}

      <div className="card space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-slate-500">פנייה #{t.id}</p>
            <h1 className="text-xl font-bold">{categoryLabel(t.category, t.category_other)}</h1>
          </div>
          <span className={`badge ${STATUS_STYLE[status]}`}>{STATUSES[status]}</span>
        </div>

        {status === "cancelled" ? (
          <div className="rounded-lg bg-slate-100 p-3 text-sm">
            <b>הפנייה בוטלה.</b> סיבת הביטול: <span className="whitespace-pre-wrap">{t.cancel_reason}</span>
          </div>
        ) : (
          <ol className="flex items-center gap-2 text-xs">
            {STEPS.map((s, i) => (
              <li key={s} className="flex flex-1 items-center gap-2">
                <span className={`h-2 flex-1 rounded-full ${i <= stepIndex ? "bg-blue-600" : "bg-slate-200"}`} />
                <span className={i <= stepIndex ? "font-semibold text-blue-700" : "text-slate-400"}>{STATUSES[s]}</span>
              </li>
            ))}
          </ol>
        )}
        {status === "waiting" && (
          <p className="rounded-lg bg-purple-50 p-3 text-sm text-purple-900">
            הטכנאי ממתין למידע או לפעולה מצדך – ראו את ההודעות למטה.
          </p>
        )}

        <dl className="grid grid-cols-2 gap-3 text-sm">
          <Info k="קומה" v={t.floor} />
          <Info k="חדר / אזור" v={t.room} />
          <Info k="נפתחה" v={formatDate(t.created_at)} />
          <Info k="עדכון אחרון" v={formatDate(t.updated_at)} />
        </dl>

        <section>
          <h2 className="mb-2 font-semibold">עדכונים</h2>
          {events?.length ? (
            <ul className="space-y-2">
              {events.map((e) => (
                <li key={e.id} className={`rounded-lg p-3 text-sm ${e.kind === "reopen" ? "bg-amber-50" : "bg-slate-50"}`}>
                  <p className="mb-1 text-xs font-medium text-slate-500">
                    {e.kind === "reopen" ? "פתחת את הפנייה מחדש" : e.kind === "cancel" ? "ביטול הפנייה" : "צוות ה-IT"}
                  </p>
                  <p className="whitespace-pre-wrap">{e.body}</p>
                  <p className="mt-1 text-xs text-slate-500">{formatDate(e.created_at)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">עדיין אין עדכונים.</p>
          )}
        </section>
      </div>

      {status === "resolved" && !rating && (
        <form id="feedback" action={submitFeedback.bind(null, token)} className="card mt-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold">שמחנו לטפל בפנייתך!</h2>
            <p className="text-sm text-slate-600">נודה לך אם תדרג/י את השירות שקיבלת.</p>
          </div>
          <fieldset>
            <legend className="label">דירוג השירות *</legend>
            <div className="flex gap-2" dir="ltr">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="flex cursor-pointer flex-col items-center rounded-lg border border-slate-200 px-3 py-2 hover:bg-amber-50 has-[:checked]:border-amber-400 has-[:checked]:bg-amber-50">
                  <input type="radio" name="rating" value={n} defaultChecked={n === presetRating} required className="sr-only" />
                  <span className="text-2xl text-amber-500">{"★".repeat(n)}</span>
                  <span className="text-xs text-slate-500">{n}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="feedback-text" className="label">שתף/י אותנו במשהו שחשוב לך שנדע</label>
            <textarea id="feedback-text" name="feedback" rows={3} maxLength={2000} className="field" />
          </div>
          <button className="btn">שליחת משוב</button>
        </form>
      )}
      {status === "resolved" && rating && (
        <p className="mt-6 text-center text-sm text-slate-600">דירגת את השירות: <span className="text-amber-500">{"★".repeat(rating)}</span> · תודה!</p>
      )}

      {(status === "cancelled" || status === "resolved") && (
        <details id="reopen" className="card mt-6" open={status === "cancelled"}>
          <summary className="cursor-pointer font-semibold">
            {status === "cancelled" ? "לא קיבלת מענה? פתיחת הפנייה מחדש" : "הבעיה לא נפתרה? פתיחת הפנייה מחדש"}
          </summary>
          <form action={reopenTicket.bind(null, token)} className="mt-3 space-y-3">
            <textarea name="message" rows={3} required minLength={3} maxLength={2000} className="field" placeholder="ספר/י בקצרה מה עדיין לא תקין (ללא מידע מסווג)" />
            <button className="btn">פתיחה מחדש</button>
          </form>
        </details>
      )}

      <p className="mt-6 text-center text-sm">
        <Link href="/" className="text-blue-700 underline">פתיחת פנייה חדשה</Link>
      </p>
    </main>
  );
}

function Banner({ tone, title, children }: { tone: "green"; title: string; children: React.ReactNode }) {
  return (
    <div className={`mb-6 rounded-xl border p-5 ${tone === "green" ? "border-green-200 bg-green-50 text-green-900" : ""}`}>
      <p className="text-lg font-semibold">{title}</p>
      <p className="mt-1 text-sm">{children}</p>
    </div>
  );
}

function Info({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-slate-500">{k}</dt>
      <dd className="font-medium">{v}</dd>
    </div>
  );
}
