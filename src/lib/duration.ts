/** Human-readable duration from hours: "35 דק'", "5.5 ש'", "2.3 ימים". */
export function formatHours(h: number | string | null | undefined): string {
  if (h === null || h === undefined || h === "") return "—";
  const v = Number(h);
  if (!Number.isFinite(v)) return "—";
  if (v < 1) return `${Math.max(1, Math.round(v * 60))} דק'`;
  if (v < 48) return `${v.toLocaleString("he-IL", { maximumFractionDigits: 1 })} ש'`;
  return `${(v / 24).toLocaleString("he-IL", { maximumFractionDigits: 1 })} ימים`;
}

/** Today's date in Israel as YYYY-MM-DD. */
export function todayIL(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(d);
}

export const formatDay = (iso: string) => iso.split("-").reverse().join(".");
