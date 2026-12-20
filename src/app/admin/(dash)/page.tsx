import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { ORG } from "@/lib/org";
import { formatWorkHours } from "@/lib/duration";
import { SLA_BREACH_LABEL, slaState, slaSummary, slaTargetsFromRows } from "@/lib/sla";
import { rowTone, ROW_STYLE } from "@/lib/queue";
import {
  CATEGORIES, categoryLabel, STATUSES, STATUS_BAR, STATUS_STYLE, URGENCY_SHORT, URGENCY_STYLE, OPEN_STATUSES, formatDate,
  type Status, type Urgency,
} from "@/lib/constants";

export const metadata = { title: "פניות | מוקד IT" };

const PAGE_SIZE = 50;
const NOTE_KINDS = ["note", "reply", "transfer", "cancel", "reopen"];

type Stats = {
  open: number; new: number; critical_open: number; overdue: number; today: number;
  resolved: number; avg_resolve_hours: number | null;
  /** Critical share of each count (regular = total − critical). */
  new_critical: number; overdue_critical: number; today_critical: number; resolved_critical: number;
  avg_resolve_hours_critical: number | null; resolved_critical_30d: number;
};


/** Start of today in Israel, as an ISO timestamp. */
function startOfTodayIL() {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jerusalem", timeZoneName: "longOffset" })
    .formatToParts(new Date()).find((x) => x.type === "timeZoneName")?.value.replace("GMT", "") || "+02:00";
  return new Date(`${day}T00:00:00${offset}`).toISOString();
}

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) ?? "";

  const supabase = await createClient();
  const [{ data: teams }, { data: handlers }] = await Promise.all([
    supabase.from("teams").select("slug, name").order("slug"),
    supabase.from("handlers").select("id, full_name").eq("active", true).order("full_name"),
  ]);
  const teamNames = Object.fromEntries((teams ?? []).map((t) => [t.slug, t.name]));

  const isManager = staff.role === "manager";
  const team = one("team") || staff.team || "all"; // default: my team's queue
  const status = one("status") || "open";
  const category = one("category");
  const floor = one("floor");
  const assignee = one("assignee");
  const flag = ["critical", "regular", "overdue"].includes(one("flag")) ? one("flag") : "";
  const created = one("created") === "today" ? "today" : "";
  const q = one("q").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  const page = Math.max(1, Number(one("page")) || 1);

  let query = supabase
    .from("tickets")
    .select(
      "id, requester_name, requester_phone, floor, room, category, category_other, description, urgency, status, team, created_at, updated_at, work_stopped, overdue, sla_age, sla_target, handler:handlers!tickets_handler_id_fkey(full_name)",
      { count: "exact" },
    );

  if (team !== "all") query = query.eq("team", team);
  if (status === "open") query = query.in("status", OPEN_STATUSES);
  else if (status === "closed") query = query.in("status", ["resolved", "cancelled"]);
  else if (status in STATUSES) query = query.eq("status", status);
  if (flag === "critical") query = query.eq("urgency", "critical");
  if (flag === "regular") query = query.neq("urgency", "critical");
  if (flag === "overdue") query = query.eq("overdue", true);
  if (created === "today") query = query.gte("created_at", startOfTodayIL());
  if (category in CATEGORIES) query = query.eq("category", category);
  if (ORG.floors.includes(floor)) query = query.eq("floor", floor);
  if (assignee === "none") query = query.is("handler_id", null);
  else if (/^h\d+$/.test(assignee)) query = query.eq("handler_id", Number(assignee.slice(1)));
  if (q) {
    query = /^#?\d+$/.test(q)
      ? query.eq("id", Number(q.replace("#", "")))
      : query.or(
          `requester_name.ilike.%${q}%,requester_phone.ilike.%${q}%,room.ilike.%${q}%,description.ilike.%${q}%`,
        );
  }
  // open queue: critical first, and within each urgency the ones past their SLA target first
  if (status === "open") query = query.order("urgency", { ascending: false }).order("overdue", { ascending: false });
  // closed lists = history: most recently closed first
  if (["resolved", "cancelled", "closed"].includes(status)) query = query.order("closed_at", { ascending: false, nullsFirst: false });
  query = query
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const pTeam = team === "all" ? null : team;
  const [{ data: tickets, count, error }, { data: statsRaw }, { data: fbRaw }, { data: slaRows }] = await Promise.all([
    query,
    supabase.rpc("ticket_stats", { p_team: pTeam }),
    // Ratings are managers-only (also enforced by RLS on ticket_feedback).
    isManager ? supabase.rpc("feedback_stats", { p_team: pTeam }) : Promise.resolve({ data: null }),
    supabase.from("sla_targets").select("urgency, hours"),
  ]);
  const slaSub = slaSummary(slaTargetsFromRows(slaRows));
  if (error) throw error;
  const stats = statsRaw as Stats | null;
  const fb = fbRaw as { avg_rating: number | null; count: number } | null;

  // Latest note per ticket for the "הערות" column (one query for the whole page).
  const latestNote = new Map<number, string>();
  if (tickets?.length) {
    const { data: notes } = await supabase
      .from("ticket_events")
      .select("ticket_id, body")
      .in("ticket_id", tickets.map((t) => t.id))
      .in("kind", NOTE_KINDS)
      .order("created_at", { ascending: false });
    for (const n of notes ?? []) if (!latestNote.has(n.ticket_id)) latestNote.set(n.ticket_id, n.body);
  }

  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const href = (over: Record<string, string>) =>
    `/admin?${new URLSearchParams({ team, status, category, floor, assignee, q, flag, created, page: "1", ...over })}`;
  /** A tile = a preset of the list filters; clicking the active tile again shows all open tickets. */
  const tile = (preset: Record<string, string>) => {
    const full = { status: "open", flag: "", created: "", ...preset };
    const on = full.status === status && full.flag === flag && full.created === created && !category && !floor && !assignee && !q;
    return { on, href: on && preset.status !== "open" ? href({ status: "open", flag: "", created: "" }) : `/admin?${new URLSearchParams({ team, ...full })}#list` };
  };

  const heading =
    (flag === "critical" ? "פניות קריטיות – " : flag === "regular" ? "פניות רגילות – " : flag === "overdue" ? `${SLA_BREACH_LABEL} – ` : "") +
    (created === "today" ? "נפתחו היום" :
      status === "open" ? "פניות פתוחות" : status === "closed" ? "פניות שנסגרו" :
      status in STATUSES ? `פניות – ${STATUSES[status as Status]}` : "כל הפניות") +
    (team === "all" ? " – כל הצוותים" : ` צוות ${teamNames[team] ?? team}`);

  return (
    <div className="space-y-5">
      <nav className="flex flex-wrap gap-2">
        {[...(teams ?? []).map((t) => [t.slug, `צוות ${t.name}`]), ["all", "כל הצוותים"]].map(([slug, label]) => (
          <Link
            key={slug}
            href={href({ team: slug })}
            className={`rounded-full px-5 py-2 text-sm font-semibold transition ${team === slug ? "bg-brand text-white shadow-md shadow-violet-600/20" : "bg-surface text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"}`}
          >
            {label}
            {slug === staff.team && <span className="ms-1 text-xs opacity-75">(הצוות שלי)</span>}
          </Link>
        ))}
      </nav>

      {stats && (
        <section className={`grid grid-cols-2 gap-3 md:grid-cols-3 ${isManager ? "xl:grid-cols-5" : "xl:grid-cols-7"}`}>
          <Stat label="פניות פתוחות" value={stats.open} split={[stats.critical_open, stats.open]} {...tile({})} />
          <Stat label="חדשות (לא טופלו)" value={stats.new} split={[stats.new_critical, stats.new]} highlight={stats.new > 0} {...tile({ status: "new" })} />
          <Stat label="קריטיות פתוחות" value={stats.critical_open} danger={stats.critical_open > 0} {...tile({ flag: "critical" })} />
          <Stat label="רגילות פתוחות" value={stats.open - stats.critical_open} {...tile({ flag: "regular" })} />
          {/* Managers see the average downtime of work-stopping tickets (next to the handling time) instead of this tile. */}
          {!isManager && (
            <Stat label={SLA_BREACH_LABEL} sub={slaSub} value={stats.overdue} split={[stats.overdue_critical, stats.overdue]} danger={stats.overdue > 0} {...tile({ flag: "overdue" })} />
          )}
          <Stat label="נפתחו היום" value={stats.today} split={[stats.today_critical, stats.today]} {...tile({ status: "all", created: "today" })} />
          <Stat label="טופלו" sub="היסטוריה – מהאחרונה" value={stats.resolved} split={[stats.resolved_critical, stats.resolved]} {...tile({ status: "resolved" })} />
          {isManager && (
            <>
              <Stat label="זמן טיפול ממוצע · מנהלים" sub="שעות עבודה, 30 י'" value={formatWorkHours(stats.avg_resolve_hours)} href="/admin/analytics?view=handling#drill" />
              <Stat label="זמן טיפול ממוצע · משביתות" sub={`מפתיחה לסגירה, שעות עבודה · 30 י' · ${stats.resolved_critical_30d} פניות`} value={formatWorkHours(stats.avg_resolve_hours_critical)} />
              <Stat label={`דירוג ממוצע · מנהלים`} sub={`30 י', ${fb?.count ?? 0} דירוגים`} value={fb?.avg_rating != null ? `${fb.avg_rating} ★` : "—"} href="/admin/analytics#feedback" />
            </>
          )}
        </section>
      )}

      <form className="card flex flex-wrap items-end gap-3" method="get">
        <input type="hidden" name="team" value={team} />
        <input type="hidden" name="flag" value={flag} />
        <input type="hidden" name="created" value={created} />
        <Filter label="סטטוס" name="status" value={status} options={{ open: "פתוחות", all: "הכל", closed: "סגורות (טופלו + בוטלו)", ...STATUSES }} />
        <Filter label="נושא הפנייה" name="category" value={category} options={{ "": "הכל", ...CATEGORIES }} />
        <Filter label="קומה" name="floor" value={floor}
          options={{ "": "הכל", ...Object.fromEntries(ORG.floors.map((f) => [f, f])) }} />
        <Filter label="גורם מטפל" name="assignee" value={assignee} options={{ "": "כולם", none: "לא משויך", ...Object.fromEntries((handlers ?? []).map((h) => [`h${h.id}`, h.full_name])) }} />
        <div className="min-w-48 flex-1">
          <label className="label" htmlFor="q">חיפוש</label>
          <input id="q" name="q" defaultValue={q} className="field" placeholder="מזהה פנייה, שם, טלפון, חדר, תיאור" />
        </div>
        <button className="btn">סינון</button>
        <a href="/admin/export" className="btn-secondary">ייצוא ל-Excel</a>
      </form>

      <div id="list" className="flex scroll-mt-24 flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">
          {heading} <span className="text-base font-normal text-slate-500">({count ?? 0})</span>
        </h1>
        {(flag || created) && (
          <Link href={href({ flag: "", created: "", status: "open" })} className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-200">✕ ניקוי</Link>
        )}
        <span className="ms-auto flex items-center gap-1.5 text-xs text-slate-500">
          <span className="inline-block h-3 w-3 rounded-sm bg-red-100 ring-1 ring-red-300" /> קריטית
          <span className="ms-2 inline-block h-3 w-3 rounded-sm bg-red-600" /> קריטית · {SLA_BREACH_LABEL}
          <span className="ms-2 inline-block h-3 w-3 rounded-sm bg-orange-100 ring-1 ring-orange-300" /> רגילה · {SLA_BREACH_LABEL}
        </span>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50/80 text-right text-xs whitespace-nowrap text-slate-500">
            <tr>
              <Th>מזהה פנייה</Th>
              <Th>סטטוס</Th>
              <Th>שם מלא</Th>
              <Th>נושא הפנייה</Th>
              <Th>תיאור</Th>
              <Th>טלפון</Th>
              <Th>קומה</Th>
              <Th>חדר או אזור</Th>
              <Th>גורם מטפל</Th>
              <Th>צוות מטפל</Th>
              <Th>הערות</Th>
              <Th>תאריך פתיחה</Th>
              <Th>תאריך עדכון אחרון</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tickets?.map((t) => {
              const tech = t.handler as unknown as { full_name: string } | null;
              const urgency = t.urgency as Urgency;
              const link = `/admin/tickets/${t.id}`;
              const note = latestNote.get(t.id);
              const isOpen = OPEN_STATUSES.includes(t.status as Status);
              const sla = slaState(t.status as Status, t.sla_age, t.sla_target);
              const tone = rowTone(isOpen, urgency === "critical", sla === "breached");
              return (
                <tr
                  key={t.id}
                  data-tone={tone ?? undefined}
                  className={`align-top transition ${tone ? ROW_STYLE[tone] : "hover:bg-violet-50/40"}`}
                >
                  <Td nowrap>
                    <span className={`me-2 inline-block h-2 w-2 rounded-full ${STATUS_BAR[t.status as Status]}`} />
                    <Link href={link} className="font-mono font-semibold text-blue-700 hover:underline">{t.id}</Link>
                  </Td>
                  <Td nowrap>
                    <span className={`badge ${STATUS_STYLE[t.status as Status]}`}>{STATUSES[t.status as Status]}</span>
                    {(urgency === "high" || urgency === "critical") && (
                      <span className={`badge ms-1 ${URGENCY_STYLE[urgency]}`} title={t.work_stopped ? "זוהתה כמשביתה לפי תיאור הפנייה" : undefined}>
                        {urgency === "critical" && t.work_stopped ? "🚨 משביתה" : URGENCY_SHORT[urgency]}
                      </span>
                    )}
                    {sla === "breached" && (
                      <span className="badge ms-1 bg-red-100 text-red-800" title={`פתוחה ${formatWorkHours(t.sla_age)} · יעד ${formatWorkHours(t.sla_target)}`}>⏰ {SLA_BREACH_LABEL}</span>
                    )}
                    {sla === "near" && (
                      <span className="badge ms-1 bg-amber-100 text-amber-800" title={`פתוחה ${formatWorkHours(t.sla_age)} · יעד ${formatWorkHours(t.sla_target)}`}>⏳ קרובה ליעד</span>
                    )}
                  </Td>
                  <Td nowrap>{t.requester_name}</Td>
                  <Td>
                    <Link href={link} className="font-medium text-blue-700 hover:underline">
                      {categoryLabel(t.category, t.category_other)}
                    </Link>
                  </Td>
                  <Td>
                    <Link href={link} className="line-clamp-2 max-w-xs hover:underline" title={t.description}>
                      {t.description}
                    </Link>
                  </Td>
                  <Td nowrap><span dir="ltr">{t.requester_phone}</span></Td>
                  <Td nowrap>{t.floor}</Td>
                  <Td>{t.room}</Td>
                  <Td nowrap>{tech?.full_name ?? <Dash />}</Td>
                  <Td nowrap>{teamNames[t.team] ?? t.team}</Td>
                  <Td>
                    {note ? <span className="line-clamp-2 max-w-xs text-slate-600" title={note}>{note}</span> : <Dash />}
                  </Td>
                  <Td nowrap muted>{formatDate(t.created_at)}</Td>
                  <Td nowrap muted>{formatDate(t.updated_at)}</Td>
                </tr>
              );
            })}
            {!tickets?.length && (
              <tr><td colSpan={13} className="px-4 py-10 text-center text-slate-500">אין פניות שתואמות את הסינון 🎉</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3 text-sm">
          {page > 1 && <Link className="btn-secondary" href={href({ page: String(page - 1) })}>הקודם</Link>}
          <span>עמוד {page} מתוך {totalPages}</span>
          {page < totalPages && <Link className="btn-secondary" href={href({ page: String(page + 1) })}>הבא</Link>}
        </nav>
      )}
    </div>
  );
}

