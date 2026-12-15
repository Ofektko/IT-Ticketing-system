import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  CATEGORIES, STATUSES, STATUS_STYLE, URGENCY_SHORT, formatDate,
  type Category, type Status, type Urgency,
} from "@/lib/constants";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STEPS: Status[] = ["new", "in_progress", "resolved"];

export const metadata = { title: "מעקב קריאה" };

export default async function TrackPage({ params, searchParams }: PageProps<"/t/[token]">) {
  const { token } = await params;
  const { new: isNew } = await searchParams;
  if (!UUID.test(token)) notFound();

  const db = createAdminClient();
  // Only safe, non-internal fields are selected for the public page.
  const { data: t } = await db
    .from("tickets")
    .select("id, subject, category, urgency, status, created_at, updated_at, resolved_at")
    .eq("tracking_token", token)
    .maybeSingle();
  if (!t) notFound();

  const { data: replies } = await db
    .from("ticket_events")
    .select("id, body, created_at")
    .eq("ticket_id", t.id)
    .eq("is_public", true)
    .order("created_at");

  const status = t.status as Status;
  const stepIndex = status === "closed" ? 2 : status === "waiting" ? 1 : STEPS.indexOf(status);

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10">
      {isNew && (
        <div className="mb-6 rounded-xl border border-green-200 bg-green-50 p-5 text-green-900">
          <p className="text-lg font-semibold">הקריאה נשלחה בהצלחה ✓</p>
          <p className="mt-1 text-sm">
            מספר הקריאה שלך: <b>#{t.id}</b>. שמרו את הקישור לעמוד הזה (סימנייה / העתקה) כדי לעקוב אחר הטיפול.
          </p>
        </div>
      )}

      <div className="card space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-slate-500">קריאה #{t.id}</p>
            <h1 className="text-xl font-bold">{t.subject}</h1>
          </div>
          <span className={`badge ${STATUS_STYLE[status]}`}>{STATUSES[status]}</span>
        </div>

        <ol className="flex items-center gap-2 text-xs">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2">
              <span className={`h-2 flex-1 rounded-full ${i <= stepIndex ? "bg-blue-600" : "bg-slate-200"}`} />
              <span className={i <= stepIndex ? "font-semibold text-blue-700" : "text-slate-400"}>{STATUSES[s]}</span>
            </li>
          ))}
        </ol>
        {status === "waiting" && (
          <p className="rounded-lg bg-purple-50 p-3 text-sm text-purple-900">
            הטכנאי ממתין למידע או לפעולה מצדך – ראו את ההודעות למטה.
          </p>
        )}

        <dl className="grid grid-cols-2 gap-3 text-sm">
          <Info k="קטגוריה" v={CATEGORIES[t.category as Category]} />
          <Info k="דחיפות" v={URGENCY_SHORT[t.urgency as Urgency]} />
          <Info k="נפתחה" v={formatDate(t.created_at)} />
          <Info k="עדכון אחרון" v={formatDate(t.updated_at)} />
        </dl>

        <section>
          <h2 className="mb-2 font-semibold">הודעות מצוות המחשוב</h2>
          {replies?.length ? (
            <ul className="space-y-2">
              {replies.map((r) => (
                <li key={r.id} className="rounded-lg bg-slate-50 p-3 text-sm">
                  <p className="whitespace-pre-wrap">{r.body}</p>
                  <p className="mt-1 text-xs text-slate-500">{formatDate(r.created_at)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">עדיין אין הודעות.</p>
          )}
        </section>
      </div>

      <p className="mt-6 text-center text-sm">
        <Link href="/" className="text-blue-700 underline">פתיחת קריאה חדשה</Link>
      </p>
    </main>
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
