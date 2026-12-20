import { expect, test } from "@playwright/test";
import { rowTone } from "@/lib/queue";

test("rowTone: critical red, bright red past the target, regular past the target orange", () => {
  expect(rowTone(true, true, false)).toBe("critical");
  expect(rowTone(true, true, true)).toBe("critical-breached");
  expect(rowTone(true, false, true)).toBe("breached");
  expect(rowTone(true, false, false)).toBeNull();
});

test("rowTone: closed tickets are never colored", () => {
  expect(rowTone(false, true, true)).toBeNull();
  expect(rowTone(false, false, true)).toBeNull();
});
