import { expect, test } from "@playwright/test";
import { authFile, login, USERS } from "./helpers";

test.describe("logged out", () => {
  test("the staff site redirects to login", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test("a wrong password is rejected", async ({ page }) => {
    await login(page, USERS.manager, "wrong-password-123");
    await expect(page.getByRole("alert").filter({ hasText: "פרטי התחברות שגויים" })).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/login/);
  });
});

test.describe("technician", () => {
  test.use({ storageState: authFile("bolt") });

  test("sees the queue but not the managers' pages", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.locator("tbody tr td").first()).toBeVisible();
    await expect(page.getByRole("link", { name: /נתונים/ })).toHaveCount(0);

    await page.goto("/admin/analytics");
    await expect(page).toHaveURL(/\/admin\/?$/);
  });
});

test.describe("manager", () => {
  test.use({ storageState: authFile("manager") });

  test("opens the analytics dashboard", async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("link", { name: /נתונים/ }).click();
    await expect(page).toHaveURL(/\/admin\/analytics/);
    await expect(page.getByText("טעינת הנתונים נכשלה")).toHaveCount(0);
  });
});
