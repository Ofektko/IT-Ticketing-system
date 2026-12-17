"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { cancelSchema, commentSchema, ticketUpdateSchema, transferSchema } from "@/lib/validation";
import { emailRequester, emailTeam } from "@/lib/notifications";
import { OPEN_STATUSES, SETTABLE_STATUSES, STATUSES, URGENCY_SHORT, type Status } from "@/lib/constants";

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
    .select("status, urgency, handler_id")
    .eq("id", ticketId)
    .single();
  if (!current) return back(ticketId);

  // Cancelling has its own form (mandatory reason); it can't be chosen here.
  if (next.status !== current.status && !SETTABLE_STATUSES.includes(next.status)) {
    return back(ticketId, "לביטול פנייה יש להשתמש בטופס הביטול");
  }

  // Every closed ticket must be credited to someone.
  if (next.status === "resolved" && current.status !== "resolved" && !next.handler_id) {
    return back(ticketId, "לא ניתן לסגור פנייה ללא גורם מטפל – יש לבחור גורם מטפל");
  }

  const events: EventRow[] = [];
  if (current.status !== next.status)
    events.push({ ticket_id: ticketId, author_id: staff.id, kind: "status",
      body: `סטטוס שונה: ${STATUSES[current.status as Status]} ← ${STATUSES[next.status]}` });
  if (current.urgency !== next.urgency)
    events.push({ ticket_id: ticketId, author_id: staff.id, kind: "urgency",
      body: `דחיפות שונתה: ${URGENCY_SHORT[current.urgency as keyof typeof URGENCY_SHORT]} ← ${URGENCY_SHORT[next.urgency]}` });
  if (current.handler_id !== next.handler_id) {
    let name = "ללא";
    if (next.handler_id) {
      const { data: handler } = await supabase
        .from("handlers").select("full_name, active").eq("id", next.handler_id).single();
      if (!handler?.active) return back(ticketId, "גורם מטפל לא קיים");
      name = handler.full_name;
    }
    events.push({ ticket_id: ticketId, author_id: staff.id, kind: "assign", body: `גורם מטפל: ${name}` });
  }
  if (!events.length) return back(ticketId);

  // Only if nobody changed the status in the meantime: several technicians pressing the same
  // button at once must produce one change, one timeline entry and one e-mail – not one each.
  const { data: updated, error } = await supabase
    .from("tickets").update(next).eq("id", ticketId).eq("status", current.status).select("id");
  if (error) throw error;
  if (!updated?.length) return back(ticketId, "הפנייה עודכנה בינתיים על ידי מישהו אחר – הדף רוענן, נא לבדוק ולנסות שוב");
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

  // The new team picks its own handler, so the ticket arrives unassigned.
  const { data: moved, error } = await supabase
    .from("tickets")
    .update({ team: target.slug, handler_id: null })
    .eq("id", ticketId)
    .eq("team", current.team) // a parallel transfer already moved it → do nothing twice
    .select("id");
  if (error) throw error;
  if (!moved?.length) return back(ticketId, "הפנייה עודכנה בינתיים על ידי מישהו אחר – הדף רוענן, נא לבדוק ולנסות שוב");
  await supabase.from("ticket_events").insert({
    ticket_id: ticketId,
    author_id: staff.id,
    kind: "transfer",
    body: `הפנייה הועברה מצוות ${fromName} לצוות ${target.name}.\n${parsed.data.note}`,
    is_public: true, // the requester sees why and to whom it moved
  });

  await Promise.all([
    emailTeam(ticketId, { transferredFrom: current.team }),
    emailRequester(ticketId, { kind: "transferred", teamName: target.name, note: parsed.data.note }),
  ]);
  revalidatePath("/admin");
  back(ticketId);
}

/** Cancel with a mandatory reason; the requester gets an e-mail with the reason. */
export async function cancelTicket(ticketId: number, formData: FormData) {
  const staff = await requireStaff();
  const parsed = cancelSchema.safeParse({ reason: formData.get("reason") });
  if (!parsed.success) return back(ticketId, parsed.error.issues[0].message);
  const handlerId = Number(formData.get("handler_id")) || null;
  if (!handlerId) return back(ticketId, "לא ניתן לסגור פנייה ללא גורם מטפל – יש לבחור גורם מטפל");

  const supabase = await createClient();
  const [{ data: current }, { data: handler }] = await Promise.all([
    supabase.from("tickets").select("handler_id").eq("id", ticketId).single(),
    supabase.from("handlers").select("full_name, active").eq("id", handlerId).single(),
  ]);
  if (!handler || (!handler.active && current?.handler_id !== handlerId)) return back(ticketId, "גורם מטפל לא קיים");
  const { data: done, error } = await supabase
    .from("tickets")
    .update({ status: "cancelled", cancel_reason: parsed.data.reason, handler_id: handlerId })
    .eq("id", ticketId)
    .in("status", OPEN_STATUSES) // already closed (e.g. a double click) → no second e-mail
    .select("id");
  if (error) throw error;
  if (!done?.length) return back(ticketId);
  if (current?.handler_id !== handlerId)
    await supabase.from("ticket_events").insert({
      ticket_id: ticketId, author_id: staff.id, kind: "assign", body: `גורם מטפל: ${handler.full_name}`,
    });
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
