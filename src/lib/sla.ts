import type { Status, Urgency } from "./constants";

/**
 * SLA targets by urgency, in SLA hours (business hours Sun–Thu 09:00–17:00 Israel time,
 * minus time waiting for the customer). The live values are in the `sla_targets` table and
 * managers edit them in Settings; these are the defaults the migration seeds
 * (owner's decision: critical within 4 hours, everything else within 2 working days).
 */
export const DEFAULT_SLA_TARGETS: Record<Urgency, number> = { critical: 4, high: 16, normal: 16, low: 16 };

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

const SHORT: Record<Urgency, string> = { critical: "קריטית", high: "גבוהה", normal: "רגילה", low: "נמוכה" };
const ORDER: Urgency[] = ["critical", "high", "normal", "low"];
const hrs = (h: number) => `${h.toLocaleString("he-IL", { maximumFractionDigits: 1 })} ש'`;

/** One-line summary of the targets for a dashboard tile: "קריטית 4 ש' · שאר 16 ש'". */
export function slaSummary(targets: Partial<Record<Urgency, number | string>>): string {
  const t = Object.fromEntries(ORDER.map((u) => [u, Number(targets[u] ?? DEFAULT_SLA_TARGETS[u])])) as Record<Urgency, number>;
  const rest = ORDER.slice(1);
  if (rest.every((u) => t[u] === t.high)) {
    return t.critical === t.high ? `כולן ${hrs(t.high)} עבודה` : `קריטית ${hrs(t.critical)} · שאר ${hrs(t.high)}`;
  }
  return ORDER.map((u) => `${SHORT[u]} ${hrs(t[u])}`).join(" · ");
}
