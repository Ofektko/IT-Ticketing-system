"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { handlerNameSchema } from "@/lib/validation";

const back = (err?: string) => redirect(`/admin/handlers${err ? `?error=${encodeURIComponent(err)}` : ""}`);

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
