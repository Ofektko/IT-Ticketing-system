import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { ORG } from "@/lib/org";
import {
  CATEGORIES, categoryLabel, STATUSES, STATUS_BAR, STATUS_STYLE, URGENCY_SHORT, URGENCY_STYLE, OPEN_STATUSES, formatDate,
  type Status, type Urgency,
} from "@/lib/constants";

export const metadata = { title: "פניות | מוקד IT" };

const PAGE_SIZE = 50;
const NOTE_KINDS = ["note", "reply", "transfer", "cancel", "reopen"];

type Stats = {
  open: number; new: number; critical_open: number; today: number;
  resolved_7d: number; avg_resolve_hours: number | null;
};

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
  const q = one("q").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  const page = Math.max(1, Number(one("page")) || 1);

  let query = supabase
    .from("tickets")
    .select(
      "id, requester_name, requester_phone, floor, room, category, category_other, description, urgency, status, team, created_at, updated_at, handler:handlers!tickets_handler_id_fkey(full_name)",
      { count: "exact" },
    );

  if (team !== "all") query = query.eq("team", team);
  if (status === "open") query = query.in("status", OPEN_STATUSES);
  else if (status in STATUSES) query = query.eq("status", status);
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
  if (status === "open") query = query.order("urgency", { ascending: false });
  query = query
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const pTeam = team === "all" ? null : team;
  const [{ data: tickets, count, error }, { data: statsRaw }, { data: fbRaw }] = await Promise.all([
    query,
    supabase.rpc("ticket_stats", { p_team: pTeam }),
    // Ratings are managers-only (also enforced by RLS on ticket_feedback).
    isManager ? supabase.rpc("feedback_stats", { p_team: pTeam }) : Promise.resolve({ data: null }),
  ]);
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
    `/admin?${new URLSearchParams({ team, status, category, floor, assignee, q, page: "1", ...over })}`;

  const heading =
    (status === "open" ? "פניות פתוחות" : status in STATUSES ? `פניות – ${STATUSES[status as Status]}` : "כל הפניות") +
    (team === "all" ? " – כל הצוותים" : ` צוות ${teamNames[team] ?? team}`);

  return (
    <div className="space-y-5">
      <nav className="flex flex-wrap gap-2">
        {[...(teams ?? []).map((t) => [t.slug, `צוות ${t.name}`]), ["all", "כל הצוותים"]].map(([slug, label]) => (
          <Link
            key={slug}
            href={href({ team: slug })}
            className={`rounded-full px-5 py-2 text-sm font-semibold transition ${team === slug ? "bg-gradient-to-l from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/20" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"}`}
          >
            {label}
            {slug === staff.team && <span className="ms-1 text-xs opacity-75">(הצוות שלי)</span>}
          </Link>
        ))}
      </nav>

      {stats && (
        <section className={`grid grid-cols-2 gap-3 md:grid-cols-4 ${isManager ? "xl:grid-cols-7" : "xl:grid-cols-6"}`}>
          <Stat label="פניות פתוחות" value={stats.open} />
          <Stat label="חדשות (לא טופלו)" value={stats.new} highlight={stats.new > 0} />
          <Stat label="קריטיות פתוחות" value={stats.critical_open} danger={stats.critical_open > 0} />
          <Stat label="נפתחו היום" value={stats.today} />
          <Stat label="טופלו ב-7 ימים" value={stats.resolved_7d} />
          <Stat label="זמן טיפול ממוצע (30 י')" value={stats.avg_resolve_hours != null ? `${stats.avg_resolve_hours} ש'` : "—"} />
          {isManager && (
            <Stat label={`דירוג ממוצע (30 י', ${fb?.count ?? 0} דירוגים) · מנהלים`} value={fb?.avg_rating != null ? `${fb.avg_rating} ★` : "—"} />
          )}
        </section>
      )}

      <form className="card flex flex-wrap items-end gap-3" method="get">
        <input type="hidden" name="team" value={team} />
        <Filter label="סטטוס" name="status" value={status} options={{ open: "פתוחות", all: "הכל", ...STATUSES }} />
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

      <h1 className="text-xl font-bold">
        {heading} <span className="text-base font-normal text-slate-500">({count ?? 0})</span>
      </h1>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50/80 text-right text-xs whitespace-nowrap text-slate-500">
            <tr>
              <Th>תאריך עדכון אחרון</Th>
              <Th>סטטוס</Th>
              <Th>תאריך פתיחה</Th>
              <Th>חדר או אזור</Th>
              <Th>קומה</Th>
              <Th>טלפון</Th>
              <Th>שם מלא</Th>
              <Th>תיאור</Th>
              <Th>נושא הפנייה</Th>
              <Th>מזהה פנייה</Th>
              <Th>הערות</Th>
              <Th>צוות מטפל</Th>
              <Th>גורם מטפל</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tickets?.map((t) => {
              const tech = t.handler as unknown as { full_name: string } | null;
              const urgency = t.urgency as Urgency;
              const link = `/admin/tickets/${t.id}`;
              const note = latestNote.get(t.id);
              return (
                <tr key={t.id} className="align-top transition hover:bg-blue-50/40">
                  <Td nowrap muted><span className={`me-2 inline-block h-2 w-2 rounded-full ${STATUS_BAR[t.status as Status]}`} />{formatDate(t.updated_at)}</Td>
                  <Td nowrap>
                    <span className={`badge ${STATUS_STYLE[t.status as Status]}`}>{STATUSES[t.status as Status]}</span>
                    {(urgency === "high" || urgency === "critical") && (
                      <span className={`badge ms-1 ${URGENCY_STYLE[urgency]}`}>{URGENCY_SHORT[urgency]}</span>
                    )}
                  </Td>
                  <Td nowrap muted>{formatDate(t.created_at)}</Td>
                  <Td>{t.room}</Td>
                  <Td nowrap>{t.floor}</Td>
                  <Td nowrap><span dir="ltr">{t.requester_phone}</span></Td>
                  <Td nowrap>{t.requester_name}</Td>
                  <Td>
                    <Link href={link} className="line-clamp-2 max-w-xs hover:underline" title={t.description}>
                      {t.description}
                    </Link>
                  </Td>
                  <Td>
                    <Link href={link} className="font-medium text-blue-700 hover:underline">
                      {categoryLabel(t.category, t.category_other)}
                    </Link>
                  </Td>
                  <Td nowrap>
                    <Link href={link} className="font-mono font-semibold text-blue-700 hover:underline">{t.id}</Link>
                  </Td>
                  <Td>
                    {note ? <span className="line-clamp-2 max-w-xs text-slate-600" title={note}>{note}</span> : <Dash />}
                  </Td>
                  <Td nowrap>{teamNames[t.team] ?? t.team}</Td>
                  <Td nowrap>{tech?.full_name ?? <Dash />}</Td>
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

function Stat({ label, value, highlight, danger }: { label: string; value: number | string; highlight?: boolean; danger?: boolean }) {
  return (
    <div className={`card relative overflow-hidden p-4 ${danger ? "border-red-200 bg-red-50" : highlight ? "border-blue-200 bg-blue-50" : ""}`}>
      <span className={`absolute inset-y-0 right-0 w-1 ${danger ? "bg-red-500" : highlight ? "bg-blue-500" : "bg-slate-200"}`} />
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-3xl font-bold ${danger ? "text-red-700" : highlight ? "text-blue-700" : "text-slate-800"}`}>{value}</p>
    </div>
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
