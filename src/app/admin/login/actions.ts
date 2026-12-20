"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIpHash, loginBlocked, recordLoginFailure } from "@/lib/rate-limit";
import { LOGIN_LIMIT } from "@/lib/constants";
import { log } from "@/lib/log";

export async function signIn(
  _prev: { error?: string; email?: string },
  formData: FormData,
): Promise<{ error?: string; email?: string }> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "נא למלא מייל וסיסמה", email };

  // Brute-force guard. If the check itself fails, don't lock staff out of the system.
  const db = createAdminClient();
  const ip = await clientIpHash();
  const blocked = await loginBlocked(db, ip).catch((error) => {
    log.warn("login_limit.check_failed", { error });
    return false;
  });
  if (blocked) {
    log.warn("login_limit.blocked");
    return { error: `יותר מדי ניסיונות כניסה שגויים מהרשת שלכם. נסו שוב בעוד ${LOGIN_LIMIT.windowMinutes} דקות.`, email };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    await recordLoginFailure(db, ip).catch(() => {});
    log.info("login.failed");
    return { error: "פרטי התחברות שגויים", email };
  }

  redirect("/admin");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
