// Reproducible test data for the LOCAL stack: staff logins, handlers and a few sample tickets.
// Usage: npm run seed   (safe to run again; refuses anything but a local Supabase URL)
//
// Logins (password: SEED_PASSWORD, default below – local only):
//   mgr@test.local     manager, no team (sees ratings + analytics)
//   shared@test.local  technician, no team (the shared technicians login)
//   bolt@test.local    technician, team bolt
//   cliff@test.local   technician, team cliff
import { createClient } from "@supabase/supabase-js";
import { upsertStaff } from "./lib/staff.mjs";

const SEED_PASSWORD = process.env.SEED_PASSWORD || "Local-test-pass-1";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const host = (() => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
})();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
  console.error(`Refusing to seed: NEXT_PUBLIC_SUPABASE_URL is not local (${host || "missing"}).`);
  process.exit(1);
}

const db = createClient(url, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const STAFF = [
  { email: "mgr@test.local", fullName: "Test manager", team: null, role: "manager" },
  { email: "shared@test.local", fullName: "Shared login", team: null, role: "tech" },
  { email: "bolt@test.local", fullName: "Bolt tech", team: "bolt", role: "tech" },
  { email: "cliff@test.local", fullName: "Cliff tech", team: "cliff", role: "tech" },
];
for (const s of STAFF) await upsertStaff(db, { ...s, password: SEED_PASSWORD });

const HANDLERS = ["Handler Alpha", "Handler Beta", "Handler Gamma"];
{
  const { error } = await db
    .from("handlers")
    .upsert(HANDLERS.map((full_name) => ({ full_name, active: true })), { onConflict: "full_name" });
  if (error) throw error;
}

// Sample tickets only once (marked by the requester name prefix).
const { count } = await db.from("tickets").select("id", { count: "exact", head: true }).like("requester_name", "Seed %");
if (!count) {
  // Every row lists every column: a bulk insert fills missing keys with NULL, not the default.
  const base = {
    requester_phone: "050-0000000", floor: "1", room: "101", requester_email: null,
    urgency: "normal", work_stopped: false, details: null,
  };
  const { error } = await db.from("tickets").insert([
    { ...base, requester_name: "Seed Requester A", category: "printer", description: "The printer in the room does not print" },
    { ...base, requester_name: "Seed Requester B", category: "no_network", description: "No network at the workstation", urgency: "critical", work_stopped: true },
    { ...base, requester_name: "Seed Requester C", category: "software_install", description: "Install software on a new workstation", details: { network: "Test net", software: "Test app" } },
    { ...base, requester_name: "Seed Requester D", requester_email: "requester-d@test.local", category: "screen", description: "The monitor flickers on and off" },
  ]);
  if (error) throw error;
}

console.log(`✓ Seeded ${STAFF.length} logins (password: ${SEED_PASSWORD}), ${HANDLERS.length} handlers${count ? "" : ", 4 sample tickets"}.`);
