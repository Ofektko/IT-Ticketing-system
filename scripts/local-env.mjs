// Writes .env.local for the LOCAL Supabase stack (keys from `supabase status`).
// Usage: npm run env:local            (keeps an existing .env.local)
//        npm run env:local -- --force (overwrites it)
// Mail goes to the local Mailpit trap (http://127.0.0.1:54324), never to real inboxes.
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const target = ".env.local";
if (existsSync(target) && !process.argv.includes("--force")) {
  console.log(`${target} already exists – kept (use --force to overwrite).`);
  process.exit(0);
}

let status;
try {
  const out = execFileSync("npx", ["supabase", "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    shell: process.platform === "win32",
  });
  status = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
} catch {
  console.error("Local Supabase is not running. Start it first: npm run db:start");
  process.exit(1);
}

const env = {
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
  IP_HASH_SALT: randomBytes(16).toString("hex"),
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "54325",
  SMTP_SECURE: "false",
  MAIL_FROM: "IT Helpdesk <helpdesk@test.local>",
  MAIL_ON_CREATE: "true",
  // Tests submit many tickets from one IP.
  RATE_LIMIT_MAX: "1000",
  CRON_SECRET: "local-cron-secret",
  ORG_FLOORS: "1,2,3",
};

writeFileSync(target, Object.entries(env).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
console.log(`✓ Wrote ${target} for the local stack (${status.API_URL}).`);
