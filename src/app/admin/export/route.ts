import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { CATEGORIES, STATUSES, URGENCY_SHORT, type Category, type Status, type Urgency } from "@/lib/constants";

/** CSV export (UTF-8 with BOM so Excel shows Hebrew correctly). */
export async function GET() {
  await requireStaff();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .select("id, created_at, requester_name, department, category, urgency, subject, status, resolved_at, technicians(full_name)")
    .order("id", { ascending: false })
    .range(0, 9999);
  if (error) return new Response("Export failed", { status: 500 });

  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    // Quote everything; neutralise spreadsheet formula injection.
    return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const header = ["מספר", "נפתחה", "פונה", "מחלקה", "קטגוריה", "דחיפות", "נושא", "סטטוס", "מטפל", "נפתרה"];
  const rows = (data ?? []).map((t) => [
    t.id, t.created_at, t.requester_name, t.department,
    CATEGORIES[t.category as Category], URGENCY_SHORT[t.urgency as Urgency], t.subject,
    STATUSES[t.status as Status],
    (t.technicians as unknown as { full_name: string } | null)?.full_name, t.resolved_at,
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
