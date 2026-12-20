import { expect, test } from "@playwright/test";
import { admin, createTicket, mailSubjects, uniq } from "./helpers";

async function fillForm(page: import("@playwright/test").Page, v: { name: string; email?: string; phone?: string; category: string; description: string }) {
  await page.goto("/");
  await page.getByLabel("שם מלא").fill(v.name);
  if (v.email) await page.getByLabel("דואר אלקטרוני למען מעקב אחר סטטוס התקלה").fill(v.email);
  await page.getByLabel("טלפון ליצירת קשר").fill(v.phone ?? "050-1234567");
  await page.getByLabel("קומה").selectOption("1");
  await page.getByLabel("מספר חדר או אזור").fill("101");
  // The radio itself is visually hidden; the user clicks its card (label).
  await page.locator("label", { has: page.getByRole("radio", { name: v.category, exact: true }) }).click();
  await page.locator("#description").fill(v.description);
}

test("an employee submits a request, gets a tracking page and a confirmation e-mail", async ({ page }) => {
  const name = uniq("Requester");
  const email = `${name.split(" ")[1]}@test.local`;
  await fillForm(page, { name, email, category: "מדפסת", description: "המדפסת לא מדפיסה" });
  await page.getByRole("button", { name: "שליחת פנייה" }).click();

  await expect(page).toHaveURL(/\/t\/[0-9a-f-]{36}\?new=1/);
  await expect(page.getByText("מספר הפנייה שלך")).toBeVisible();

  const { data } = await admin().from("tickets").select("id, team, urgency, status").eq("requester_name", name).single();
  expect(data).toMatchObject({ team: "cliff", urgency: "normal", status: "new" }); // printer → cliff (category_routing)
  await expect(page.getByText(`#${data!.id}`).first()).toBeVisible();

  const subjects = await mailSubjects(email);
  expect(subjects.some((s) => s.includes(`פנייה מס' ${data!.id}`))).toBe(true);
});

test("work-stopping text marks the ticket critical", async ({ page }) => {
  const name = uniq("Critical");
  await fillForm(page, { name, category: "בעיה במסך", description: "המחשב לא עולה, אני לא יכול לעבוד" });
  await page.getByRole("button", { name: "שליחת פנייה" }).click();
  await expect(page).toHaveURL(/\/t\//);

  const { data } = await admin().from("tickets").select("urgency, work_stopped, team").eq("requester_name", name).single();
  expect(data).toMatchObject({ urgency: "critical", work_stopped: true, team: "bolt" });
});

test("server-side validation keeps what was typed", async ({ page }) => {
  const name = uniq("Invalid");
  await fillForm(page, { name, phone: "abc", category: "מדפסת", description: "בדיקת שגיאת טלפון" });
  await page.getByRole("button", { name: "שליחת פנייה" }).click();

  await expect(page.getByText("מספר טלפון לא תקין")).toBeVisible();
  await expect(page.getByLabel("שם מלא")).toHaveValue(name);
  const { count } = await admin().from("tickets").select("id", { count: "exact", head: true }).eq("requester_name", name);
  expect(count).toBe(0);
});

test("the tracking page updates by itself while the requester is looking at it", async ({ page }) => {
  const t = await createTicket({ requester_name: uniq("Live") });
  await page.goto(`/t/${t.tracking_token}`);
  await expect(page.locator("[data-live]")).toBeVisible();
  await expect(page.getByText("עדיין אין עדכונים.")).toBeVisible();

  // IT answers while the page stays open: no reload, no click
  const reply = uniq("reply");
  const { error } = await admin().from("ticket_events").insert({ ticket_id: t.id, kind: "reply", body: reply, is_public: true });
  expect(error).toBeNull();
  await admin().from("tickets").update({ status: "in_progress" }).eq("id", t.id);

  await expect(page.getByText(reply)).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("בטיפול").first()).toBeVisible();
});
