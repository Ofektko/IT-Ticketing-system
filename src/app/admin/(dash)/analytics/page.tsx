import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { categoryLabel, formatDate, STATUSES, STATUS_STYLE, type Status, type Urgency } from "@/lib/constants";
import { formatDay, formatHours, formatWorkHours, todayIL } from "@/lib/duration";
import { SLA_CLASSES, slaClass, slaPercent, type SlaClass } from "@/lib/sla";

export const metadata = { title: "ניתוח נתונים" };

type Stat = { avg: number | null; median: number | null; n: number };
type HandlerRow = {
  id: number; full_name: string; active: boolean; resolved: number; cancelled: number; reopened: number;
  avg_handling: number | null; median_handling: number | null; avg_rating: number | null; ratings: number;
};
type Analytics = {
  opened: number; resolved: number; cancelled: number; unassigned_closed: number; min_sample: number;
  handling: Stat; total: Stat; rating: { avg: number | null; n: number };
  categories: { category: string; count: number }[];
  handlers: HandlerRow[];
  reopens: { count: number; by_requester: number; tickets: number; list: Reopen[] };
  feedback: Feedback[];
};
type Feedback = {
  ticket_id: number; rating: number; comment: string | null; created_at: string; category: string;
  category_other: string | null; requester_name: string; status: Status; closed_team: string | null; handler: string | null;
};
type Reopen = {
  id: number; ticket_id: number; reopened_at: string; prev_status: Status; closed_at: string | null;
  closed_team: string | null; closed_handler: string | null; by_requester: boolean; reopened_by_name: string | null;
  message: string | null; after_h: number | null; category: string; category_other: string | null;
  requester_name: string; current_status: Status; current_handler: string | null; rating: number | null; prev_feedback: string | null;
  times_reopened: number;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const VIEWS = ["opened", "resolved", "cancelled", "handling", "total", "breached", "handler", "unassigned"] as const;
type Sla = { n: number; met: number; by_class: { class: SlaClass; target: number; n: number; met: number }[] };
type View = (typeof VIEWS)[number];
type DrillRow = {
  id: number; category: string; category_other: string | null; requester_name: string; status: Status;
  team: string; created_at: string; taken_at: string | null; closed_at: string | null; cancel_reason: string | null;
  handler: string | null; handling_h: number | null; total_h: number | null; rating: number | null; reopens: number;
  urgency: Urgency; sla_target: number;
};

function drillTitle(view: View, a: Analytics, x: { handler?: string; category?: string; sla?: Sla | null }) {
  switch (view) {
    case "opened":
      return x.category
        ? { title: `פניות שנפתחו – ${x.category}`, how: "פניות מהסוג הזה שנפתחו בטווח התאריכים." }
        : { title: "פניות שנפתחו", how: "כל הפניות שנפתחו בטווח התאריכים (לפי הצוות הנוכחי של הפנייה)." };
    case "resolved":
      return { title: "פניות שטופלו", how: "פניות שסומנו \"טופלה\" בטווח (לפי הצוות שסגר)." };
    case "cancelled":
      return { title: "פניות שבוטלו", how: "פניות שבוטלו בטווח, עם סיבת הביטול." };
    case "handling":
      return {
        title: "זמן טיפול – הפניות בחישוב",
        how: `ממוצע ${formatWorkHours(a.handling.avg)} · חציון ${formatWorkHours(a.handling.median)} · מחושב על ${a.handling.n} פניות שטופלו, מהרגע שנלקחו לטיפול ועד הסגירה. ממוין מהארוכה לקצרה.`,
      };
    case "total":
      return {
        title: "זמן כולל – הפניות בחישוב",
        how: `ממוצע ${formatWorkHours(a.total.avg)} · חציון ${formatWorkHours(a.total.median)} · מחושב על ${a.total.n} פניות שטופלו, מהפתיחה ועד הסגירה. ממוין מהארוכה לקצרה.`,
      };
    case "breached":
      return {
        title: "חריגות SLA – פניות שטופלו אחרי היעד",
        how: `${x.sla ? x.sla.n - x.sla.met : 0} מתוך ${x.sla?.n ?? 0} פניות שטופלו בטווח נסגרו אחרי יעד ה-SLA שלהן – משביתה או שגרתית (זמן כולל מהפתיחה, בשעות עבודה). ממוין לפי גודל החריגה.`,
      };
    case "handler":
      return { title: `פניות שסגר/ה ${x.handler ?? "הגורם המטפל"}`, how: "פניות שנסגרו בטווח כשהוא/היא הגורם המטפל (טופלו + בוטלו)." };
    case "unassigned":
      return { title: "פניות שנסגרו ללא גורם מטפל", how: "כדאי לשייך גורם מטפל לפני סגירה – אחרת הפנייה לא נספרת לאף אחד." };
  }
}

/** Israel calendar day (YYYY-MM-DD) of a timestamp. */
const dayIL = (ts: string) => new Date(ts).toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });

