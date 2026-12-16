import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { categoryLabel } from "@/lib/constants";
import { formatDay, formatHours, todayIL } from "@/lib/duration";

export const metadata = { title: "ניתוח נתונים" };

type Stat = { avg: number | null; median: number | null; n: number };
type HandlerRow = {
  id: number; full_name: string; active: boolean; resolved: number; cancelled: number;
  avg_handling: number | null; median_handling: number | null; avg_rating: number | null; ratings: number;
};
type Analytics = {
  opened: number; resolved: number; cancelled: number; unassigned_closed: number; min_sample: number;
  handling: Stat; total: Stat; rating: { avg: number | null; n: number };
  categories: { category: string; count: number }[];
  handlers: HandlerRow[];
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function presets() {
  const today = todayIL();
  const [y, m] = today.split("-");
  return [
    { label: "היום", from: today, to: today },
    { label: "7 ימים", from: todayIL(-6), to: today },
    { label: "30 ימים", from: todayIL(-29), to: today },
    { label: "החודש", from: `${y}-${m}-01`, to: today },
    { label: "90 ימים", from: todayIL(-89), to: today },
    { label: "השנה", from: `${y}-01-01`, to: today },
  ];
}

export default async function AnalyticsPage({ searchParams }: PageProps<"/admin/analytics">) {
  const staff = await requireStaff();
  if (staff.role !== "manager") redirect("/admin");

  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) ?? "";
  let from = DATE.test(one("from")) ? one("from") : todayIL(-29);
  let to = DATE.test(one("to")) ? one("to") : todayIL();
  if (from > to) [from, to] = [to, from];
  const team = one("team");

  const supabase = await createClient();
  const [{ data: teams }, { data: raw, error }] = await Promise.all([
    supabase.from("teams").select("slug, name").order("slug"),
    supabase.rpc("analytics", { p_from: from, p_to: to, p_team: team || null }),
  ]);
  const teamName = (teams ?? []).find((t) => t.slug === team)?.name;
  const a = raw as Analytics | null;
  const qs = (over: Record<string, string>) => `/admin/analytics?${new URLSearchParams({ from, to, team, ...over })}`;

  const best = (a?.handlers ?? [])
    .filter((h) => h.resolved >= (a?.min_sample ?? 5) && h.avg_handling != null)
    .sort((x, y) => Number(x.avg_handling) - Number(y.avg_handling))
    .slice(0, 5);
  const maxCat = Math.max(1, ...(a?.categories ?? []).map((c) => c.count));
  const maxResolved = Math.max(1, ...(a?.handlers ?? []).map((h) => h.resolved));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">ניתוח נתונים</h1>
          <p className="text-sm text-slate-600">
            {formatDay(from)} – {formatDay(to)} · {teamName ? `צוות ${teamName}` : "כל הצוותים"}
          </p>
        </div>
        <span className="badge bg-amber-100 text-amber-800">מנהלים בלבד</span>
      </div>

      {/* Filters: one row above everything they control */}
      <form method="get" className="card flex flex-wrap items-end gap-3">
        <div className="flex w-full flex-wrap gap-2">
          {presets().map((p) => {
            const active = p.from === from && p.to === to;
            return (
              <Link
                key={p.label}
                href={qs({ from: p.from, to: p.to })}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${active ? "bg-gradient-to-l from-blue-600 to-indigo-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
              >
                {p.label}
              </Link>
            );
          })}
        </div>
        <div>
          <label className="label" htmlFor="from">מתאריך</label>
          <input id="from" name="from" type="date" defaultValue={from} max={todayIL()} className="field" required />
        </div>
        <div>
          <label className="label" htmlFor="to">עד תאריך (כולל)</label>
          <input id="to" name="to" type="date" defaultValue={to} max={todayIL()} className="field" required />
        </div>
        <div>
          <label className="label" htmlFor="team">צוות</label>
          <select id="team" name="team" defaultValue={team} className="field">
            <option value="">כל הצוותים</option>
            {teams?.map((t) => <option key={t.slug} value={t.slug}>צוות {t.name}</option>)}
          </select>
        </div>
        <button className="btn">הצגה</button>
      </form>

      {error || !a ? (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800 ring-1 ring-red-200">טעינת הנתונים נכשלה.</p>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Tile label="פניות שנפתחו" value={a.opened.toLocaleString("he-IL")} />
            <Tile label="טופלו" value={a.resolved.toLocaleString("he-IL")} />
            <Tile label="בוטלו" value={a.cancelled.toLocaleString("he-IL")} />
            <Tile
              label="זמן טיפול ממוצע"
              value={formatHours(a.handling.avg)}
              sub={`חציון ${formatHours(a.handling.median)} · מלקיחה לטיפול עד סגירה`}
            />
            <Tile
              label="זמן כולל ממוצע"
              value={formatHours(a.total.avg)}
              sub={`חציון ${formatHours(a.total.median)} · מפתיחה עד סגירה`}
            />
            <Tile
              label="דירוג ממוצע"
              value={a.rating.avg != null ? `${Number(a.rating.avg).toFixed(1)} ★` : "—"}
              sub={`${a.rating.n} דירוגים`}
            />
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="card space-y-4">
              <div>
                <h2 className="text-lg font-bold">סוגי הפנייה הנפוצים</h2>
                <p className="text-xs text-slate-500">פניות שנפתחו בטווח</p>
              </div>
              {a.categories.length ? (
                <ol className="space-y-2.5">
                  {a.categories.map((c) => (
                    <BarRow
                      key={c.category}
                      label={categoryLabel(c.category, null)}
                      value={c.count}
                      max={maxCat}
                      text={`${c.count} (${Math.round((c.count / Math.max(1, a.opened)) * 100)}%)`}
                    />
                  ))}
                </ol>
              ) : (
                <Empty />
              )}
            </section>

            <section className="card space-y-4">
              <div>
                <h2 className="text-lg font-bold">הממוצעים הטובים ביותר</h2>
                <p className="text-xs text-slate-500">
                  זמן טיפול ממוצע הנמוך ביותר · רק מי שסגר לפחות {a.min_sample} פניות שטופלו בטווח
                </p>
              </div>
              {best.length ? (
                <ol className="space-y-2">
                  {best.map((h, i) => (
                    <li key={h.id} className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-100">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                        {i + 1}
                      </span>
                      <span className="flex-1 font-semibold">{h.full_name}</span>
                      <span className="text-sm text-slate-600">{h.resolved} פניות</span>
                      <span className="min-w-20 text-left font-bold">{formatHours(h.avg_handling)}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-slate-500">
                  אין עדיין גורם מטפל עם {a.min_sample} פניות שטופלו בטווח הזה. נסו טווח ארוך יותר.
                </p>
              )}
            </section>
          </div>

          <section className="card overflow-x-auto p-0">
            <div className="p-5 pb-3">
              <h2 className="text-lg font-bold">גורמים מטפלים</h2>
              <p className="text-xs text-slate-500">
                פניות שנסגרו בטווח, לפי הגורם המטפל בעת הסגירה · ממוין לפי מספר הפניות שטופלו
                {a.unassigned_closed > 0 && ` · ${a.unassigned_closed} פניות נסגרו ללא גורם מטפל`}
              </p>
            </div>
            {a.handlers.length ? (
              <table className="w-full text-sm">
                <thead className="border-y border-slate-200 bg-slate-50/80 text-right text-xs whitespace-nowrap text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">#</th>
                    <th className="px-4 py-2.5 font-medium">גורם מטפל</th>
                    <th className="w-1/3 px-4 py-2.5 font-medium">טופלו</th>
                    <th className="px-4 py-2.5 font-medium">בוטלו</th>
                    <th className="px-4 py-2.5 font-medium">זמן טיפול ממוצע</th>
                    <th className="px-4 py-2.5 font-medium">חציון</th>
                    <th className="px-4 py-2.5 font-medium">דירוג</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {a.handlers.map((h, i) => (
                    <tr key={h.id} className="hover:bg-blue-50/40">
                      <td className="px-4 py-2.5 text-slate-500">{i + 1}</td>
                      <td className="px-4 py-2.5 font-semibold whitespace-nowrap">
                        {h.full_name}
                        {!h.active && <span className="ms-2 text-xs font-normal text-slate-400">(מוסתר)</span>}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2" title={`${h.full_name}: ${h.resolved} פניות שטופלו`}>
                          <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-e-full bg-blue-500" style={{ width: `${(h.resolved / maxResolved) * 100}%` }} />
                          </div>
                          <span className="w-8 font-semibold">{h.resolved}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{h.cancelled}</td>
                      <td className="px-4 py-2.5 font-semibold whitespace-nowrap">{formatHours(h.avg_handling)}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{formatHours(h.median_handling)}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {h.avg_rating != null ? `${Number(h.avg_rating).toFixed(1)} ★` : "—"}
                        {h.ratings > 0 && <span className="ms-1 text-xs text-slate-400">({h.ratings})</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="px-5 pb-5"><Empty /></div>
            )}
          </section>

          <p className="text-xs text-slate-500">
            זמן טיפול = מהרגע שהפנייה נלקחה לטיפול (יצאה מ&quot;חדשה&quot; או שויך גורם מטפל) ועד הסגירה.
            ממוצעי הזמנים מחושבים על פניות שטופלו בלבד; פניות שבוטלו נספרות בנפרד.
            החציון = הזמן שחצי מהפניות טופלו מהר ממנו – לא מושפע מפנייה חריגה אחת.
          </p>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-bold text-slate-800">{value}</p>
      {sub && <p className="mt-1 text-xs leading-snug text-slate-500">{sub}</p>}
    </div>
  );
}

function BarRow({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  return (
    <li
      className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[minmax(7rem,11rem)_1fr_auto]"
      title={`${label}: ${text}`}
    >
      {/* phone: label on its own line above the bar; wider screens: one row */}
      <span className="col-span-2 truncate text-slate-700 sm:col-span-1">{label}</span>
      <div className="h-4 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-e-full bg-blue-500" style={{ width: `${(value / max) * 100}%` }} />
      </div>
      <span className="w-20 text-left font-semibold text-slate-700">{text}</span>
    </li>
  );
}

const Empty = () => <p className="py-6 text-center text-sm text-slate-500">אין נתונים בטווח הזה</p>;
