"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireStaff, type Staff } from "@/lib/auth";
import { CATEGORY_KEYS } from "@/lib/constants";
import { newStaffSchema, newTeamSchema, staffEditSchema, staffRoleSchema, teamEditSchema } from "@/lib/validation";

type Section = "users" | "teams" | "routing";

const back = (section: Section, err?: string, ok?: string): never =>
  redirect(
    `/admin/staff?${err ? `error=${encodeURIComponent(err)}` : ok ? `ok=${encodeURIComponent(ok)}` : ""}#${section}`,
  );

async function requireManager(): Promise<Staff> {
  const staff = await requireStaff();
  if (staff.role !== "manager") redirect("/admin");
  return staff;
}

/** Sensitive steps (new login, role change) re-check the manager's own password, like a password reset. */
async function passwordOk(staff: Staff, password: string) {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: staff.email, password });
  return !error;
}

/** Postgres / PostgREST errors → a sentence the manager can act on. */
function dbMessage(error: { code?: string; message?: string; hint?: string }, fallback = "השמירה נכשלה") {
  if (error.hint === "last_manager" || error.message?.includes("active manager"))
    return "חייב להישאר לפחות מנהל פעיל אחד";
  if (error.code === "23505") return "הערך כבר קיים";
  if (error.code === "23503") return "הפריט בשימוש (פניות, ניתוב או משתמשים) ולכן אי אפשר למחוק אותו";
  if (error.code === "42501") return "אין הרשאה";
  return fallback;
}

// ---------- Logins ----------

export async function createStaff(formData: FormData) {
  const staff = await requireManager();
  const parsed = newStaffSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return back("users", parsed.error.issues[0].message);
  const { email, full_name, team, role, password, current } = parsed.data;
  if (!(await passwordOk(staff, current))) return back("users", "הסיסמה שלך שגויה");

  const admin = createAdminClient();
  const { data: taken } = await admin.from("technicians").select("id").ilike("email", email).maybeSingle();
  if (taken) return back("users", "כבר קיים משתמש עם המייל הזה");

  // Auth user first (needs the secret key), then the staff row under the manager's own session (RLS).
  let userId: string;
  let createdNow = false;
  const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created?.user) {
    userId = created.user.id;
    createdNow = true;
  } else {
    // An auth user without a staff row (e.g. created by hand earlier): adopt it with the new password.
    if (!/already|exists|registered/i.test(error?.message ?? "")) return back("users", "יצירת המשתמש נכשלה");
    const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
    const existing = list?.users.find((u) => u.email?.toLowerCase() === email);
    if (!existing) return back("users", "יצירת המשתמש נכשלה");
    userId = existing.id;
    const { error: pwError } = await admin.auth.admin.updateUserById(userId, { password, ban_duration: "none" });
    if (pwError) return back("users", "יצירת המשתמש נכשלה");
  }

  const supabase = await createClient();
  const { error: rowError } = await supabase
    .from("technicians")
    .insert({ id: userId, email, full_name, team, role, active: true });
  if (rowError) {
    if (createdNow) await admin.auth.admin.deleteUser(userId); // no orphan logins
    return back("users", dbMessage(rowError, "יצירת המשתמש נכשלה"));
  }
  revalidatePath("/admin", "layout");
  back("users", undefined, `המשתמש ${full_name} נוצר. את הסיסמה מוסרים בעל פה או בהודעה נפרדת – היא לא נשלחת במייל.`);
}

export async function updateStaff(id: string, formData: FormData) {
  await requireManager();
  const parsed = staffEditSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return back("users", parsed.error.issues[0].message);

  const supabase = await createClient();
  const { data, error } = await supabase.from("technicians").update(parsed.data).eq("id", id).select("id");
  if (error || !data?.length) return back("users", error ? dbMessage(error) : "משתמש לא נמצא");
  revalidatePath("/admin", "layout");
  back("users", undefined, `הפרטים של ${parsed.data.full_name} נשמרו`);
}

/**
 * Deactivate = no access from the next click (requireStaff + RLS check `active`).
 * The auth user is also banned, so it can't even get a session; re-activating lifts the ban.
 */
