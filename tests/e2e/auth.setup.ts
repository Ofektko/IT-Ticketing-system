import { mkdirSync } from "node:fs";
import { expect, test as setup } from "@playwright/test";
import { authFile, login, USERS } from "./helpers";

// Log in once per role and reuse the session in the tests.
for (const role of ["manager", "bolt"] as const) {
  setup(`login as ${role}`, async ({ page }) => {
    await login(page, USERS[role]);
    await expect(page).toHaveURL(/\/admin\/?$/);
    mkdirSync("tests/e2e/.auth", { recursive: true });
    await page.context().storageState({ path: authFile(role) });
  });
}
