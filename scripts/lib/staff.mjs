// Shared by add-technician.mjs and seed-local.mjs: create (or update) one staff login.

/**
 * @param {import("@supabase/supabase-js").SupabaseClient} db  privileged (secret-key) client
 * @param {{ email: string, password: string, fullName: string, team: string | null, role: "tech" | "manager" }} s
 * @returns {Promise<string>} the auth user id
 */
export async function upsertStaff(db, { email, password, fullName, team, role }) {
  let userId;
  const { data: created, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) {
    // Already exists → look it up and update the password.
    const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
    const existing = list?.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (!existing) throw error;
    userId = existing.id;
    const { error: pwErr } = await db.auth.admin.updateUserById(userId, { password });
    if (pwErr) throw pwErr;
  } else {
    userId = created.user.id;
  }

  const { error: upsertErr } = await db
    .from("technicians")
    .upsert({ id: userId, email: email.toLowerCase(), full_name: fullName, team, role, active: true });
  if (upsertErr) throw upsertErr;
  return userId;
}
