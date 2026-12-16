"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { handlerNameSchema, moveApproverSchema, teamContactSchema } from "@/lib/validation";

const back = (err?: string, ok?: string) =>
  redirect(`/admin/handlers${err ? `?error=${encodeURIComponent(err)}` : ok ? `?ok=${encodeURIComponent(ok)}` : ""}`);

async function requireManager() {
  const staff = await requireStaff();
  if (staff.role !== "manager") redirect("/admin");
}

export async function addHandler(formData: FormData) {
  await requireManager();
  const parsed = handlerNameSchema.safeParse({ full_name: formData.get("full_name") });
  if (!parsed.success) return back(parsed.error.issues[0].message);

  const supabase = await createClient();
  const { error } = await supabase.from("handlers").insert(parsed.data);
  if (error) return back(error.code === "23505" ? "השם כבר קיים ברשימה" : "השמירה נכשלה");
  revalidatePath("/admin", "layout");
  back();
}

/** Deactivate instead of delete, so closed tickets keep their handler for statistics. */
export async function setHandlerActive(id: number, active: boolean) {
  await requireManager();
  const supabase = await createClient();
  const { error } = await supabase.from("handlers").update({ active }).eq("id", id);
  if (error) return back("השמירה נכשלה");
  revalidatePath("/admin", "layout");
  back();
}

/** Contact details shown to requesters on the tracking page. */
export async function updateTeamContact(slug: string, formData: FormData) {
  await requireManager();
  const parsed = teamContactSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return back(parsed.error.issues[0].message);

  const supabase = await createClient();
  const { error } = await supabase.from("teams").update(parsed.data).eq("slug", slug);
  if (error) return back("השמירה נכשלה");
  back(undefined, "פרטי הקשר נשמרו");
}

export async function renameHandler(id: number, formData: FormData) {
  await requireManager();
  const parsed = handlerNameSchema.safeParse({ full_name: formData.get("full_name") });
  if (!parsed.success) return back(parsed.error.issues[0].message);

  const supabase = await createClient();
  const { error } = await supabase.from("handlers").update(parsed.data).eq("id", id);
  if (error) return back(error.code === "23505" ? "השם כבר קיים ברשימה" : "השמירה נכשלה");
  revalidatePath("/admin", "layout");
  back(undefined, "השם עודכן");
}

/** Permanent removal. Tickets that referenced the name stay, without a handler. */
export async function deleteHandler(id: number) {
  await requireManager();
  const supabase = await createClient();
  const { error } = await supabase.from("handlers").delete().eq("id", id);
  if (error) return back("המחיקה נכשלה");
  revalidatePath("/admin", "layout");
  back(undefined, "השם הוסר מהרשימה");
}

/** Who pre-approves workstation moves – shown to requesters in the request form. */
export async function updateMoveApprover(formData: FormData) {
  await requireManager();
  const parsed = moveApproverSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return back(parsed.error.issues[0].message);

  const supabase = await createClient();
  const rows = Object.entries(parsed.data).map(([key, value]) => ({ key, value, updated_at: new Date().toISOString() }));
  const { error } = await supabase.from("org_settings").upsert(rows);
  if (error) return back("השמירה נכשלה");
  revalidatePath("/", "layout");
  back(undefined, "פרטי הגורם המאשר נשמרו");
}
