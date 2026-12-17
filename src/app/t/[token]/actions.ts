"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { feedbackSchema, reopenSchema } from "@/lib/validation";
import { emailTeam } from "@/lib/notifications";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function findTicket(token: string) {
  if (!UUID.test(token)) return null;
  const { data } = await createAdminClient()
    .from("tickets")
    .select("id, status, team")
    .eq("tracking_token", token)
    .maybeSingle();
  return data;
}

/** Requester rates a resolved ticket (once). */
export async function submitFeedback(token: string, formData: FormData) {
  const t = await findTicket(token);
  const parsed = feedbackSchema.safeParse({
    rating: formData.get("rating"),
    feedback: formData.get("feedback") ?? undefined,
  });
  if (!t || t.status !== "resolved" || !parsed.success) redirect(`/t/${token}`);

  // Stored in ticket_feedback, which only managers can read (RLS). Not added to the
  // ticket timeline, so technicians never see ratings. Primary key ⇒ one rating per ticket.
  await createAdminClient()
    .from("ticket_feedback")
    .insert({ ticket_id: t.id, rating: parsed.data.rating, comment: parsed.data.feedback || null });
  redirect(`/t/${token}?done=feedback`);
}

/** Requester reopens a cancelled or resolved ticket. */
export async function reopenTicket(token: string, formData: FormData) {
  const t = await findTicket(token);
  const parsed = reopenSchema.safeParse({ message: formData.get("message") });
  if (!t || !["resolved", "cancelled"].includes(t.status) || !parsed.success) redirect(`/t/${token}`);

  const db = createAdminClient();
  // Only the first of several clicks reopens; the rest find it already open.
  const { data: reopened } = await db
    .from("tickets").update({ status: "new" }).eq("id", t.id).in("status", ["resolved", "cancelled"]).select("id");
  if (!reopened?.length) redirect(`/t/${token}?done=reopen`);
  await db.from("ticket_events").insert({
    ticket_id: t.id,
    kind: "reopen",
    body: parsed.data.message,
    is_public: true,
  });
  // The DB trigger snapshotted how the ticket was closed; attach the requester's reason.
  const { data: last } = await db
    .from("ticket_reopens").select("id").eq("ticket_id", t.id)
    .order("id", { ascending: false }).limit(1).maybeSingle();
  if (last) await db.from("ticket_reopens").update({ message: parsed.data.message }).eq("id", last.id);
  await emailTeam(t.id, { reopened: true });
  redirect(`/t/${token}?done=reopen`);
}
