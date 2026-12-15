// Creates (or updates) a technician login.
// Usage: npm run add-tech -- <email> <password> "<full name>" <team> [admin|tech]
//   team = team slug, e.g. bolt | cliff
import { createClient } from "@supabase/supabase-js";

const [email, password, fullName, team, role = "tech"] = process.argv.slice(2);
if (!email || !password || !fullName || !team) {
  console.error('Usage: npm run add-tech -- <email> <password> "<full name>" <team> [admin|tech]');
  process.exit(1);
}
if (password.length < 10) {
  console.error("Password must be at least 10 characters.");
  process.exit(1);
}

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: teamRow } = await db.from("teams").select("slug").eq("slug", team).maybeSingle();
if (!teamRow) {
  const { data: all } = await db.from("teams").select("slug");
  console.error(`Unknown team "${team}". Available: ${all?.map((t) => t.slug).join(", ")}`);
  process.exit(1);
}

let userId;
const { data: created, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
if (error) {
  // Already exists → look it up and update the password.
  const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
  const existing = list?.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!existing) throw error;
  userId = existing.id;
  await db.auth.admin.updateUserById(userId, { password });
} else {
  userId = created.user.id;
}

const { error: upsertErr } = await db
  .from("technicians")
  .upsert({ id: userId, email: email.toLowerCase(), full_name: fullName, team, role, active: true });
if (upsertErr) throw upsertErr;

console.log(`✓ Technician ready: ${fullName} <${email}> – team ${team} (${role})`);
