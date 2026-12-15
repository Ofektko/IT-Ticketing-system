import { z } from "zod";
import { CATEGORY_KEYS, STATUS_KEYS, URGENCY_KEYS } from "./constants";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `עד ${max} תווים`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const ticketSchema = z.object({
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
    .max(30)
    .refine((v) => v === "" || /^[0-9+\-\s()]{3,30}$/.test(v), "מספר טלפון לא תקין")
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  department: optionalText(100),
  location: optionalText(100),
  category: z.enum(CATEGORY_KEYS, { error: "נא לבחור קטגוריה" }),
  urgency: z.enum(URGENCY_KEYS, { error: "נא לבחור דחיפות" }),
  subject: z.string().trim().min(3, "נא לכתוב נושא קצר").max(150),
  description: z.string().trim().min(5, "נא לתאר את התקלה").max(5000),
});

export type TicketInput = z.infer<typeof ticketSchema>;

export const ticketUpdateSchema = z.object({
  status: z.enum(STATUS_KEYS),
  urgency: z.enum(URGENCY_KEYS),
  assigned_to: z
    .string()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.uuid().nullable()),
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