const Th = ({ children }: { children: React.ReactNode }) => <th className="px-3 py-3 font-medium">{children}</th>;
const Td = ({ children, nowrap, muted }: { children: React.ReactNode; nowrap?: boolean; muted?: boolean }) => (
  <td className={`px-3 py-3 ${nowrap ? "whitespace-nowrap" : ""} ${muted ? "text-slate-500" : ""}`}>{children}</td>
);
const Dash = () => <span className="text-slate-400">—</span>;

function Stat({ label, sub, value, split, highlight, danger, href, on }: {
  label: string; sub?: string; value: number | string; highlight?: boolean; danger?: boolean; href?: string; on?: boolean;
  /** [critical, total] → "X קריטיות · Y רגילות" under the combined number. */
  split?: [number, number];
}) {
  const body = (
    <>
      <span className={`absolute inset-y-0 right-0 w-1 ${danger ? "bg-red-500" : highlight ? "bg-blue-500" : "bg-slate-200"}`} />
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-3xl font-bold ${danger ? "text-red-700" : highlight ? "text-blue-700" : "text-slate-800"}`}>{value}</p>
      {split && (
        <p className="mt-0.5 text-xs font-medium" data-split>
          <span className={split[0] > 0 ? "text-red-700" : "text-slate-400"}>{split[0]} קריטיות</span>
          <span className="text-slate-400"> · </span>
          <span className="text-slate-600">{split[1] - split[0]} רגילות</span>
        </p>
      )}
      {sub && <p className="mt-0.5 text-xs text-slate-400">{sub}</p>}
      {href && <span className={`absolute top-3 left-3 text-xs ${on ? "text-violet-600" : "text-slate-300 group-hover:text-violet-500"}`}>{on ? "●" : "↙"}</span>}
    </>
  );
  const cls = `card group relative block overflow-hidden p-4 ${danger ? "border-red-200 bg-red-50" : highlight ? "border-blue-200 bg-blue-50" : ""} ${on ? "ring-2 ring-violet-500" : ""}`;
  return href ? (
    <Link href={href} className={`${cls} transition hover:-translate-y-0.5 hover:shadow-md hover:ring-2 hover:ring-violet-300`}>{body}</Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Filter({ label, name, value, options }: { label: string; name: string; value: string; options: Record<string, string> }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <select id={name} name={name} defaultValue={value} className="field">
        {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </div>
  );
}
