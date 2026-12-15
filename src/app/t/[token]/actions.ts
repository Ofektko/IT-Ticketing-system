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
    .select("id, status, rating, team")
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
  if (!t || t.status !== "resolved" || t.rating || !parsed.success) redirect(`/t/${token}`);

  const db = createAdminClient();
  const feedback = parsed.data.feedback || null;
  await db
    .from("tickets")
    .update({ rating: parsed.data.rating, feedback, rated_at: new Date().toISOString() })
    .eq("id", t.id);
  await db.from("ticket_events").insert({
    ticket_id: t.id,
    kind: "feedback",
    body: `דירוג: ${"★".repeat(parsed.data.rating)} (${parsed.data.rating}/5)${feedback ? `\n${feedback}` : ""}`,
  });
  redirect(`/t/${token}?done=feedback`);
}

/** Requester reopens a cancelled or resolved ticket. */
export async function reopenTicket(token: string, formData: FormData) {
  const t = await findTicket(token);
  const parsed = reopenSchema.safeParse({ message: formData.get("message") });
  if (!t || !["resolved", "cancelled"].includes(t.status) || !parsed.success) redirect(`/t/${token}`);

  const db = createAdminClient();
  await db.from("tickets").update({ status: "new" }).eq("id", t.id);
  await db.from("ticket_events").insert({
    ticket_id: t.id,
    kind: "reopen",
    body: parsed.data.message,
    is_public: true,
  });
  await emailTeam(t.id, { reopened: true });
  redirect(`/t/${token}?done=reopen`);
}