function presets(firstDay: string) {
  const today = todayIL();
  const [y, m] = today.split("-");
  return [
    { label: "היום", from: today, to: today },
    { label: "7 ימים", from: todayIL(-6), to: today },
    { label: "14 ימים", from: todayIL(-13), to: today },
    { label: "30 ימים", from: todayIL(-29), to: today },
    { label: "החודש", from: `${y}-${m}-01`, to: today },
    { label: "90 ימים", from: todayIL(-89), to: today },
    { label: "השנה", from: `${y}-01-01`, to: today },
    { label: "כל הזמנים", from: firstDay < today ? firstDay : today, to: today },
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
  const view = VIEWS.includes(one("view") as View) ? (one("view") as View) : null;
  const handlerId = /^\d+$/.test(one("h")) ? Number(one("h")) : null;
  const cat = one("cat");

  const supabase = await createClient();
  const { data: first } = await supabase.from("tickets").select("created_at").order("created_at").limit(1).maybeSingle();
  const firstDay = first ? dayIL(first.created_at) : todayIL();
  const allTime = from === (firstDay < todayIL() ? firstDay : todayIL()) && to === todayIL();
  const [{ data: teams }, { data: raw, error }, { data: drillRaw }, { data: slaRaw }, { data: critRaw }] = await Promise.all([
    supabase.from("teams").select("slug, name").order("slug"),
    supabase.rpc("analytics", { p_from: from, p_to: to, p_team: team || null }),
    view
      ? supabase.rpc("analytics_tickets", {
          p_from: from, p_to: to, p_team: team || null, p_view: view,
          p_handler: handlerId ?? undefined, p_category: cat || undefined,
        })
      : Promise.resolve({ data: null }),
    supabase.rpc("analytics_sla", { p_from: from, p_to: to, p_team: team || null }),
    supabase.rpc("analytics_critical", { p_from: from, p_to: to, p_team: team || null }),
  ]);
  const crit = critRaw as { opened: number; resolved: number; cancelled: number } | null;
  /** "X קריטיות · Y רגילות" under a combined count. */
  const split = (critical: number | undefined, total: number) =>
    critical == null ? undefined : `${critical.toLocaleString("he-IL")} קריטיות · ${(total - critical).toLocaleString("he-IL")} רגילות`;
  const sla = slaRaw as Sla | null;
  const slaPct = sla ? slaPercent(sla.met, sla.n) : null;
  const drillData = drillRaw as { count: number; list: DrillRow[] } | null;
  const teamName = (teams ?? []).find((t) => t.slug === team)?.name;
  const a = raw as Analytics | null;
  const qs = (over: Record<string, string>) => `/admin/analytics?${new URLSearchParams({ from, to, team, ...over })}`;
  /** Link that opens the list of tickets behind a number. Clicking the open one again closes it. */
  const drill = (v: View, extra: Record<string, string> = {}) => {
    const same = view === v && (extra.h ?? "") === (handlerId?.toString() ?? "") && (extra.cat ?? "") === cat;
    return same ? qs({}) : `${qs({ view: v, ...extra })}#drill`;
  };
  const isOn = (v: View, extra: Record<string, string> = {}) =>
    view === v && (extra.h ?? "") === (handlerId?.toString() ?? "") && (extra.cat ?? "") === cat;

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
            {allTime && "כל הזמנים · "}{formatDay(from)} – {formatDay(to)} · {teamName ? `צוות ${teamName}` : "כל הצוותים"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a href="/admin/export" className="btn-secondary py-1.5 text-sm" title="כל הפניות, כולל דירוגים, בקובץ שנפתח באקסל – משמש גם כגיבוי">⬇️ ייצוא לאקסל (גיבוי)</a>
          <span className="badge bg-amber-100 text-amber-800">מנהלים בלבד</span>
        </div>
      </div>

      {/* Filters: one row above everything they control */}
      <form method="get" className="card flex flex-wrap items-end gap-3">
        <div className="flex w-full flex-wrap gap-2">
          {presets(firstDay).map((p) => {
            const active = p.from === from && p.to === to;
            return (
              <Link
                key={p.label}
                href={qs({ from: p.from, to: p.to })}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${active ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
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
          <section className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
            <Tile label="פניות שנפתחו" value={a.opened.toLocaleString("he-IL")} sub={split(crit?.opened, a.opened)} href={drill("opened")} active={isOn("opened")} />
            <Tile label="טופלו" value={a.resolved.toLocaleString("he-IL")} sub={split(crit?.resolved, a.resolved)} href={drill("resolved")} active={isOn("resolved")} />
            <Tile label="בוטלו" value={a.cancelled.toLocaleString("he-IL")} sub={split(crit?.cancelled, a.cancelled)} href={drill("cancelled")} active={isOn("cancelled")} />
            <Tile
              label="זמן טיפול ממוצע"
              value={formatWorkHours(a.handling.avg)}
              sub={`חציון ${formatWorkHours(a.handling.median)} · שעות עבודה, מלקיחה לטיפול עד סגירה`}
              href={drill("handling")}
              active={isOn("handling")}
            />
            <Tile
              label="זמן כולל ממוצע"
              value={formatWorkHours(a.total.avg)}
              sub={`חציון ${formatWorkHours(a.total.median)} · שעות עבודה, מפתיחה עד סגירה`}
              href={drill("total")}
              active={isOn("total")}
            />
            <Tile
              label="עמידה ביעד SLA"
              value={slaPct != null ? `${slaPct}%` : "—"}
              sub={sla?.n ? `${sla.n - sla.met} חריגות מתוך ${sla.n} · ${sla.by_class.filter((c) => c.n).map((c) => `${c.class === "critical" ? "משביתות" : "שגרתיות"} ${slaPercent(c.met, c.n)}%`).join(" · ")}` : "אין פניות שטופלו בטווח"}
              href={sla && sla.n > sla.met ? drill("breached") : undefined}
              active={isOn("breached")}
              warn={slaPct != null && slaPct < 80}
            />
            <Tile
              label="דירוג ממוצע"
              value={a.rating.avg != null ? `${Number(a.rating.avg).toFixed(1)} ★` : "—"}
              sub={`${a.rating.n} דירוגים · למשובים המלאים ↓`}
              href="#feedback"
            />
            <Tile
              label="נפתחו מחדש"
              value={a.reopens.count.toLocaleString("he-IL")}
              sub={a.reopens.count ? `${a.reopens.by_requester} ע״י הפונה · פירוט למטה` : "הפונה לא היה מרוצה מהפתרון"}
              href={a.reopens.count ? "#reopens" : undefined}
              warn={a.reopens.count > 0}
            />
          </section>
          <p className="-mt-3 text-xs text-slate-500">👆 לחיצה על כל מספר מציגה את הפניות שמהן הוא חושב. לחיצה נוספת סוגרת.</p>

          {view && drillData && (
            <Drill
              view={view}
              data={drillData}
              title={drillTitle(view, a, {
                handler: a.handlers.find((h) => h.id === handlerId)?.full_name,
                category: cat ? categoryLabel(cat, null) : undefined,
                sla,
              })}
              closeHref={qs({})}
              teamNames={Object.fromEntries((teams ?? []).map((t) => [t.slug, t.name]))}
            />
          )}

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
                      href={drill("opened", { cat: c.category })}
                      active={isOn("opened", { cat: c.category })}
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
                    <li key={h.id}>
                    <Link
                      href={drill("handler", { h: String(h.id) })}
                     
                      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 transition hover:bg-blue-50 hover:ring-blue-200 ${isOn("handler", { h: String(h.id) }) ? "bg-blue-50 ring-blue-300" : "bg-slate-50 ring-slate-100"}`}
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                        {i + 1}
                      </span>
                      <span className="flex-1 font-semibold">{h.full_name}</span>
                      <span className="text-sm text-slate-600">{h.resolved} פניות</span>
                      <span className="min-w-20 text-left font-bold">{formatWorkHours(h.avg_handling)}</span>
                    </Link>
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
                {a.unassigned_closed > 0 && (
                  <> · <Link href={drill("unassigned")} className="text-blue-700 underline">{a.unassigned_closed} פניות נסגרו ללא גורם מטפל</Link></>
                )}
                {" · לחיצה על שם מציגה את הפניות שסגר"}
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
                    <th className="px-4 py-2.5 font-medium">נפתחו מחדש</th>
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
                        <Link
                          href={drill("handler", { h: String(h.id) })}
                         
                          className={`text-blue-700 hover:underline ${isOn("handler", { h: String(h.id) }) ? "underline" : ""}`}
                        >
                          {h.full_name}
                        </Link>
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
                      <td className={`px-4 py-2.5 ${h.reopened ? "font-bold text-orange-700" : "text-slate-400"}`}>{h.reopened}</td>
                      <td className="px-4 py-2.5 font-semibold whitespace-nowrap">{formatWorkHours(h.avg_handling)}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{formatWorkHours(h.median_handling)}</td>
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

          <FeedbackList
            all={a.feedback}
            filter={one("fb")}
            qs={(fb) => `${qs(fb ? { fb } : {})}#feedback`}
            teamNames={Object.fromEntries((teams ?? []).map((t) => [t.slug, t.name]))}
          />

          <ReopenList reopens={a.reopens} teamNames={Object.fromEntries((teams ?? []).map((t) => [t.slug, t.name]))} />

          <p className="text-xs text-slate-500">
            <b>כל הזמנים מחושבים לפי SLA:</b> רק שעות עבודה (א׳–ה׳, 9:00–17:00), בלי שישי-שבת, ובלי הזמן שבו הפנייה
            הייתה בסטטוס &quot;ממתינה לתגובת לקוח&quot;. יום עבודה = 8 שעות. חגים לא מנוכים.
            זמן טיפול = מהרגע שהפנייה נלקחה לטיפול (יצאה מ&quot;חדשה&quot; או שויך גורם מטפל) ועד הסגירה.
            ממוצעי הזמנים מחושבים על פניות שטופלו בלבד; פניות שבוטלו נספרות בנפרד.
            החציון = הזמן שחצי מהפניות טופלו מהר ממנו – לא מושפע מפנייה חריגה אחת.
            פתיחה מחדש נספרת לפי תאריך הפתיחה מחדש, ומשויכת לגורם המטפל ולצוות שסגרו את הפנייה.
          </p>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, sub, href, warn, active }: {
  label: string; value: string; sub?: string; href?: string; warn?: boolean; active?: boolean;
}) {
  const body = (
    <>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-3xl font-bold ${warn ? "text-orange-700" : "text-slate-800"}`}>{value}</p>
      {sub && <p className="mt-1 text-xs leading-snug text-slate-500">{sub}</p>}
    </>
  );
  const cls = `card p-4 ${active ? "ring-2 ring-blue-500 bg-blue-50/50" : warn ? "ring-1 ring-orange-200" : ""}`;
  if (!href) return <div className={cls}>{body}</div>;
  return (
    <Link href={href} className={`${cls} group relative block transition hover:-translate-y-0.5 hover:shadow-md hover:ring-2 ${warn ? "hover:ring-orange-300" : "hover:ring-blue-300"}`}>
      {body}
      <span className={`absolute top-3 left-3 text-xs ${active ? "text-blue-600" : "text-slate-300 group-hover:text-blue-500"}`}>{active ? "✕" : "↙"}</span>
    </Link>
  );
}

function Drill({ view, data, title, closeHref, teamNames }: {
  view: View; data: { count: number; list: DrillRow[] }; title: { title: string; how: string };
  closeHref: string; teamNames: Record<string, string>;
}) {
  const closedView = view !== "opened";
  return (
    <section id="drill" className="card scroll-mt-24 space-y-4 ring-2 ring-blue-200">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{title.title} <span className="text-slate-400">({data.count})</span></h2>
          <p className="text-xs text-slate-500">{title.how}</p>
        </div>
        <Link href={closeHref} className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-200">
          ✕ סגירה
        </Link>
      </div>
      {data.list.length ? (
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-slate-200 bg-slate-50/80 text-right text-xs whitespace-nowrap text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">פנייה</th>
                <th className="px-4 py-2 font-medium">סוג</th>
                <th className="px-4 py-2 font-medium">פונה</th>
                <th className="px-4 py-2 font-medium">צוות</th>
                <th className="px-4 py-2 font-medium">גורם מטפל</th>
                <th className="px-4 py-2 font-medium">סטטוס</th>
                <th className="px-4 py-2 font-medium">נפתחה</th>
                {closedView && <th className="px-4 py-2 font-medium">נסגרה</th>}
                {closedView && <th className={`px-4 py-2 font-medium ${view === "handling" ? "text-blue-700" : ""}`}>זמן טיפול</th>}
                {closedView && <th className={`px-4 py-2 font-medium ${view === "total" || view === "breached" ? "text-blue-700" : ""}`}>זמן כולל</th>}
                {view === "breached" && <th className="px-4 py-2 font-medium">יעד SLA</th>}
                {closedView && <th className="px-4 py-2 font-medium">דירוג</th>}
                {(view === "cancelled" || view === "handler" || view === "unassigned") && <th className="px-4 py-2 font-medium">סיבת ביטול</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.list.map((r) => (
                <tr key={r.id} className="hover:bg-blue-50/40">
                  <td className="px-4 py-2 whitespace-nowrap">
                    <Link href={`/admin/tickets/${r.id}`} className="font-bold text-blue-700 hover:underline">#{r.id}</Link>
                    {r.reopens > 0 && <span className="ms-1.5 badge bg-orange-100 text-orange-800" title="נפתחה מחדש">↺{r.reopens}</span>}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap">{categoryLabel(r.category, r.category_other)}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{r.requester_name}</td>
                  <td className="px-4 py-2 whitespace-nowrap text-slate-600">{teamNames[r.team] ?? r.team}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{r.handler ?? <span className="text-slate-400">—</span>}</td>
                  <td className="px-4 py-2"><span className={`badge ${STATUS_STYLE[r.status]}`}>{STATUSES[r.status]}</span></td>
                  <td className="px-4 py-2 whitespace-nowrap text-slate-600">{formatDate(r.created_at)}</td>
                  {closedView && <td className="px-4 py-2 whitespace-nowrap text-slate-600">{formatDate(r.closed_at)}</td>}
                  {closedView && <td className={`px-4 py-2 whitespace-nowrap ${view === "handling" ? "font-bold" : ""}`}>{r.status === "resolved" ? formatWorkHours(r.handling_h) : "—"}</td>}
                  {closedView && <td className={`px-4 py-2 whitespace-nowrap ${view === "total" || view === "breached" ? "font-bold" : ""}`}>{r.status === "resolved" ? formatWorkHours(r.total_h) : "—"}</td>}
                  {view === "breached" && <td className="px-4 py-2 whitespace-nowrap text-slate-600">{SLA_CLASSES[slaClass(r.urgency)]} · {formatWorkHours(r.sla_target)}</td>}
                  {closedView && <td className="px-4 py-2 whitespace-nowrap">{r.rating ? `${r.rating} ★` : <span className="text-slate-400">—</span>}</td>}
                  {(view === "cancelled" || view === "handler" || view === "unassigned") && (
                    <td className="min-w-48 px-4 py-2 text-slate-600">{r.cancel_reason ?? ""}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty />
      )}
      {data.count > data.list.length && (
        <p className="text-xs text-slate-500">מוצגות {data.list.length} הראשונות מתוך {data.count}. לרשימה מלאה – צמצמו את הטווח או השתמשו בייצוא ל-Excel.</p>
      )}
    </section>
  );
}

function FeedbackList({ all, filter, qs, teamNames }: {
  all: Feedback[]; filter: string; qs: (fb: string) => string; teamNames: Record<string, string>;
}) {
  const shown = all.filter((f) => (filter === "low" ? f.rating <= 3 : filter === "text" ? !!f.comment : true));
  const tabs = [
    { key: "", label: `הכול (${all.length})` },
    { key: "text", label: `עם מלל (${all.filter((f) => f.comment).length})` },
    { key: "low", label: `דירוג נמוך 1–3 (${all.filter((f) => f.rating <= 3).length})` },
  ];
  return (
    <section id="feedback" className="card scroll-mt-24 space-y-4">
      <div>
        <h2 className="text-lg font-bold">דירוגים ומשובים</h2>
        <p className="text-xs text-slate-500">מה שהפונים כתבו אחרי שהפנייה טופלה · לפי תאריך הדירוג, מהחדש לישן</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={qs(t.key)}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${filter === t.key ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
          >
            {t.label}
          </Link>
        ))}
      </div>
      {shown.length ? (
        <ul className="divide-y divide-slate-100">
          {shown.map((f) => (
            <li key={`${f.ticket_id}-${f.created_at}`} className="py-3 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className={`text-lg tracking-tight ${f.rating <= 2 ? "text-red-500" : f.rating === 3 ? "text-amber-500" : "text-amber-400"}`} title={`${f.rating} מתוך 5`}>
                  {"★".repeat(f.rating)}<span className="text-slate-200">{"★".repeat(5 - f.rating)}</span>
                </span>
                <Link href={`/admin/tickets/${f.ticket_id}`} className="font-bold text-blue-700 hover:underline">#{f.ticket_id}</Link>
                <span className="font-semibold">{categoryLabel(f.category, f.category_other)}</span>
                <span className="text-slate-500">· {f.requester_name}</span>
                <span className="text-slate-500">
                  · טיפל: {f.handler ?? "—"}{f.closed_team && ` (צוות ${teamNames[f.closed_team] ?? f.closed_team})`}
                </span>
                <span className="ms-auto text-xs text-slate-400">{formatDate(f.created_at)}</span>
              </div>
              {f.comment ? (
                <p className="mt-2 rounded-lg bg-slate-50 p-3 whitespace-pre-wrap ring-1 ring-slate-100">{f.comment}</p>
              ) : (
                <p className="mt-1 text-xs text-slate-400">ללא מלל</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty />
      )}
    </section>
  );
}

function ReopenList({ reopens, teamNames }: { reopens: Analytics["reopens"]; teamNames: Record<string, string> }) {
  return (
    <section id="reopens" className="card scroll-mt-24 space-y-4">
      <div>
        <h2 className="text-lg font-bold">פניות שנפתחו מחדש</h2>
        <p className="text-xs text-slate-500">
          {reopens.count
            ? `${reopens.count} פתיחות מחדש של ${reopens.tickets} פניות בטווח · מהחדש לישן · לחיצה על מספר הפנייה פותחת אותה`
            : "פנייה שנסגרה והפונה (או הצוות) פתח אותה שוב – כי הבעיה לא נפתרה."}
        </p>
      </div>
      {reopens.list.length ? (
        <ul className="space-y-3">
          {reopens.list.map((r) => (
            <li key={r.id} className="rounded-xl border border-orange-200 bg-orange-50/40 p-4 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Link href={`/admin/tickets/${r.ticket_id}`} className="text-base font-bold text-blue-700 hover:underline">
                  #{r.ticket_id}
                </Link>
                <span className="font-semibold">{categoryLabel(r.category, r.category_other)}</span>
                <span className="text-slate-500">· {r.requester_name}</span>
                {r.times_reopened > 1 && (
                  <span className="badge bg-red-100 text-red-800">נפתחה מחדש {r.times_reopened} פעמים</span>
                )}
                <span className={`badge ms-auto ${STATUS_STYLE[r.current_status]}`}>כעת: {STATUSES[r.current_status]}</span>
              </div>

              <dl className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                <Fact k="נסגרה ע״י">
                  {r.closed_handler ?? <span className="text-slate-400">ללא גורם מטפל</span>}
                  {r.closed_team && <span className="text-slate-500"> · צוות {teamNames[r.closed_team] ?? r.closed_team}</span>}
                </Fact>
                <Fact k="אופן הסגירה">{r.prev_status === "cancelled" ? "בוטלה" : "סומנה כטופלה"} · {formatDate(r.closed_at)}</Fact>
                <Fact k="נפתחה מחדש">
                  {formatDate(r.reopened_at)}
                  {r.after_h != null && <span className="text-slate-500"> · {formatHours(r.after_h)} אחרי הסגירה</span>}
                </Fact>
                <Fact k="נפתחה ע״י">{r.by_requester ? "הפונה" : `צוות (${r.reopened_by_name ?? "טכנאי"})`}</Fact>
                <Fact k="מטפל כעת">{r.current_handler ?? <span className="text-slate-400">טרם שויך</span>}</Fact>
                <Fact k="דירוג לפני הפתיחה">{r.rating != null ? `${r.rating} ★` : <span className="text-slate-400">לא דורג</span>}</Fact>
              </dl>

              {r.prev_feedback && (
                <p className="mt-3 text-slate-600"><span className="font-semibold">משוב שנכתב לפני הפתיחה: </span>{r.prev_feedback}</p>
              )}
              {r.message && (
                <p className="mt-3 rounded-lg bg-surface p-3 whitespace-pre-wrap ring-1 ring-orange-100">
                  <span className="font-semibold">סיבת הפתיחה מחדש: </span>{r.message}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty />
      )}
    </section>
  );
}

function Fact({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 text-slate-500">{k}:</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function BarRow({ label, value, max, text, href, active }: {
  label: string; value: number; max: number; text: string; href: string; active: boolean;
}) {
  return (
    <li>
    <Link
      href={href}
     
      className={`-mx-2 grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-lg px-2 py-1 text-sm transition hover:bg-blue-50 sm:grid-cols-[minmax(7rem,11rem)_1fr_auto] ${active ? "bg-blue-50 ring-1 ring-blue-300" : ""}`}
      title={`${label}: ${text} – לחצו להצגת הפניות`}
    >
      {/* phone: label on its own line above the bar; wider screens: one row */}
      <span className="col-span-2 truncate text-slate-700 sm:col-span-1">{label}</span>
      <div className="h-4 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-e-full bg-blue-500" style={{ width: `${(value / max) * 100}%` }} />
      </div>
      <span className="w-20 text-left font-semibold text-slate-700">{text}</span>
    </Link>
    </li>
  );
}

const Empty = () => <p className="py-6 text-center text-sm text-slate-500">אין נתונים בטווח הזה</p>;
