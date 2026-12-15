"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { commentSchema, ticketUpdateSchema } from "@/lib/validation";
import { STATUSES, URGENCY_SHORT } from "@/lib/constants";

export async function updateTicket(ticketId: number, formData: FormData) {
  const staff = await requireStaff();
  const parsed = ticketUpdateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const next = parsed.data;

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("tickets")
    .select("status, urgency, assigned_to")
    .eq("id", ticketId)
    .single();
  if (!current) return;

  const events: { ticket_id: number; author_id: string; kind: string; body: string }[] = [];
  if (current.status !== next.status)
    events.push({ ticket_id: ticketId, author_id: staff.id, kind: "status",
      body: `סטטוס שונה: ${STATUSES[current.status as keyof typeof STATUSES]} ← ${STATUSES[next.status]}` });
  if (current.urgency !== next.urgency)
    events.push({ ticket_id: ticketId, author_id: staff.id, kind: "urgency",
      body: `דחיפות שונתה: ${URGENCY_SHORT[current.urgency as keyof typeof URGENCY_SHORT]} ← ${URGENCY_SHORT[next.urgency]}` });
  if (current.assigned_to !== next.assigned_to) {
    let name = "ללא";
    if (next.assigned_to) {
      const { data: t } = await supabase.from("technicians").select("full_name").eq("id", next.assigned_to).single();
      name = t?.full_name ?? "?";
    }
    events.push({ ticket_id: ticketId, author_id: staff.id, kind: "assign", body: `שויך ל: ${name}` });
  }
  if (!events.length) return;

  const { error } = await supabase.from("tickets").update(next).eq("id", ticketId);
  if (error) throw error;
  await supabase.from("ticket_events").insert(events);

  revalidatePath(`/admin/tickets/${ticketId}`);
}

export async function addComment(ticketId: number, formData: FormData) {
  const staff = await requireStaff();
  const parsed = commentSchema.safeParse({
    body: formData.get("body"),
    is_public: formData.get("is_public") === "on",
  });
  if (!parsed.success) return;

  const supabase = await createClient();
  const { error } = await supabase.from("ticket_events").insert({
    ticket_id: ticketId,
    author_id: staff.id,
    kind: parsed.data.is_public ? "reply" : "note",
    body: parsed.data.body,
    is_public: parsed.data.is_public,
  });
  if (error) throw error;

  // First reply to the requester moves a new ticket into "in progress".
  if (parsed.data.is_public) {
    await supabase.from("tickets").update({ status: "in_progress" }).eq("id", ticketId).eq("status", "new");
  }

  revalidatePath(`/admin/tickets/${ticketId}`);
}
