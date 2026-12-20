import { createClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";

/** Same default as scripts/seed-local.mjs. */
export const PASSWORD = process.env.SEED_PASSWORD || "Local-test-pass-1";
export const USERS = {
  manager: "mgr@test.local",
  shared: "shared@test.local",
  bolt: "bolt@test.local",
  cliff: "cliff@test.local",
} as const;
export const authFile = (role: keyof typeof USERS) => `tests/e2e/.auth/${role}.json`;

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Privileged client, for arranging test data and checking results (local stack only). */
export const admin = () => createClient(url(), process.env.SUPABASE_SECRET_KEY!, noSession);
/** What anyone on the internet has: the public key. */
export const anon = () => createClient(url(), process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, noSession);

export async function signedIn(email: string) {
  const c = anon();
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  return c;
}

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/admin/login");
  await page.getByLabel("מייל").fill(email);
  await page.getByLabel("סיסמה").fill(password);
  await page.getByRole("button", { name: "כניסה" }).click();
}

/** A unique, recognizable requester per test (parallel runs never collide). */
export const uniq = (prefix = "E2E") => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Inserts a ticket directly (skips the form) and returns its row. */
export async function createTicket(fields: Record<string, unknown> = {}) {
  const { data, error } = await admin()
    .from("tickets")
    .insert({
      requester_name: uniq(),
      requester_phone: "050-0000000",
      floor: "1",
      room: "101",
      category: "printer",
      description: "בדיקה אוטומטית",
      ...fields,
    })
    .select("id, tracking_token, team, requester_email")
    .single();
  if (error) throw error;
  return data;
}

const MAILPIT = process.env.MAILPIT_URL || "http://127.0.0.1:54324";

/** Waits for a message to `to` in the local Mailpit trap and returns its subjects. */
export async function mailSubjects(to: string, atLeast = 1): Promise<string[]> {
  let subjects: string[] = [];
  await expect
    .poll(
      async () => {
        const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
        const body = (await res.json()) as { messages?: { Subject: string }[] };
        subjects = (body.messages ?? []).map((m) => m.Subject);
        return subjects.length;
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThanOrEqual(atLeast);
  return subjects;
}
