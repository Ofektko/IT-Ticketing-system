import { expect, test } from "@playwright/test";
import { admin, anon, authFile, createTicket, signedIn, uniq, USERS } from "./helpers";

// Each test uses its own urgency, so the Settings test (low) never races the others.
/** 30 calendar days back = ~20 working days: past every SLA target. */
const MONTH_AGO = new Date(Date.now() - 30 * 86_400_000).toISOString();

async function slaOf(id: number) {
  const c = await signedIn(USERS.manager);
  const { data, error } = await c.from("tickets").select("overdue, sla_age, sla_target").eq("id", id).single();
  if (error) throw error;
  return data as { overdue: boolean; sla_age: number; sla_target: number };
}

test.describe("SLA targets by urgency", () => {
  test.use({ storageState: authFile("manager") });

  test("the target follows urgency: critical 4 working hours, the rest 16", async () => {
    const fresh = await createTicket({ urgency: "critical" });
    expect(await slaOf(fresh.id)).toMatchObject({ overdue: false, sla_target: 4 });

    const oldCritical = await createTicket({ urgency: "critical", created_at: MONTH_AGO });
    expect(await slaOf(oldCritical.id)).toMatchObject({ overdue: true, sla_target: 4 });

    const oldHigh = await createTicket({ urgency: "high", created_at: MONTH_AGO });
    expect(await slaOf(oldHigh.id)).toMatchObject({ overdue: true, sla_target: 16 });

    // Waiting for the customer stops the clock: never "overdue".
    const waiting = await createTicket({ urgency: "critical", created_at: MONTH_AGO });
    await admin().from("tickets").update({ status: "waiting" }).eq("id", waiting.id);
    expect((await slaOf(waiting.id)).overdue).toBe(false);
  });

  test("the queue marks a breached ticket", async ({ browser }) => {
    // the SLA-breach tile is on the technicians' dashboard (managers see critical downtime there instead)
    const page = await (await browser.newContext({ storageState: authFile("bolt") })).newPage();
    const name = uniq("SLA");
    await createTicket({ requester_name: name, urgency: "normal", created_at: MONTH_AGO });
    await page.goto(`/admin?team=all&q=${encodeURIComponent(name)}`);
    const row = page.locator("tbody tr").filter({ hasText: name });
    await expect(row.getByText("⏰ חריגת SLA")).toBeVisible();
    await expect(page.getByText("קריטית 4 ש' · שאר 16 ש'")).toBeVisible();
  });

  test("a manager edits the targets in Settings; technicians can't", async ({ page }) => {
    await page.goto("/admin/handlers");
    await page.getByLabel("נמוכה", { exact: true }).fill("20");
    await page.getByLabel("נמוכה", { exact: true }).locator("xpath=ancestor::form").getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByText("יעדי ה-SLA נשמרו")).toBeVisible();
    const { data } = await admin().from("sla_targets").select("hours").eq("urgency", "low").single();
    expect(Number(data?.hours)).toBe(20);
    await admin().from("sla_targets").update({ hours: 16 }).eq("urgency", "low"); // restore the default

    const tech = await signedIn(USERS.bolt);
    const { data: changed } = await tech.from("sla_targets").update({ hours: 1 }).eq("urgency", "normal").select();
    expect(changed ?? []).toHaveLength(0); // RLS: no row is visible for update
    const { data: anonRows } = await anon().from("sla_targets").select();
    expect(anonRows ?? []).toHaveLength(0);
  });

  test("analytics shows SLA compliance and lists the breaches", async ({ page }) => {
    const { data: handler } = await admin().from("handlers").select("id").eq("active", true).limit(1).single();
    const t = await createTicket({ urgency: "critical", created_at: MONTH_AGO });
    const { error } = await admin().from("tickets").update({ status: "resolved", handler_id: handler!.id }).eq("id", t.id);
    expect(error).toBeNull();

    await page.goto("/admin/analytics");
    await page.getByRole("link", { name: /עמידה ביעד SLA/ }).click();
    await expect(page.getByRole("heading", { name: /חריגות SLA – פניות שטופלו אחרי היעד/ })).toBeVisible();
    await expect(page.locator("#drill").getByRole("link", { name: `#${t.id}` })).toBeVisible();
  });
});
