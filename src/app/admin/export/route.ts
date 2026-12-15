import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { categoryLabel, formatDate, STATUSES, URGENCY_SHORT, type Status, type Urgency } from "@/lib/constants";

/** CSV export (UTF-8 with BOM so Excel shows Hebrew correctly). */
export async function GET() {
  await requireStaff();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .select("id, created_at, requester_name, requester_phone, requester_email, floor, room, category, category_other, description, urgency, status, resolved_at, technicians(full_name)")
    .order("id", { ascending: false })
    .range(0, 9999);
  if (error) return new Response("Export failed", { status: 500 });

  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    // Quote everything; neutralise spreadsheet formula injection.
    return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const header = ["מספר", "נפתחה", "שם מלא", "טלפון", "מייל", "קומה", "חדר / אזור", "סוג פנייה", "הסבר", "דחיפות", "סטטוס", "מטפל", "נפתרה"];
  const rows = (data ?? []).map((t) => [
    t.id, formatDate(t.created_at), t.requester_name, t.requester_phone, t.requester_email, t.floor, t.room,
    categoryLabel(t.category, t.category_other), t.description, URGENCY_SHORT[t.urgency as Urgency],
    STATUSES[t.status as Status],
    (t.technicians as unknown as { full_name: string } | null)?.full_name, t.resolved_at && formatDate(t.resolved_at),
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
