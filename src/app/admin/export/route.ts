import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { categoryLabel, formatDate, STATUSES, URGENCY_SHORT, type Status, type Urgency } from "@/lib/constants";

/** CSV export (UTF-8 with BOM so Excel shows Hebrew correctly). */
export async function GET() {
  const staff = await requireStaff();
  const isManager = staff.role === "manager";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .select("id, created_at, updated_at, requester_name, requester_phone, requester_email, floor, room, category, category_other, description, team, urgency, status, cancel_reason, resolved_at, handler:handlers!tickets_handler_id_fkey(full_name), teams(name)")
    .order("id", { ascending: false })
    .range(0, 9999);
  if (error) return new Response("Export failed", { status: 500 });

  // Ratings are included only for managers (and RLS returns nothing to others anyway).
  const feedback = new Map<number, { rating: number; comment: string | null }>();
  if (isManager) {
    const { data: fb } = await supabase.from("ticket_feedback").select("ticket_id, rating, comment");
    for (const f of fb ?? []) feedback.set(f.ticket_id, f);
  }

  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    // Quote everything; neutralise spreadsheet formula injection.
    return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const header = ["מזהה פנייה", "תאריך פתיחה", "תאריך עדכון אחרון", "שם מלא", "טלפון", "מייל", "קומה", "חדר או אזור", "נושא הפנייה", "תיאור", "צוות מטפל", "גורם מטפל", "דחיפות", "סטטוס", "סיבת ביטול", "תאריך טיפול", ...(isManager ? ["דירוג", "משוב"] : [])];
  const rows = (data ?? []).map((t) => [
    t.id, formatDate(t.created_at), formatDate(t.updated_at),
    t.requester_name, t.requester_phone, t.requester_email, t.floor, t.room,
    categoryLabel(t.category, t.category_other), t.description,
    (t.teams as unknown as { name: string } | null)?.name ?? t.team,
    (t.handler as unknown as { full_name: string } | null)?.full_name,
    URGENCY_SHORT[t.urgency as Urgency], STATUSES[t.status as Status], t.cancel_reason,
    t.resolved_at && formatDate(t.resolved_at),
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
