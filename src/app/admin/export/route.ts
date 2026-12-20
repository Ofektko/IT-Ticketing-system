import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { detailRows } from "@/lib/details";
import { categoryLabel, formatDate, STATUSES, URGENCY_SHORT, type Status, type Urgency } from "@/lib/constants";

/** CSV export (UTF-8 with BOM so Excel shows Hebrew correctly). */
export async function GET() {
  const staff = await requireStaff();
  const isManager = staff.role === "manager";
  const supabase = await createClient();
  // Paged: the API returns at most 1,000 rows per request, so a single query would silently cut the file.
  const data = [];
  for (let from = 0; ; from += 1000) {
    const { data: page, error } = await supabase
      .from("tickets")
      .select("id, created_at, updated_at, requester_name, requester_phone, requester_email, floor, room, category, category_other, description, details, team, urgency, status, cancel_reason, resolved_at, closed_at, handler:handlers!tickets_handler_id_fkey(full_name), teams!tickets_team_fkey(name)")
      .order("id", { ascending: false })
      .range(from, from + 999);
    if (error) return new Response("Export failed", { status: 500 });
    data.push(...(page ?? []));
    if (!page || page.length < 1000) break;
  }

  // Ratings are included only for managers (and RLS returns nothing to others anyway).
  const feedback = new Map<number, { rating: number; comment: string | null }>();
  if (isManager) {
    const { data: fb } = await supabase.from("ticket_feedback").select("ticket_id, rating, comment").range(0, 99999);
    for (const f of fb ?? []) feedback.set(f.ticket_id, f);
  }

  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    // Quote everything; neutralise spreadsheet formula injection.
    return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const header = ["מזהה פנייה", "תאריך פתיחה", "תאריך עדכון אחרון", "שם מלא", "טלפון", "מייל", "קומה", "חדר או אזור", "נושא הפנייה", "תיאור", "פרטים נוספים", "צוות מטפל", "גורם מטפל", "דחיפות", "סטטוס", "סיבת ביטול", "תאריך סגירה", ...(isManager ? ["דירוג", "משוב"] : [])];
  const rows = data.map((t) => [
    t.id, formatDate(t.created_at), formatDate(t.updated_at),
    t.requester_name, t.requester_phone, t.requester_email, t.floor, t.room,
    categoryLabel(t.category, t.category_other), t.description,
    detailRows(t.details).map(([k, v]) => `${k}: ${v}`).join(" | "),
    (t.teams as unknown as { name: string } | null)?.name ?? t.team,
    (t.handler as unknown as { full_name: string } | null)?.full_name,
    URGENCY_SHORT[t.urgency as Urgency], STATUSES[t.status as Status], t.cancel_reason,
    t.closed_at && formatDate(t.closed_at),
    ...(isManager ? [feedback.get(t.id)?.rating, feedback.get(t.id)?.comment] : []),
  ]);
  const csv = "﻿" + [header, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="tickets-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
