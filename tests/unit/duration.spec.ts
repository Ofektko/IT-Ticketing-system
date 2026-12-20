import { expect, test } from "@playwright/test";
import { formatDay, formatHours, formatWorkHours } from "@/lib/duration";

test("formatHours", () => {
  expect(formatHours(null)).toBe("—");
  expect(formatHours("x")).toBe("—");
  expect(formatHours(0.5)).toBe("30 דק'");
  expect(formatHours(5.5)).toBe("5.5 ש'");
  expect(formatHours(72)).toBe("3 ימים");
});

test("formatWorkHours counts an 8-hour working day", () => {
  expect(formatWorkHours(0)).toBe("0");
  expect(formatWorkHours(0.25)).toBe("15 דק'");
  expect(formatWorkHours(6)).toBe("6 ש' עבודה");
  expect(formatWorkHours(24)).toBe("3 ימי עבודה");
});

test("formatDay", () => {
  expect(formatDay("2026-12-20")).toBe("20.12.2026");
});
