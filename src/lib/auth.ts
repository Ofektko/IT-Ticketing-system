import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export type Staff = {
  id: string;
  full_name: string;
  email: string;
  role: "manager" | "tech";
  /** null for managers without a team */
  team: string | null;
};

/**
 * Data Access Layer: returns the current technician or redirects to login.
 * Being logged in is not enough – the user must be an active row in `technicians`.
 */
export const requireStaff = cache(async (): Promise<Staff> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");

  const { data: staff } = await supabase
    .from("technicians")
    .select("id, full_name, email, role, team, active")
    .eq("id", user.id)
    .maybeSingle();

  if (!staff || !staff.active) redirect("/admin/login?error=not_staff");
  return { id: staff.id, full_name: staff.full_name, email: staff.email, role: staff.role, team: staff.team };
});
