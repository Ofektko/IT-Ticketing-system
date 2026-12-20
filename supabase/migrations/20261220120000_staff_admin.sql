-- Admin screen for logins, teams and routing (managers only).
-- Until now these needed `npm run add-tech` or SQL. Writes go through the
-- manager's own session, so RLS (is_manager) is the gate, not just the app.

-- ---------- Teams ----------
-- Slugs are stable keys (tickets, routing and logins reference them); names are labels.
alter table teams
  add constraint teams_slug_format check (slug ~ '^[a-z][a-z0-9-]{1,19}$') not valid,
  add constraint teams_name_len    check (length(trim(name)) between 1 and 40) not valid,
  add constraint teams_notify_len  check (notify_email is null or length(notify_email) <= 500) not valid;

create policy "managers add teams"    on teams for insert to authenticated with check (is_manager());
-- Delete only works for an unused team: tickets.team has no ON DELETE, so Postgres refuses (23503).
create policy "managers delete teams" on teams for delete to authenticated using (is_manager());
grant insert (slug, name, notify_email) on teams to authenticated;
grant update (name, notify_email) on teams to authenticated;   -- "managers edit team contacts" policy covers update
grant delete on teams to authenticated;

-- ---------- Routing ----------
create policy "managers add routing"  on category_routing for insert to authenticated with check (is_manager());
create policy "managers edit routing" on category_routing for update to authenticated using (is_manager()) with check (is_manager());
grant insert, update on category_routing to authenticated;

-- ---------- Logins (technicians) ----------
-- Creating the auth user needs the secret key (server only); the row itself is written under RLS.
create policy "managers add staff"  on technicians for insert to authenticated with check (is_manager());
create policy "managers edit staff" on technicians for update to authenticated using (is_manager()) with check (is_manager());
grant insert (id, email, full_name, team, role, active) on technicians to authenticated;
grant update (full_name, team, role, active) on technicians to authenticated;

-- Never lock everyone out: at least one active manager must remain.
create or replace function keep_one_manager()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'manager' and old.active
     and (tg_op = 'DELETE' or new.role <> 'manager' or not new.active)
     and not exists (select 1 from technicians where id <> old.id and role = 'manager' and active) then
    raise exception 'at least one active manager is required' using errcode = 'P0001', hint = 'last_manager';
  end if;
  return coalesce(new, old);
end $$;

create trigger technicians_keep_one_manager
  before update or delete on technicians
  for each row execute function keep_one_manager();
