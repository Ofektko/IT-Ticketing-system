import { expect, test } from "@playwright/test";
import { authFile, createTicket, signedIn, uniq, USERS } from "./helpers";

/** 30 calendar days back: past every SLA target. */
const MONTH_AGO = new Date(Date.now() - 30 * 86_400_000).toISOString();

test.describe("critical vs. regular tickets", () => {
  test.use({ storageState: authFile("bolt") });

  test("the queue colors critical red, critical past 4 SLA hours bright red, regular past target orange", async ({ page }) => {
    const name = uniq("CRIT");
    await createTicket({ requester_name: `${name} fresh`, urgency: "critical" });
    await createTicket({ requester_name: `${name} late`, urgency: "critical", created_at: MONTH_AGO });
    await createTicket({ requester_name: `${name} regular-late`, urgency: "normal", created_at: MONTH_AGO });
    await createTicket({ requester_name: `${name} calm`, urgency: "normal" });

    await page.goto(`/admin?team=all&q=${encodeURIComponent(name)}`);
    const row = (suffix: string) => page.locator("tbody tr").filter({ hasText: `${name} ${suffix}` });
    await expect(row("fresh")).toHaveAttribute("data-tone", "critical");
    await expect(row("late")).toHaveAttribute("data-tone", "critical-breached");
    await expect(row("late")).toHaveClass(/bg-red-600/);
    await expect(row("regular-late")).toHaveAttribute("data-tone", "breached");
    await expect(row("calm")).not.toHaveAttribute("data-tone");

    // critical past its target comes first, then other critical, then regular past target
    const tones = await page.locator("tbody tr").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-tone") ?? ""));
    const rank = (t: string) => ["critical-breached", "critical", "breached", ""].indexOf(t);
    expect(tones.map(rank)).toEqual([...tones.map(rank)].sort((x, y) => x - y));
  });

  test("dashboard counts split critical and regular and keep the total", async ({ page }) => {
    const c = await signedIn(USERS.bolt);
    const { data: s, error } = await c.rpc("ticket_stats", { p_team: null });
    expect(error).toBeNull();
    const stats = s as Record<string, number>;
    for (const k of ["open", "critical_open", "new_critical", "overdue_critical", "today_critical", "resolved_critical"]) {
      expect(typeof stats[k]).toBe("number");
    }

    // Other tests add tickets in parallel, so check the page against itself: work-stopping count <= total.
    await page.goto("/admin?team=all");
    const openTile = page.locator("a", { hasText: "פניות פתוחות" }).first();
    const total = Number(await openTile.locator("p").nth(1).textContent());
    const split = (await openTile.locator("[data-split]").textContent()) ?? "";
    const m = split.match(/^(\d+) משביתות$/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeLessThanOrEqual(total);
    expect(split).not.toContain("לא משביתות");
    // technicians: the SLA-breach tile is labelled "urgent handling required"
    await page.getByRole("link", { name: /נדרש טיפול בדחיפות/ }).click();
    await expect(page.getByRole("heading", { name: /נדרש טיפול בדחיפות – פניות פתוחות/ })).toBeVisible();
    // the urgent tile is the first (rightmost) tile for technicians; no separate "regular open" tile
    await expect(page.locator("section a").first()).toContainText("נדרש טיפול בדחיפות");
    await expect(page.getByRole("link", { name: /רגילות פתוחות/ })).toHaveCount(0);
    await page.goto("/admin?team=all&flag=regular");
    await expect(page.getByRole("heading", { name: /פניות רגילות – פניות פתוחות/ })).toBeVisible();
    await expect(page.locator("tbody tr[data-tone^='critical']")).toHaveCount(0);
  });
});

test.describe("analytics split", () => {
  test.use({ storageState: authFile("manager") });

  test("opened / resolved tiles show the critical share; technicians get nothing", async ({ page }) => {
    await createTicket({ urgency: "critical" });
    const mgr = await signedIn(USERS.manager);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
    const { data } = await mgr.rpc("analytics_critical", { p_from: today, p_to: today, p_team: null });
    expect((data as { opened: number }).opened).toBeGreaterThan(0);

    const tech = await signedIn(USERS.bolt);
    const { data: none } = await tech.rpc("analytics_critical", { p_from: today, p_to: today, p_team: null });
    expect(none).toBeNull();

    // manager dashboard: average downtime of critical tickets instead of the SLA-breach tile
    await page.goto("/admin?team=all");
    await expect(page.getByText("זמן טיפול ממוצע · משביתות")).toBeVisible();
    await expect(page.getByText("חריגות SLA", { exact: true })).toHaveCount(0);

    await page.goto("/admin/analytics");
    await expect(page.locator("a", { hasText: "פניות שנפתחו" }).first()).toContainText(/\d+ משביתות/);
  });
});