export async function setStaffActive(id: string, active: boolean) {
  const staff = await requireManager();
  if (id === staff.id && !active) return back("users", "אי אפשר להשבית את המשתמש שלך");

  const supabase = await createClient();
  const { data, error } = await supabase.from("technicians").update({ active }).eq("id", id).select("full_name");
  if (error || !data?.length) return back("users", error ? dbMessage(error) : "משתמש לא נמצא");
  await createAdminClient().auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
  revalidatePath("/admin", "layout");
  back("users", undefined, `${data[0].full_name} ${active ? "הופעל מחדש" : "הושבת – הגישה נחסמה"}`);
}

export async function changeStaffRole(id: string, formData: FormData) {
  const staff = await requireManager();
  const parsed = staffRoleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return back("users", parsed.error.issues[0].message);
  if (id === staff.id && parsed.data.role !== "manager") return back("users", "אי אפשר להוריד את ההרשאה של עצמך");
  if (!(await passwordOk(staff, parsed.data.current))) return back("users", "הסיסמה שלך שגויה");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("technicians").update({ role: parsed.data.role }).eq("id", id).select("full_name");
  if (error || !data?.length) return back("users", error ? dbMessage(error) : "משתמש לא נמצא");
  revalidatePath("/admin", "layout");
  back("users", undefined, `ההרשאה של ${data[0].full_name} עודכנה ל${parsed.data.role === "manager" ? "מנהל" : "טכנאי"}`);
}

// ---------- Teams ----------

export async function createTeam(formData: FormData) {
  await requireManager();
  const parsed = newTeamSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return back("teams", parsed.error.issues[0].message);

  const supabase = await createClient();
  const { error } = await supabase.from("teams").insert(parsed.data);
  if (error) return back("teams", error.code === "23505" ? "כבר קיים צוות עם המזהה הזה" : dbMessage(error));
  revalidatePath("/admin", "layout");
  back("teams", undefined, `הצוות ${parsed.data.name} נוסף. אפשר לנתב אליו סוגי פניות למטה.`);
}

export async function updateTeam(slug: string, formData: FormData) {
  await requireManager();
  const parsed = teamEditSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return back("teams", parsed.error.issues[0].message);

  const supabase = await createClient();
  const { data, error } = await supabase.from("teams").update(parsed.data).eq("slug", slug).select("slug");
  if (error || !data?.length) return back("teams", error ? dbMessage(error) : "צוות לא נמצא");
  revalidatePath("/admin", "layout");
  back("teams", undefined, `צוות ${parsed.data.name} נשמר`);
}

/** Only an unused team can be removed; the database refuses otherwise (tickets keep their team forever). */
export async function deleteTeam(slug: string) {
  await requireManager();
  const supabase = await createClient();
  const { data, error } = await supabase.from("teams").delete().eq("slug", slug).select("name");
  if (error || !data?.length) return back("teams", error ? dbMessage(error, "המחיקה נכשלה") : "צוות לא נמצא");
  revalidatePath("/admin", "layout");
  back("teams", undefined, `הצוות ${data[0].name} נמחק`);
}

// ---------- Routing ----------

/** Which team receives each request type. Applies to new tickets only; open tickets stay where they are. */
export async function updateRouting(formData: FormData) {
  await requireManager();
  const supabase = await createClient();
  const [{ data: teams }, { data: current }] = await Promise.all([
    supabase.from("teams").select("slug"),
    supabase.from("category_routing").select("category, team"),
  ]);
  const valid = new Set((teams ?? []).map((t) => t.slug));

  const changed: { category: string; team: string }[] = [];
  for (const category of CATEGORY_KEYS) {
    const team = String(formData.get(`cat_${category}`) ?? "");
    if (!valid.has(team)) return back("routing", "נא לבחור צוות לכל סוג פנייה");
    if (current?.find((r) => r.category === category)?.team !== team) changed.push({ category, team });
  }
  if (!changed.length) return back("routing", undefined, "לא היו שינויים");

  const { error } = await supabase.from("category_routing").upsert(changed);
  if (error) return back("routing", dbMessage(error));
  back("routing", undefined, `הניתוב עודכן (${changed.length} סוגי פניות). חל על פניות חדשות בלבד.`);
}
