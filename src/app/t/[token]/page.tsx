import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { STATUSES, STATUS_BAR, STATUS_STYLE, STATUS_TEXT, categoryLabel, formatDate, type Status } from "@/lib/constants";
import { reopenTicket, submitFeedback } from "./actions";
import { LiveRefresh } from "./live-refresh";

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
    .select("id, category, category_other, floor, room, status, cancel_reason, created_at, updated_at, team")
    .eq("tracking_token", token)
    .maybeSingle();
  if (!t) notFound();

  const { data: events } = await db
    .from("ticket_events")
    .select("id, kind, body, created_at")
    .eq("ticket_id", t.id)
    .eq("is_public", true)
    .order("created_at");

  // Contact details of the team currently handling the ticket (set by managers).
  const { data: team } = await db
    .from("teams")
    .select("name, contact_civil_phone, contact_red_phone, contact_voip, contact_note")
    .eq("slug", t.team)
    .maybeSingle();
  const hasContact = !!(team?.contact_civil_phone || team?.contact_red_phone || team?.contact_voip);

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
    <div className="relative flex-1">
    <main className="mx-auto w-full max-w-2xl px-4 pt-6 pb-12 sm:pt-10">
      <header className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="bg-brand-soft flex h-11 w-11 items-center justify-center rounded-2xl text-2xl shadow-lg shadow-violet-500/30">🛠️</div>
          <p className="text-brand text-xl font-extrabold">מעקב אחר הפנייה</p>
        </div>
        <div className="flex items-center gap-2">
          <LiveRefresh open={status !== "resolved" && status !== "cancelled"} />
          <ThemeToggle />
        </div>
      </header>
      {sp.new && (
        <Banner tone="green" title="הפנייה נשלחה בהצלחה ✓">
          מספר הפנייה שלך: <b>#{t.id}</b>. שמרו את הקישור לעמוד הזה (סימנייה / העתקה) כדי לעקוב אחר הטיפול.
        </Banner>
      )}
      {done === "feedback" && <Banner tone="green" title="תודה על המשוב! 🙏">הדירוג שלך נשמר ויעזור לנו להשתפר.</Banner>}
      {done === "reopen" && <Banner tone="green" title="הפנייה נפתחה מחדש">צוות ה-IT קיבל עדכון ויחזור לטפל בה.</Banner>}

      <div className="card space-y-5 overflow-hidden pt-0 sm:p-8 sm:pt-0">
        <div className={`-mx-5 h-1.5 sm:-mx-8 ${STATUS_BAR[status]}`} />
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-slate-500">פנייה #{t.id}</p>
            <h1 className="text-xl font-bold">{categoryLabel(t.category, t.category_other)}</h1>
          </div>
          <span className={`badge px-3 py-1 text-sm ${STATUS_STYLE[status]}`}>{STATUSES[status]}</span>
        </div>

        {status === "cancelled" ? (
          <div className="rounded-xl bg-red-50 p-3 text-sm text-red-900 ring-1 ring-red-200">
            <b>הפנייה בוטלה.</b> סיבת הביטול: <span className="whitespace-pre-wrap">{t.cancel_reason}</span>
          </div>
        ) : (
          <ol className="flex items-center gap-2 text-xs">
            {STEPS.map((s, i) => (
              <li key={s} className="flex flex-1 items-center gap-2">
                <span className={`h-2 flex-1 rounded-full ${i <= stepIndex ? STATUS_BAR[status] : "bg-slate-200"}`} />
                <span className={i <= stepIndex ? `font-semibold ${STATUS_TEXT[status]}` : "text-slate-400"}>{STATUSES[s]}</span>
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
                <li key={e.id} className={`rounded-xl p-3 text-sm ${EVENT_STYLE[e.kind] ?? "bg-slate-50"}`}>
                  <p className="mb-1 text-xs font-medium text-slate-500">
                    {EVENT_LABEL[e.kind] ?? "צוות ה-IT"}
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

      {hasContact && status !== "resolved" && status !== "cancelled" && (
        <section className="card mt-6 space-y-3">
          <h2 className="text-lg font-bold">צריכים ליצור קשר? 📞</h2>
          <p className="text-sm leading-relaxed text-slate-600">
            הפנייה שלך כבר אצלנו ובטיפול – אין צורך להתקשר מיד לאחר הפתיחה.
            אם הטיפול מתעכב, המצב הפך דחוף, או שיש פרט חשוב שלא הספקת לציין – נשמח לשמוע ממך.
            כדאי לציין את מספר הפנייה <b>#{t.id}</b>.
          </p>
          <div className="flex flex-col gap-2 rounded-xl bg-blue-50 p-4 ring-1 ring-blue-100 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
            <span className="font-semibold text-blue-900">צוות {team!.name}</span>
            {team!.contact_civil_phone && (
              <ContactItem label="טלפון" value={team!.contact_civil_phone} href={`tel:${team!.contact_civil_phone.replace(/[^\d+*#]/g, "")}`} />
            )}
            {team!.contact_red_phone && <ContactItem label="טלפון אדום" value={team!.contact_red_phone} />}
            {team!.contact_voip && <ContactItem label="VoIP" value={team!.contact_voip} />}
            {team!.contact_note && <span className="text-sm text-slate-600">🕘 {team!.contact_note}</span>}
          </div>
        </section>
      )}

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
        <details id="reopen" className="card mt-6" open={status === "cancelled" || sp.reopen === "1"}>
          <summary className="cursor-pointer font-semibold">
            {status === "cancelled" ? "לא קיבלת מענה? פתיחת הפנייה מחדש" : "הבעיה לא נפתרה? פתיחת הפנייה מחדש"}
          </summary>
          <form action={reopenTicket.bind(null, token)} className="mt-3 space-y-3">
            <textarea name="message" rows={3} required minLength={3} maxLength={2000} className="field" placeholder="ספר/י בקצרה מה עדיין לא תקין" />
            <button className="btn">פתיחה מחדש</button>
          </form>
        </details>
      )}

      <p className="mt-6 text-center text-sm">
        <Link href="/" className="text-blue-700 underline">פתיחת פנייה חדשה</Link>
      </p>
    </main>
    </div>
  );
}

const EVENT_LABEL: Record<string, string> = {
  reopen: "פתחת את הפנייה מחדש",
  cancel: "ביטול הפנייה",
  transfer: "הפנייה הועברה לצוות אחר",
};
const EVENT_STYLE: Record<string, string> = {
  reopen: "bg-amber-50",
  cancel: "bg-red-50",
  transfer: "bg-violet-50 ring-1 ring-violet-100",
};

// Red phone / VoIP are internal numbers (dialled from the office phone), so they are plain text;
// only the civilian number gets a tap-to-call link.
function ContactItem({ label, value, href }: { label: string; value: string; href?: string }) {
  const inner = (
    <>
      <span className="text-xs text-slate-500">{label}</span>
      <span className="font-semibold tracking-wide select-all" dir="ltr">{value}</span>
      {href && <span className="ms-auto text-xs font-semibold text-blue-700">חיוג 📞</span>}
    </>
  );
  const cls = "flex items-center gap-2 rounded-xl bg-surface px-3 py-2 ring-1 ring-blue-100";
  return href ? <a href={href} className={`${cls} transition hover:ring-blue-300`}>{inner}</a> : <span className={cls}>{inner}</span>;
}

function Banner({ tone, title, children }: { tone: "green"; title: string; children: React.ReactNode }) {
  return (
    <div className={`mb-6 rounded-2xl border p-5 shadow-sm ${tone === "green" ? "border-green-200 bg-green-50 text-green-900" : ""}`}>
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
