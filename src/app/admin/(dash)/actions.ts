"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { cancelSchema, commentSchema, ticketUpdateSchema, transferSchema } from "@/lib/validation";
import { emailRequester, emailTeam } from "@/lib/notifications";
import { SETTABLE_STATUSES, STATUSES, URGENCY_SHORT, type Status } from "@/lib/constants";

type EventRow = {
  ticket_id: number;
  author_id: string;
  kind: string;
  body: string;
  is_public?: boolean;
};

const back = (id: number, err?: string) =>
  redirect(`/admin/tickets/${id}${err ? `?error=${encodeURIComponent(err)}` : ""}`);

/** Status / urgency / assignee. Marking "resolved" e-mails the requester a rating request. */
export async function updateTicket(ticketId: number, formData: FormData) {
  const staff = await requireStaff();
  const parsed = ticketUpdateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return back(ticketId, "נתונים לא תקינים");
  const next = parsed.data;

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("tickets")
    .select("status, urgency, assigned_to, team")
    .eq("id", ticketId)
    .single();
  if (!current) return back(ticketId);

  // Cancelling has its own form (mandatory reason); it can't be chosen here.
  if (next.status !== current.status && !SETTABLE_STATUSES.includes(next.status)) {
    return back(ticketId, "לביטול פנייה יש להשתמש בטופס הביטול");
  }

  const events: EventRow[] = [];
  if (current.status !== next.status)
    events.push({ ticket_id: ticketId, author_id: staff.id, kind: "status",
      body: `סטטוס שונה: ${STATUSES[current.status as Status]} ← ${STATUSES[next.status]}` });
  if (current.urgency !== next.urgency)
    events.push({ ticket_id: ticketId, author_id: staff.id, kind: "urgency",
      body: `דחיפות שונתה: ${URGENCY_SHORT[current.urgency as keyof typeof URGENCY_SHORT]} ← ${URGENCY_SHORT[next.urgency]}` });
  if (current.assigned_to !== next.assigned_to) {
    let name = "ללא";
    if (next.assigned_to) {
      const { data: tech } = await supabase
        .from("technicians").select("full_name, team").eq("id", next.assigned_to).single();
      if (!tech || tech.team !== current.team) return back(ticketId, "ניתן לשייך רק לטכנאי מהצוות המטפל");
      name = tech.full_name;
    }
    events.push({ ticket_id: ticketId, author_id: staff.id, kind: "assign", body: `גורם מטפל: ${name}` });
  }
  if (!events.length) return back(ticketId);

  const { error } = await supabase.from("tickets").update(next).eq("id", ticketId);
  if (error) throw error;
  await supabase.from("ticket_events").insert(events);

  if (next.status === "resolved" && current.status !== "resolved") {
    await emailRequester(ticketId, { kind: "resolved" });
  }
  revalidatePath(`/admin/tickets/${ticketId}`);
  back(ticketId);
}

/** Move a ticket to another team. A note is mandatory. */
export async function transferTicket(ticketId: number, formData: FormData) {
  const staff = await requireStaff();
  const parsed = transferSchema.safeParse({ team: formData.get("team"), note: formData.get("note") });
  if (!parsed.success) return back(ticketId, parsed.error.issues[0].message);

  const supabase = await createClient();
  const [{ data: current }, { data: teams }] = await Promise.all([
    supabase.from("tickets").select("team").eq("id", ticketId).single(),
    supabase.from("teams").select("slug, name"),
  ]);
  const target = teams?.find((t) => t.slug === parsed.data.team);
  if (!current || !target || target.slug === current.team) return back(ticketId, "יש לבחור צוות אחר");
  const fromName = teams?.find((t) => t.slug === current.team)?.name ?? current.team;

  // The assignee belongs to the old team, so the ticket returns to the new team's queue.
  const { error } = await supabase
    .from("tickets")
    .update({ team: target.slug, assigned_to: null })
    .eq("id", ticketId);
  if (error) throw error;
  await supabase.from("ticket_events").insert({
    ticket_id: ticketId,
    author_id: staff.id,
    kind: "transfer",
    body: `הועברה מצוות ${fromName} לצוות ${target.name}: ${parsed.data.note}`,
  });

  await emailTeam(ticketId, { transferredFrom: current.team });
  revalidatePath("/admin");
  back(ticketId);
}

/** Cancel with a mandatory reason; the requester gets an e-mail with the reason. */
export async function cancelTicket(ticketId: number, formData: FormData) {
  const staff = await requireStaff();
  const parsed = cancelSchema.safeParse({ reason: formData.get("reason") });
  if (!parsed.success) return back(ticketId, parsed.error.issues[0].message);

  const supabase = await createClient();
  const { error } = await supabase
    .from("tickets")
    .update({ status: "cancelled", cancel_reason: parsed.data.reason })
    .eq("id", ticketId);
  if (error) throw error;
  await supabase.from("ticket_events").insert({
    ticket_id: ticketId,
    author_id: staff.id,
    kind: "cancel",
    body: parsed.data.reason,
    is_public: true,
  });

  await emailRequester(ticketId, { kind: "cancelled", reason: parsed.data.reason });
  revalidatePath("/admin");
  back(ticketId);
}

export async function addComment(ticketId: number, formData: FormData) {
  const staff = await requireStaff();
  const parsed = commentSchema.safeParse({
    body: formData.get("body"),
    is_public: formData.get("is_public") === "on",
  });
  if (!parsed.success) return back(ticketId);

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
  back(ticketId);
}
