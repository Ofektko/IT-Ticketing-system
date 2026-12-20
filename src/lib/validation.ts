import { hasDetails, NO_DESCRIPTION } from "./details";
import { z } from "zod";
import { CATEGORY_KEYS, STATUS_KEYS, URGENCY_KEYS } from "./constants";

/** Request form schema. `floors` comes from the org settings (env). */
export function makeTicketSchema(floors: string[]) {
  return z
    .object({
      requester_name: z.string().trim().min(2, "נא למלא שם מלא").max(100),
      requester_email: z
        .string()
        .trim()
        .max(200)
        .refine((v) => v === "" || z.email().safeParse(v).success, "כתובת מייל לא תקינה")
        .transform((v) => (v === "" ? null : v.toLowerCase()))
        .nullable()
        .optional(),
      requester_phone: z
        .string()
        .trim()
        .min(1, "נא למלא טלפון ליצירת קשר")
        .regex(/^[0-9+\-\s()*#]{3,30}$/, "מספר טלפון לא תקין"),
      floor: z.string({ error: "נא לבחור קומה" }).refine((v) => floors.includes(v), "נא לבחור קומה"),
      room: z.string().trim().min(1, "נא למלא מספר חדר או אזור").max(100),
      category: z.enum(CATEGORY_KEYS, { error: "נא לבחור סוג פנייה" }),
      category_other: z.string().trim().max(100).optional(),
      description: z.string().trim().max(5000).default(""),
    })
    .superRefine((d, ctx) => {
      // Types with their own fields (network, software…) don't need a free-text explanation.
      if (!hasDetails(d.category) && d.description.length < 5) {
        ctx.addIssue({ code: "custom", path: ["description"], message: "נא לפרט את הפנייה" });
      } else if (d.description.length > 0 && d.description.length < 5) {
        ctx.addIssue({ code: "custom", path: ["description"], message: "נא לפרט מעט יותר (לפחות 5 תווים)" });
      }
      if (d.category === "other" && !d.category_other) {
        ctx.addIssue({ code: "custom", path: ["category_other"], message: "נא לפרט את סוג הפנייה" });
      }
    })
    .transform((d) => ({
      ...d,
      category_other: d.category === "other" ? d.category_other! : null,
      description: d.description || NO_DESCRIPTION,
    }));
}

export const ticketUpdateSchema = z.object({
  status: z.enum(STATUS_KEYS),
  urgency: z.enum(URGENCY_KEYS),
  handler_id: z
    .string()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(z.number().int().positive().nullable()),
});

export const transferSchema = z.object({
  team: z.string().min(1),
  note: z.string().trim().min(3, "חובה לכתוב הערת העברה").max(2000),
});

export const cancelSchema = z.object({
  reason: z.string().trim().min(3, "חובה לכתוב את סיבת הביטול").max(2000),
});

export const feedbackSchema = z.object({
  rating: z.coerce.number().int().min(1, "נא לבחור דירוג").max(5),
  feedback: z.string().trim().max(2000).optional(),
});

export const reopenSchema = z.object({
  message: z.string().trim().min(3, "נא לכתוב מדוע לפתוח מחדש").max(2000),
});

export const commentSchema = z.object({
  body: z.string().trim().min(1, "ההודעה ריקה").max(5000),
  is_public: z.boolean(),
});

/** Turn zod issues into { field: firstMessage } for form display. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export const handlerNameSchema = z.object({
  full_name: z.string().trim().min(2, "שם קצר מדי").max(80, "שם ארוך מדי"),
});

const PHONE = /^[\d\s+*#()-]{2,}$/;
const optional = (max: number) =>
  z.string().trim().max(max).transform((v) => (v === "" ? null : v));

export const teamContactSchema = z.object({
  contact_civil_phone: optional(40).refine((v) => v === null || PHONE.test(v), "מספר טלפון לא תקין"),
  contact_red_phone: optional(40).refine((v) => v === null || PHONE.test(v), "מספר טלפון אדום לא תקין"),
  contact_voip: optional(40).refine((v) => v === null || PHONE.test(v), "מספר VoIP לא תקין"),
  contact_note: optional(200),
});

/** Manager sets a new password for a technicians' login (their own password re-checked). */
export const techPasswordSchema = z
  .object({
    user_id: z.uuid("נא לבחור משתמש"),
    next: z.string().min(10, "הסיסמה החדשה חייבת להכיל לפחות 10 תווים").max(72, "הסיסמה ארוכה מדי"),
    confirm: z.string(),
    current: z.string().min(1, "נא להזין את הסיסמה שלך לאימות"),
  })
  .refine((d) => d.next === d.confirm, { message: "הסיסמאות החדשות אינן תואמות", path: ["confirm"] });

export const passwordSchema = z
  .object({
    current: z.string().min(1, "נא להזין את הסיסמה הנוכחית"),
    next: z.string().min(10, "הסיסמה החדשה חייבת להכיל לפחות 10 תווים").max(72, "הסיסמה ארוכה מדי"),
    confirm: z.string(),
  })
  .refine((d) => d.next === d.confirm, { message: "הסיסמאות החדשות אינן תואמות", path: ["confirm"] })
  .refine((d) => d.next !== d.current, { message: "הסיסמה החדשה זהה לנוכחית", path: ["next"] });

export const moveApproverSchema = z.object({
  move_approver_title: optional(60),
  move_approver_name: optional(60),
  move_approver_phone: optional(40).refine((v) => v === null || PHONE.test(v), "מספר טלפון לא תקין"),
});

export const testEmailSchema = z.object({ to: z.email().max(200) });

/** SLA target per urgency, in working hours (0.5 – 400, half-hour steps). */
const slaHours = z.coerce
  .number({ error: "נא להזין מספר שעות" })
  .min(0.5, "יעד SLA חייב להיות לפחות חצי שעה")
  .max(400, "יעד SLA ארוך מדי (עד 400 שעות עבודה)")
  .refine((v) => Number.isInteger(v * 2), "אפשר להזין שעות שלמות או חצאי שעה");
export const slaTargetsSchema = z.object(
  Object.fromEntries(URGENCY_KEYS.map((u) => [u, slaHours])) as Record<(typeof URGENCY_KEYS)[number], typeof slaHours>,
);

export const emailChangeSchema = z.object({
  current: z.string().min(1, "נא להזין את הסיסמה הנוכחית"),
  email: z.email("כתובת מייל לא תקינה").max(200).transform((v) => v.trim().toLowerCase()),
});

// ---------- Admin: logins, teams, routing (managers only) ----------
const TEAM_SLUG = /^[a-z][a-z0-9-]{1,19}$/;
const teamRef = z
  .string()
  .trim()
  .transform((v) => (v === "" || v === "-" ? null : v))
  .refine((v) => v === null || TEAM_SLUG.test(v), "צוות לא תקין");
const staffName = z.string().trim().min(2, "שם קצר מדי").max(80, "שם ארוך מדי");
const staffRole = z.enum(["tech", "manager"], "תפקיד לא תקין");

/** Comma-separated mailboxes that get "new ticket" e-mails; empty = none. */
const notifyEmails = z
  .string()
  .trim()
  .max(500, "רשימת המיילים ארוכה מדי")
  .transform((v) => v.split(/[,;\s]+/).filter(Boolean).map((e) => e.toLowerCase()))
  .refine((list) => list.every((e) => z.email().safeParse(e).success), "אחת מכתובות המייל לא תקינה")
  .transform((list) => (list.length ? [...new Set(list)].join(", ") : null));

export const newStaffSchema = z
  .object({
    email: z.email("כתובת מייל לא תקינה").max(200).transform((v) => v.trim().toLowerCase()),
    full_name: staffName,
    team: teamRef,
    role: staffRole,
    password: z.string().min(10, "הסיסמה חייבת להכיל לפחות 10 תווים").max(72, "הסיסמה ארוכה מדי"),
    current: z.string().min(1, "נא להזין את הסיסמה שלך לאימות"),
  });

export const staffEditSchema = z.object({ full_name: staffName, team: teamRef });

export const staffRoleSchema = z.object({
  role: staffRole,
  current: z.string().min(1, "נא להזין את הסיסמה שלך לאימות"),
});

export const newTeamSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(TEAM_SLUG, "מזהה צוות: 2–20 אותיות באנגלית קטנות, ספרות או מקף, מתחיל באות"),
  name: z.string().trim().min(1, "נא להזין שם צוות").max(40, "שם ארוך מדי"),
  notify_email: notifyEmails,
});

export const teamEditSchema = newTeamSchema.omit({ slug: true });
