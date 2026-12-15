"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { makeTicketSchema, fieldErrors } from "@/lib/validation";
import { clientIpHash, checkAndRecord } from "@/lib/rate-limit";
import { notifyNewTicket } from "@/lib/notify";
import { RATE_LIMIT } from "@/lib/constants";
import { ORG } from "@/lib/org";

export type SubmitState = {
  message?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
};

export async function submitTicket(_prev: SubmitState, formData: FormData): Promise<SubmitState> {
  const raw = Object.fromEntries(
    [...formData.entries()].filter(([, v]) => typeof v === "string"),
  ) as Record<string, string>;

  // Honeypot: real users never see or fill this field.
  if (raw.website) return { message: "הבקשה נדחתה." };

  const parsed = makeTicketSchema(ORG.floors).safeParse(raw);
  if (!parsed.success) {
    return { errors: fieldErrors(parsed.error), values: raw, message: "נא לתקן את השדות המסומנים." };
  }

  const db = createAdminClient();

  const allowed = await checkAndRecord(db, await clientIpHash());
  if (!allowed) {
    return {
      values: raw,
      message: `נשלחו יותר מ-${RATE_LIMIT.max} פניות ב-${RATE_LIMIT.windowMinutes} הדקות האחרונות מהרשת שלכם. נסו שוב בעוד כמה דקות.`,
    };
  }

  const { data: ticket, error } = await db
    .from("tickets")
    .insert(parsed.data)
    .select("id, tracking_token")
    .single();

  if (error || !ticket) {
    console.error("insert failed", error);
    return { values: raw, message: "אירעה שגיאה בשמירת הפנייה. נסו שוב בעוד רגע." };
  }

  await notifyNewTicket({ id: ticket.id, ...parsed.data });

  redirect(`/t/${ticket.tracking_token}?new=1`);
}
