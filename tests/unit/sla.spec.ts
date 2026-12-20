import { expect, test } from "@playwright/test";
import { DEFAULT_SLA_TARGETS, slaPercent, slaState, slaSummary } from "@/lib/sla";

test("default targets: critical 4 working hours, the rest 2 working days", () => {
  expect(DEFAULT_SLA_TARGETS).toEqual({ critical: 4, high: 16, normal: 16, low: 16 });
});

test("slaState: breached, near and fine", () => {
  expect(slaState("new", 5, 4)).toBe("breached");
  expect(slaState("in_progress", 3, 4)).toBe("near");
  expect(slaState("in_progress", 2, 4)).toBeNull();
  expect(slaState("new", "16.1", "16")).toBe("breached");
});

test("slaState: the clock only counts while the team holds the ticket", () => {
  expect(slaState("waiting", 100, 4)).toBeNull();
  expect(slaState("resolved", 100, 4)).toBeNull();
  expect(slaState("cancelled", 100, 4)).toBeNull();
  expect(slaState("new", null, 4)).toBeNull();
  expect(slaState("new", 5, null)).toBeNull();
});

test("slaPercent", () => {
  expect(slaPercent(0, 0)).toBeNull();
  expect(slaPercent(9, 10)).toBe(90);
  expect(slaPercent(2, 3)).toBe(67);
});

test("slaSummary groups equal targets", () => {
  expect(slaSummary({ critical: 4, high: 16, normal: 16, low: 16 })).toBe("קריטית 4 ש' · שאר 16 ש'");
  expect(slaSummary({})).toBe("קריטית 4 ש' · שאר 16 ש'");
  expect(slaSummary({ critical: 8, high: 8, normal: 8, low: 8 })).toBe("כולן 8 ש' עבודה");
  expect(slaSummary({ critical: "4", high: "8", normal: "16", low: "24.5" })).toBe("קריטית 4 ש' · גבוהה 8 ש' · רגילה 16 ש' · נמוכה 24.5 ש'");
});
