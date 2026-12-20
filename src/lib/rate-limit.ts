import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LOGIN_LIMIT, RATE_LIMIT } from "./constants";

/** Hash of the client IP – we never store raw IPs. */
export async function clientIpHash() {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return createHash("sha256")
    .update(`${process.env.IP_HASH_SALT ?? ""}:${ip}`)
    .digest("hex");
}

/** Returns true if this IP may submit another ticket, and records the attempt. */
export async function checkAndRecord(db: SupabaseClient, ipHash: string) {
  const since = new Date(Date.now() - RATE_LIMIT.windowMinutes * 60_000).toISOString();
  const { count, error } = await db
    .from("submission_log")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash)
    .gte("created_at", since)
    .retry(false); // fail fast during an outage (the caller lets the request through)

  if (error) throw error;
  if ((count ?? 0) >= RATE_LIMIT.max) return false;

  await db.from("submission_log").insert({ ip_hash: ipHash });
  return true;
}

/** True while this IP has had too many failed staff logins recently. */
export async function loginBlocked(db: SupabaseClient, ipHash: string) {
  const since = new Date(Date.now() - LOGIN_LIMIT.windowMinutes * 60_000).toISOString();
  const { count, error } = await db
    .from("login_failures")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash)
    .gte("created_at", since)
    .retry(false);
  if (error) throw error;
  return (count ?? 0) >= LOGIN_LIMIT.max;
}

export async function recordLoginFailure(db: SupabaseClient, ipHash: string) {
  await db.from("login_failures").insert({ ip_hash: ipHash });
}
