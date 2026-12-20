import { defineConfig } from "@playwright/test";

// Fast tests of pure logic in src/lib (no browser, no database, no server).
export default defineConfig({
  testDir: "tests/unit",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
});
