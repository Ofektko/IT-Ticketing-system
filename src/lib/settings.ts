import "server-only";
import { createAdminClient } from "./supabase/admin";

export type MoveApprover = { name: string; title: string; phone: string };

export const MOVE_APPROVER_KEYS = ["move_approver_name", "move_approver_title", "move_approver_phone"] as const;

/** Who must pre-approve a workstation move (edited by managers in Settings). */
export async function getMoveApprover(): Promise<MoveApprover> {
  // The request form must open even if the database is slow or down: give up after 3s
  // and show the generic wording ("הגורם המאשר") instead of blocking the whole page.
  const { data } = await createAdminClient()
    .from("org_settings")
    .select("key, value")
    .in("key", MOVE_APPROVER_KEYS as unknown as string[])
    .abortSignal(AbortSignal.timeout(3000))
    .then((r) => r, () => ({ data: null }));
  const get = (k: string) => data?.find((r) => r.key === k)?.value?.trim() ?? "";
  return {
    name: get("move_approver_name"),
    title: get("move_approver_title"),
    phone: get("move_approver_phone"),
  };
}

/** "הגורם המאשר – ישראל ישראלי", or whatever part of it is configured. */
export function approverLabel(a: MoveApprover) {
  return [a.title, a.name].filter(Boolean).join(" – ") || "הגורם המאשר";
}
