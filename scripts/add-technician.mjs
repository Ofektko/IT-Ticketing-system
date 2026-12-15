// Creates (or updates) a staff login.
// Usage: npm run add-tech -- <email> <password> "<full name>" <team|-> [tech|manager]
//   team    = team slug (bolt | cliff), or "-" for a manager without a team
//   manager = can see requester ratings/feedback and the analytics dashboard
import { createClient } from "@supabase/supabase-js";

const [email, password, fullName, teamArg, role = "tech"] = process.argv.slice(2);
const USAGE = 'Usage: npm run add-tech -- <email> <password> "<full name>" <team|-> [tech|manager]';
if (!email || !password || !fullName || !teamArg || !["tech", "manager"].includes(role)) {
  console.error(USAGE);
  process.exit(1);
}
const team = teamArg === "-" ? null : teamArg;
if (!team && role !== "manager") {
  console.error("A technician must belong to a team.");
  process.exit(1);
}
if (password.length < 10) {
  console.error("Password must be at least 10 characters.");
  process.exit(1);
}

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: teamRow } = team
  ? await db.from("teams").select("slug").eq("slug", team).maybeSingle()
  : { data: { slug: null } };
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

console.log(`✓ Staff ready: ${fullName} <${email}> – team ${team ?? "(none)"} (${role})`);
