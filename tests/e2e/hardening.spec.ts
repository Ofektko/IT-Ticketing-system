import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { admin, login, PASSWORD, USERS } from "./helpers";

// Browser-side protections: security headers, CSP with a per-request nonce,
// a session cookie scripts can't read, the login brute-force guard, and upload checks.

test("pages send the security headers and a nonce-based CSP", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["permissions-policy"]).toContain("camera=()");
  expect(h["x-powered-by"]).toBeUndefined();

  const csp = h["content-security-policy"] ?? "";
  expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).not.toContain("unsafe-eval");

  // A new nonce every time, and the page's own scripts carry it.
  const nonce = csp.match(/'nonce-([^']+)'/)![1];
  expect((await request.get("/")).headers()["content-security-policy"]).not.toContain(nonce);
  expect(await res.text()).toContain(`nonce="${nonce}"`);
});

test("the page works under the CSP (no blocked scripts)", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
  });
  await page.goto("/");
  await page.getByLabel("שם מלא").fill("CSP check"); // hydrated, interactive
  await page.goto("/admin/login");
  await expect(page.getByRole("button", { name: "כניסה" })).toBeVisible();
  expect(violations).toEqual([]);
});

test("API routes send the static security headers too", async ({ request }) => {
  const h = (await request.get("/api/health")).headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
});

test("the login session cookie is hidden from page scripts", async ({ page, context }) => {
  await login(page, USERS.bolt);
  await expect(page).toHaveURL(/\/admin\/?$/);
  const auth = (await context.cookies()).filter((c) => c.name.startsWith("sb-"));
  expect(auth.length).toBeGreaterThan(0);
  for (const c of auth) expect(c.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("sb-");
});

test("too many failed logins from one IP pause the login form", async ({ browser }) => {
  const ip = `203.0.113.${Math.floor(Math.random() * 250) + 1}`; // TEST-NET, one per run
  const ipHash = createHash("sha256").update(`${process.env.IP_HASH_SALT ?? ""}:${ip}`).digest("hex");
  // Arrange the failures directly: real wrong-password attempts would also count against
  // Supabase's own sign-in limit and slow the rest of the suite.
  const db = admin();
  await db.from("login_failures").insert(Array.from({ length: 10 }, () => ({ ip_hash: ipHash })));

  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await context.newPage();
  await login(page, USERS.bolt, PASSWORD); // even the right password waits
  await expect(page.getByText("יותר מדי ניסיונות כניסה שגויים")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/login/);
  await context.close();
  await db.from("login_failures").delete().eq("ip_hash", ipHash);
});

test("a fake image (HTML renamed to .png) is refused", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("שם מלא").fill("Upload check");
  await page.getByLabel("טלפון ליצירת קשר").fill("050-1234567");
  await page.getByLabel("קומה").selectOption("1");
  await page.getByLabel("מספר חדר או אזור").fill("101");
  await page.locator("label", { has: page.getByRole("radio", { name: "מדפסת", exact: true }) }).click();
  await page.locator("#description").fill("בדיקת קובץ מזויף");
  await page.locator("#attachment").setInputFiles({
    name: "photo.png",
    mimeType: "image/png",
    buffer: Buffer.from("<html><script>alert(1)</script></html>"),
  });
  await page.getByRole("button", { name: "שליחת פנייה" }).click();
  await expect(page.getByText("הקובץ פגום או שאינו באמת תמונה / PDF")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});
