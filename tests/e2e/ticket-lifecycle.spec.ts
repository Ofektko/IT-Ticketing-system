import { expect, test } from "@playwright/test";
import { admin, authFile, createTicket, mailSubjects, uniq } from "./helpers";

test.use({ storageState: authFile("manager") });

test("a ticket can't be closed without a handler; with one it closes and the requester is e-mailed", async ({ page }) => {
  const email = `${uniq("close").split(" ")[1]}@test.local`;
  const t = await createTicket({ requester_email: email });

  await page.goto(`/admin/tickets/${t.id}`);
  await page.getByLabel("סטטוס").selectOption("resolved");
  await expect(page.getByText("לא ניתן לסגור פנייה ללא גורם מטפל")).toBeVisible();
  await expect(page.getByRole("button", { name: "✓ סגירת הפנייה" })).toBeDisabled();

  await page.locator("#handler_id").selectOption({ label: "Handler Alpha" });
  await page.getByRole("button", { name: "✓ סגירת הפנייה" }).click();

  await expect(page.getByText(/סטטוס שונה: חדשה ← טופלה/)).toBeVisible();
  const { data } = await admin().from("tickets").select("status, resolved_at, handler_id").eq("id", t.id).single();
  expect(data?.status).toBe("resolved");
  expect(data?.resolved_at).not.toBeNull();

  const subjects = await mailSubjects(email);
  expect(subjects.some((s) => s.includes("שמחנו לטפל בפנייתך"))).toBe(true);
});

test("cancelling needs a reason and e-mails it to the requester", async ({ page }) => {
  const email = `${uniq("cancel").split(" ")[1]}@test.local`;
  const t = await createTicket({ requester_email: email });

  await page.goto(`/admin/tickets/${t.id}`);
  await page.getByText("ביטול פנייה", { exact: true }).click(); // opens the <details>
  await page.locator('textarea[name="reason"]').fill("כפילות של פנייה אחרת");
  await page.locator("#cancel_handler").selectOption({ label: "Handler Beta" });
  await page.getByRole("button", { name: "ביטול הפנייה ושליחת מייל לפונה" }).click();

  await expect
    .poll(async () => (await admin().from("tickets").select("status, cancel_reason").eq("id", t.id).single()).data)
    .toMatchObject({ status: "cancelled", cancel_reason: "כפילות של פנייה אחרת" });
  const subjects = await mailSubjects(email);
  expect(subjects.some((s) => s.includes("הפנייה בוטלה"))).toBe(true);
});
