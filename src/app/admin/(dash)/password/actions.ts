"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailChangeSchema, passwordSchema, techPasswordSchema } from "@/lib/validation";
import { sendMail } from "@/lib/mail";

const back = (q: string) => redirect(`/admin/password?${q}`);

/** Managers change their own password (the current one is re-checked first). Technicians can't: a manager resets it. */
export async function changePassword(formData: FormData) {
  const staff = await requireStaff();
  if (staff.role !== "manager") redirect("/admin");
  const parsed = passwordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return back(`error=${encodeURIComponent(parsed.error.issues[0].message)}`);

  const supabase = await createClient();
  const { error: authError } = await supabase.auth.signInWithPassword({
    email: staff.email,
    password: parsed.data.current,
  });
  if (authError) return back(`error=${encodeURIComponent("הסיסמה הנוכחית שגויה")}`);

  const { error } = await supabase.auth.updateUser({ password: parsed.data.next });
  if (error) return back(`error=${encodeURIComponent("שינוי הסיסמה נכשל – נסו סיסמה אחרת")}`);
  back("ok=1");
}

/**
 * Managers only: change the login e-mail. The current password is re-checked, the new
 * address is set directly (no confirmation link – Supabase's built-in mailer is not used),
 * and both the old and the new address get a notice, so a hijacked session can't do it silently.
 */
export async function changeEmail(formData: FormData) {
  const staff = await requireStaff();
  if (staff.role !== "manager") redirect("/admin");
  const parsed = emailChangeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return back(`email_error=${encodeURIComponent(parsed.error.issues[0].message)}#email`);
  const next = parsed.data.email;
  if (next === staff.email.toLowerCase()) return back(`email_error=${encodeURIComponent("זו כבר כתובת הכניסה הנוכחית")}#email`);

  const supabase = await createClient();
  const { error: authError } = await supabase.auth.signInWithPassword({ email: staff.email, password: parsed.data.current });
  if (authError) return back(`email_error=${encodeURIComponent("הסיסמה הנוכחית שגויה")}#email`);

  const admin = createAdminClient();
  const { data: taken } = await admin.from("technicians").select("id").ilike("email", next).maybeSingle();
  if (taken) return back(`email_error=${encodeURIComponent("הכתובת כבר משויכת למשתמש אחר")}#email`);
  const { error } = await admin.auth.admin.updateUserById(staff.id, { email: next, email_confirm: true });
  if (error) {
    const taken = /already|exists|registered/i.test(error.message);
    return back(`email_error=${encodeURIComponent(taken ? "הכתובת כבר משויכת למשתמש אחר" : "עדכון המייל נכשל")}#email`);
  }
  const { error: dbError } = await admin.from("technicians").update({ email: next }).eq("id", staff.id);
  if (dbError) {
    // keep the two in step: roll the login back if the staff record could not be updated
    await admin.auth.admin.updateUserById(staff.id, { email: staff.email, email_confirm: true });
    return back(`email_error=${encodeURIComponent("עדכון המייל נכשל")}#email`);
  }

  const text = `מייל הכניסה של ${staff.full_name} למערכת הפניות שונה מ-${staff.email} ל-${next}.\nאם לא אתם ביצעתם את השינוי – פנו מיד למנהל המערכת.`;
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.6">${text.replace(/[<>&]/g, "").replace(/\n/g, "<br>")}</div>`;
  await Promise.all([
    sendMail(staff.email, "מייל הכניסה שלך למערכת הפניות שונה", html, text),
    sendMail(next, "מייל הכניסה שלך למערכת הפניות שונה", html, text),
  ]);
  back("email_ok=1#email");
}

/** Managers only: set a new password for a technicians' login. Nobody else can change it. */
export async function resetTechPassword(formData: FormData) {
  const staff = await requireStaff();
  if (staff.role !== "manager") redirect("/admin");
  const parsed = techPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return back(`tech_error=${encodeURIComponent(parsed.error.issues[0].message)}#tech`);

  const supabase = await createClient();
  const { error: authError } = await supabase.auth.signInWithPassword({ email: staff.email, password: parsed.data.current });
  if (authError) return back(`tech_error=${encodeURIComponent("הסיסמה שלך שגויה")}#tech`);

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("technicians").select("id, email, full_name, role").eq("id", parsed.data.user_id).maybeSingle();
  if (!target || target.role !== "tech") return back(`tech_error=${encodeURIComponent("משתמש לא נמצא")}#tech`);

  const { error } = await admin.auth.admin.updateUserById(target.id, { password: parsed.data.next });
  if (error) return back(`tech_error=${encodeURIComponent("איפוס הסיסמה נכשל – נסו סיסמה אחרת")}#tech`);

  // A notice (never the password itself), so an unexpected reset doesn't go unnoticed.
  const text = `הסיסמה של משתמש ${target.full_name} (${target.email}) במערכת הפניות אופסה על ידי ${staff.full_name}.\nאת הסיסמה החדשה יש לקבל מהמנהל.`;
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.6">${text.replace(/[<>&]/g, "").replace(/\n/g, "<br>")}</div>`;
  await sendMail(target.email, "הסיסמה למערכת הפניות אופסה", html, text);
  back(`tech_ok=${encodeURIComponent(target.full_name)}#tech`);
}
