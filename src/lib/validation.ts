import { z } from "zod";
import { CATEGORY_KEYS, STATUS_KEYS, URGENCY_KEYS } from "./constants";

// A serial number: a token of 5+ letters/digits that contains at least one digit.
const SERIAL_RE = /(?=[A-Za-z0-9-]*\d)[A-Za-z0-9-]{5,}/;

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
      description: z.string().trim().min(5, "נא לפרט את הפנייה").max(5000),
    })
    .superRefine((d, ctx) => {
      if (d.category === "other" && !d.category_other) {
        ctx.addIssue({ code: "custom", path: ["category_other"], message: "נא לפרט את סוג הפנייה" });
      }
      if (d.category === "pc_install" && !SERIAL_RE.test(d.description)) {
        ctx.addIssue({
          code: "custom",
          path: ["description"],
          message: "בבקשה להתקנת מחשב (הפצה) חובה לרשום מספר סיריאלי",
        });
      }
    })
    .transform((d) => ({
      ...d,
      category_other: d.category === "other" ? d.category_other! : null,
    }));
}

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
