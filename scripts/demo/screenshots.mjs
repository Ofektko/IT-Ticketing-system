// Regenerates the README screenshots (docs/screenshots/) from fictional demo data.
// The app is in Hebrew; the screenshots show it in English (see english.mjs). The app itself is not changed.
// LOCAL STACK ONLY: refuses any non-local database, and replaces every ticket in it.
//
//   npm run db:start && npm run env:local && npm run seed
//   npm run build && npm start            # in another terminal
//   npm run screenshots
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import { assertEnglish, toEnglish } from "./english.mjs";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const DB_URL = process.env.DEMO_DB_URL || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const BASE = process.env.DEMO_BASE_URL || "http://localhost:3000";
const PASSWORD = process.env.SEED_PASSWORD || "Local-test-pass-1";
const OUT = "docs/screenshots";

const isLocal = (u) => {
  try {
    return ["127.0.0.1", "localhost", "::1"].includes(new URL(u).hostname);
  } catch {
    return false;
  }
};
if (![SUPABASE_URL, DB_URL, BASE].every(isLocal)) {
  console.error("Refusing to run: Supabase, database and app URLs must all be local.");
  process.exit(1);
}

execFileSync("psql", ["-q", "-v", "ON_ERROR_STOP=1", DB_URL, "-f", "scripts/demo/demo-data.sql"], {
  stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, PGOPTIONS: "--client-min-messages=warning" },
});
const ticketId = (phone) =>
  execFileSync("psql", ["-Atc", `select id || '|' || tracking_token from tickets where requester_phone = '${phone}'`, DB_URL])
    .toString().trim().split("|");

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const viewport = { width: 1440, height: 900 };
const QUEUE = { width: 1700, height: 1000 }; // wide enough for every column of the queue
const ctxOpts = { viewport, deviceScaleFactor: 2, locale: "en-GB", timezoneId: "Asia/Jerusalem" };

async function shot(page, name, opts = {}) {
  await page.waitForLoadState("networkidle");
  await toEnglish(page);
  await page.screenshot({ path: `${OUT}/${name}.png`, ...opts });
  console.log(`✓ ${name}.png`);
}

async function session(email, { dark = false } = {}) {
  const ctx = await browser.newContext(ctxOpts);
  if (dark) await ctx.addInitScript(() => localStorage.setItem("theme", "dark"));
  const page = await ctx.newPage();
  if (email) {
    await page.goto(`${BASE}/admin/login`);
    await page.getByLabel("מייל").fill(email);
    await page.getByLabel("סיסמה").fill(PASSWORD);
    await page.getByRole("button", { name: "כניסה" }).click();
    await page.waitForURL(/\/admin\/?$/);
  }
  return { ctx, page };
}

const table = (page) => page.locator("tbody tr td").first().waitFor();

// Public request form (no login)
{
  const { ctx, page } = await session(null);
  await page.goto(BASE);
  await shot(page, "request-form", { fullPage: true });
  await ctx.close();
}
// Phone view of the form
{
  const ctx = await browser.newContext({ ...ctxOpts, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  await page.goto(BASE);
  await shot(page, "request-form-mobile");
  await ctx.close();
}
// Requester tracking page: a ticket in progress (updates from IT) and a resolved one (rating form)
{
  const ctx = await browser.newContext({ ...ctxOpts, viewport: { width: 760, height: 800 } });
  const page = await ctx.newPage();
  for (const [phone, name] of [["050-0000101", "tracking"], ["050-0000121", "tracking-rating"]]) {
    const [, token] = ticketId(phone);
    await page.goto(`${BASE}/t/${token}`);
    await shot(page, name, { fullPage: true });
  }
  await ctx.close();
}
// Live update: the tracking page changes by itself when IT replies (two frames, joined into a GIF below)
{
  const ctx = await browser.newContext({ ...ctxOpts, deviceScaleFactor: 1, viewport: { width: 760, height: 640 } });
  const page = await ctx.newPage();
  const [id, token] = ticketId("050-0000103");
  await page.goto(`${BASE}/t/${token}`);
  await page.waitForLoadState("networkidle");
  await toEnglish(page);
  await page.screenshot({ path: "/tmp/live-1.png" });
  const body = "A technician is on the way, arriving in about 10 minutes.";
  execFileSync("psql", ["-q", "-c", `insert into ticket_events (ticket_id, kind, body, is_public) values (${id}, 'reply', '${body}', true)`, DB_URL]);
  await page.getByText(body).waitFor({ timeout: 25_000 }); // appears without any reload or click
  await assertEnglish(page);
  await page.screenshot({ path: "/tmp/live-2.png" });
  await ctx.close();
  execFileSync("python3", ["scripts/demo/make-live-gif.py", "/tmp/live-1.png", "/tmp/live-2.png", `${OUT}/tracking-live.gif`]);
  console.log("✓ tracking-live.gif");
}
// Technician: own team's queue
{
  const { ctx, page } = await session("bolt@test.local");
  await table(page);
  await page.setViewportSize(QUEUE);
  await shot(page, "tech-queue");
  await page.setViewportSize(viewport);
  const [id] = ticketId("050-0000101");
  await page.goto(`${BASE}/admin/tickets/${id}`);
  await shot(page, "ticket", { fullPage: true, clip: { x: 0, y: 0, width: 1440, height: 1250 } });
  await ctx.close();
}
// Manager: all teams, analytics, staff, settings
{
  const { ctx, page } = await session("mgr@test.local");
  await table(page);
  await page.setViewportSize(QUEUE);
  await shot(page, "manager-queue");
  await page.setViewportSize(viewport);
  await page.goto(`${BASE}/admin/analytics`);
  await shot(page, "analytics", { fullPage: true, clip: { x: 0, y: 0, width: 1440, height: 1250 } });
  await page.goto(`${BASE}/admin/staff`);
  await shot(page, "staff", { fullPage: true, clip: { x: 0, y: 0, width: 1440, height: 1250 } });
  await page.goto(`${BASE}/admin/handlers`);
  await shot(page, "settings", { fullPage: true, clip: { x: 0, y: 0, width: 1440, height: 1150 } });
  await ctx.close();
}
// Dark theme
{
  const { ctx, page } = await session("cliff@test.local", { dark: true });
  await table(page);
  await page.setViewportSize(QUEUE);
  await shot(page, "dark-queue");
  await ctx.close();
}
await browser.close();
// The demo data replaces the seed handlers: restore them so the e2e tests keep working.
execFileSync("node", ["--env-file=.env.local", "scripts/seed-local.mjs"], { stdio: "ignore" });
