// Creates (or updates) a staff login.
// Usage: npm run add-tech -- <email> <password> "<full name>" <team|-> [tech|manager]
//   team    = team slug (bolt | cliff), or "-" for no team (sees all teams; e.g. a shared login)
//   manager = can see requester ratings/feedback and the analytics dashboard
import { createClient } from "@supabase/supabase-js";
import { upsertStaff } from "./lib/staff.mjs";

const [email, password, fullName, teamArg, role = "tech"] = process.argv.slice(2);
const USAGE = 'Usage: npm run add-tech -- <email> <password> "<full name>" <team|-> [tech|manager]';
if (!email || !password || !fullName || !teamArg || !["tech", "manager"].includes(role)) {
  console.error(USAGE);
  process.exit(1);
}
const team = teamArg === "-" ? null : teamArg;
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

await upsertStaff(db, { email, password, fullName, team, role });

console.log(`✓ Staff ready: ${fullName} <${email}> – team ${team ?? "(none)"} (${role})`);
