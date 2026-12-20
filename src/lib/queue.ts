/**
 * Row color in the technician queue (open tickets only):
 * critical → red; critical past its SLA target (4 SLA hours by default) → bright red;
 * a regular ticket past its target → orange.
 */
export function rowTone(open: boolean, critical: boolean, breached: boolean): "critical-breached" | "critical" | "breached" | null {
  if (!open) return null;
  if (critical) return breached ? "critical-breached" : "critical";
  return breached ? "breached" : null;
}

/** Tailwind classes per tone (the bright-red row also lightens links and muted text). */
export const ROW_STYLE = {
  "critical-breached":
    "bg-red-600 text-white shadow-[inset_-6px_0_0_var(--color-red-900)] hover:bg-red-700 [&_a]:text-white [&_.text-slate-400]:text-red-200 [&_.text-slate-500]:text-red-100 [&_.text-slate-600]:text-red-50 [&_.bg-red-600]:bg-white [&_.bg-red-600]:text-red-700",
  critical: "bg-red-50 shadow-[inset_-4px_0_0_var(--color-red-500)] hover:bg-red-100",
  breached: "bg-orange-50 shadow-[inset_-4px_0_0_var(--color-orange-400)] hover:bg-orange-100",
} as const;
