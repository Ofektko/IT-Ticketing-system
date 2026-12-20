import { expect, test } from "@playwright/test";
import { admin, anon, createTicket, signedIn, USERS } from "./helpers";

// Database-level guarantees (RLS), checked through the same API anyone could call.

test("the public key can't read or write tickets", async () => {
  await createTicket();
  const db = anon();
  const { data } = await db.from("tickets").select("id").limit(5);
  expect(data ?? []).toHaveLength(0);

  const { error } = await db.from("tickets").insert({
    requester_name: "Intruder", requester_phone: "000", floor: "1", room: "1", category: "printer", description: "should fail",
  });
  expect(error).not.toBeNull();
});

test("ratings are visible to managers only", async () => {
  const t = await createTicket();
  const { error } = await admin().from("ticket_feedback").insert({ ticket_id: t.id, rating: 4 });
  expect(error).toBeNull();

  const tech = await signedIn(USERS.bolt);
  const { data: techRows } = await tech.from("ticket_feedback").select("rating").eq("ticket_id", t.id);
  expect(techRows ?? []).toHaveLength(0);

  const manager = await signedIn(USERS.manager);
  const { data: mgrRows } = await manager.from("ticket_feedback").select("rating").eq("ticket_id", t.id);
  expect(mgrRows).toEqual([{ rating: 4 }]);
});

test("a technician can't promote themselves to manager", async () => {
  const tech = await signedIn(USERS.bolt);
  const { data: me } = await tech.auth.getUser();
  await tech.from("technicians").update({ role: "manager" }).eq("id", me.user!.id);
  const { data } = await admin().from("technicians").select("role").eq("id", me.user!.id).single();
  expect(data?.role).toBe("tech");
});

test("health check is up and the cron route needs its secret", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toMatchObject({ ok: true });

  expect((await request.get("/api/cron/maintenance")).status()).toBe(401);
});
