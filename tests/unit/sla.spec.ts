import { expect, test } from "@playwright/test";
import { DEFAULT_SLA_TARGETS, slaClass, slaPercent, slaState, slaSummary, slaTargetsFromRows } from "@/lib/sla";

test("two SLA classes: critical 4 working hours, routine 2 working days", () => {
  expect(DEFAULT_SLA_TARGETS).toEqual({ critical: 4, routine: 16 });
  expect(slaClass("critical")).toBe("critical");
  for (const u of ["high", "normal", "low"]) expect(slaClass(u)).toBe("routine");
});

test("slaTargetsFromRows reads the critical and normal rows, with defaults", () => {
  expect(slaTargetsFromRows([{ urgency: "critical", hours: "3.5" }, { urgency: "normal", hours: 20 }])).toEqual({ critical: 3.5, routine: 20 });
  expect(slaTargetsFromRows(null)).toEqual({ critical: 4, routine: 16 });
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

test("slaSummary", () => {
  expect(slaSummary({ critical: 4, routine: 16 })).toBe("משביתה 4 ש' · שגרתית 16 ש'");
  expect(slaSummary({ critical: 2.5, routine: 8 })).toBe("משביתה 2.5 ש' · שגרתית 8 ש'");
});
