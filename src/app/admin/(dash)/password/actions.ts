"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { passwordSchema } from "@/lib/validation";

const back = (q: string) => redirect(`/admin/password?${q}`);

/** Any signed-in user changes their own password (the current one is re-checked first). */
export async function changePassword(formData: FormData) {
  const staff = await requireStaff();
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
