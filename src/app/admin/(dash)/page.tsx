import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { ORG } from "@/lib/org";
import {
  CATEGORIES, categoryLabel, STATUSES, STATUS_STYLE, URGENCY_SHORT, URGENCY_STYLE, OPEN_STATUSES, formatDate,
  type Status, type Urgency,
} from "@/lib/constants";

export const metadata = { title: "פניות | מוקד IT" };

const PAGE_SIZE = 50;

type Stats = {
  open: number; new: number; critical_open: number; today: number;
  resolved_7d: number; avg_resolve_hours: number | null;
};

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) ?? "";

  const status = one("status") || "open";
  const category = one("category");
  const urgency = one("urgency");
  const floor = one("floor");
  const assignee = one("assignee");
  const q = one("q").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  const page = Math.max(1, Number(one("page")) || 1);

  const supabase = await createClient();

  let query = supabase
    .from("tickets")
    .select(
      "id, requester_name, requester_phone, floor, room, category, category_other, description, urgency, status, created_at, technicians(full_name)",
      { count: "exact" },
    );

  if (status === "open") query = query.in("status", OPEN_STATUSES);
  else if (status in STATUSES) query = query.eq("status", status);
  if (category in CATEGORIES) query = query.eq("category", category);
  if (urgency in URGENCY_SHORT) query = query.eq("urgency", urgency);
  if (ORG.floors.includes(floor)) query = query.eq("floor", floor);
  if (assignee === "me") query = query.eq("assigned_to", staff.id);
  if (assignee === "none") query = query.is("assigned_to", null);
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

  const [{ data: tickets, count, error }, { data: statsRaw }] = await Promise.all([
    query,
    supabase.rpc("ticket_stats"),
  ]);
  if (error) throw error;
  const stats = statsRaw as Stats | null;

  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const pageHref = (p: number) => {
    const params = new URLSearchParams({ status, category, urgency, floor, assignee, q, page: String(p) });
    return `/admin?${params}`;
  };

  return (
    <div className="space-y-6">
      {stats && (
        <section className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <Stat label="פניות פתוחות" value={stats.open} />
          <Stat label="חדשות (לא טופלו)" value={stats.new} highlight={stats.new > 0} />
          <Stat label="קריטיות פתוחות" value={stats.critical_open} danger={stats.critical_open > 0} />
          <Stat label="נפתחו היום" value={stats.today} />
          <Stat label="נפתרו ב-7 ימים" value={stats.resolved_7d} />
          <Stat label="זמן פתרון ממוצע" value={stats.avg_resolve_hours != null ? `${stats.avg_resolve_hours} ש'` : "—"} />
        </section>
      )}

      <form className="card flex flex-wrap items-end gap-3" method="get">
        <Filter label="סטטוס" name="status" value={status}
          options={{ open: "פתוחות", all: "הכל", ...STATUSES }} />
        <Filter label="סוג פנייה" name="category" value={category}
          options={{ "": "הכל", ...CATEGORIES }} />
        <Filter label="דחיפות" name="urgency" value={urgency}
          options={{ "": "הכל", ...URGENCY_SHORT }} />
        <Filter label="קומה" name="floor" value={floor}
          options={{ "": "הכל", ...Object.fromEntries(ORG.floors.map((f) => [f, f])) }} />
        <Filter label="משויך ל" name="assignee" value={assignee}
          options={{ "": "כולם", me: "אליי", none: "לא משויך" }} />
        <div className="min-w-48 flex-1">
          <label className="label" htmlFor="q">חיפוש</label>
          <input id="q" name="q" defaultValue={q} className="field" placeholder="מס' פנייה, שם, טלפון, חדר, תיאור" />
        </div>
        <button className="btn">סינון</button>
        <a href="/admin/export" className="btn-secondary">ייצוא ל-Excel</a>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b bg-slate-50 text-right text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3">#</th>
              <th className="px-4 py-3">סוג פנייה</th>
              <th className="px-4 py-3">פונה</th>
              <th className="px-4 py-3">מיקום</th>
              <th className="px-4 py-3">דחיפות</th>
              <th className="px-4 py-3">סטטוס</th>
              <th className="px-4 py-3">מטפל</th>
              <th className="px-4 py-3">נפתחה</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {tickets?.map((t) => {
              const tech = t.technicians as unknown as { full_name: string } | null;
              return (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-slate-500">{t.id}</td>
                  <td className="px-4 py-3">
                    <Link href={`/admin/tickets/${t.id}`} className="font-medium text-blue-700 hover:underline">
                      {categoryLabel(t.category, t.category_other)}
                    </Link>
                    <span className="block max-w-md truncate text-xs text-slate-500">{t.description}</span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {t.requester_name}
                    <span className="block text-xs text-slate-500" dir="ltr">{t.requester_phone}</span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-600">קומה {t.floor} · {t.room}</td>
                  <td className="px-4 py-3"><span className={`badge ${URGENCY_STYLE[t.urgency as Urgency]}`}>{URGENCY_SHORT[t.urgency as Urgency]}</span></td>
                  <td className="px-4 py-3"><span className={`badge ${STATUS_STYLE[t.status as Status]}`}>{STATUSES[t.status as Status]}</span></td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-600">{tech?.full_name ?? <span className="text-slate-400">—</span>}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-500">{formatDate(t.created_at)}</td>
                </tr>
              );
            })}
            {!tickets?.length && (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">אין פניות שתואמות את הסינון 🎉</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3 text-sm">
          {page > 1 && <Link className="btn-secondary" href={pageHref(page - 1)}>הקודם</Link>}
          <span>עמוד {page} מתוך {totalPages} ({count} פניות)</span>
          {page < totalPages && <Link className="btn-secondary" href={pageHref(page + 1)}>הבא</Link>}
        </nav>
      )}
    </div>
  );
}

function Stat({ label, value, highlight, danger }: { label: string; value: number | string; highlight?: boolean; danger?: boolean }) {
  return (
    <div className={`card p-4 ${danger ? "border-red-300 bg-red-50" : highlight ? "border-blue-300 bg-blue-50" : ""}`}>
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${danger ? "text-red-700" : ""}`}>{value}</p>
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
