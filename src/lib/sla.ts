import type { Status, Urgency } from "./constants";

/**
 * Two SLA classes (owner's decision): a work-stopping ticket (urgency "critical") and a routine
 * one (every other urgency). Targets are SLA hours: business hours Sun–Thu 09:00–17:00 Israel
 * time, minus time waiting for the customer. The live values are in the `sla_targets` table
 * (rows "critical" and "normal" = routine) and managers edit them in Settings.
 */
export const SLA_CLASSES = { critical: "תקלה משביתה", routine: "שגרתית" } as const;
export type SlaClass = keyof typeof SLA_CLASSES;
export const SLA_CLASS_KEYS = Object.keys(SLA_CLASSES) as [SlaClass, ...SlaClass[]];

/** Defaults the migrations seed: critical within 4 working hours, routine within 2 working days. */
export const DEFAULT_SLA_TARGETS: Record<SlaClass, number> = { critical: 4, routine: 16 };

/** The `sla_targets` row that holds each class. */
export const SLA_CLASS_ROW: Record<SlaClass, Urgency> = { critical: "critical", routine: "normal" };

export const slaClass = (urgency: Urgency | string): SlaClass => (urgency === "critical" ? "critical" : "routine");

/** Reads the `sla_targets` rows into the two classes (defaults for a missing row). */
export function slaTargetsFromRows(rows: { urgency: string; hours: number | string }[] | null | undefined): Record<SlaClass, number> {
  const get = (c: SlaClass) => rows?.find((r) => r.urgency === SLA_CLASS_ROW[c])?.hours;
  return { critical: Number(get("critical") ?? DEFAULT_SLA_TARGETS.critical), routine: Number(get("routine") ?? DEFAULT_SLA_TARGETS.routine) };
}

/** Share of the target after which an open ticket is flagged as "close to breach". */
export const SLA_NEAR_SHARE = 0.75;

export type SlaState = "breached" | "near" | null;

/**
 * Same rule as the SQL `overdue(tickets)` function: only tickets the team is working on
 * (new / in progress) count; a ticket waiting for the customer has its clock stopped.
 */
export function slaState(status: Status, ageHours: number | string | null | undefined, targetHours: number | string | null | undefined): SlaState {
  if (status !== "new" && status !== "in_progress") return null;
  const age = Number(ageHours);
  const target = Number(targetHours);
  if (ageHours == null || targetHours == null || !Number.isFinite(age) || !Number.isFinite(target) || target <= 0) return null;
  if (age > target) return "breached";
  if (age >= target * SLA_NEAR_SHARE) return "near";
  return null;
}

/** Percentage of tickets that met the target, rounded; null when there is nothing to measure. */
export function slaPercent(met: number, n: number): number | null {
  return n > 0 ? Math.round((met / n) * 100) : null;
}

const hrs = (h: number) => `${h.toLocaleString("he-IL", { maximumFractionDigits: 1 })} ש'`;

/** One-line summary of the targets for a dashboard tile: "משביתה 4 ש' · שגרתית 16 ש'". */
export function slaSummary(t: Record<SlaClass, number>): string {
  return `משביתה ${hrs(t.critical)} · שגרתית ${hrs(t.routine)}`;
}

/** Technician-facing wording for an open ticket past its SLA target (owner's choice). */
export const SLA_BREACH_LABEL = "נדרש טיפול בדחיפות";
