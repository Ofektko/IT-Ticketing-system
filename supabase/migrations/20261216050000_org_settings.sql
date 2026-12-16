-- Small key/value store for settings managers edit in the app
-- (e.g. who approves workstation moves). Read publicly only through the server.
create table org_settings (
  key        text primary key check (key ~ '^[a-z_]{2,40}$'),
  value      text check (length(value) <= 200),
  updated_at timestamptz not null default now()
);

alter table org_settings enable row level security;
create policy "staff read settings"     on org_settings for select to authenticated using (is_staff());
create policy "managers add settings"   on org_settings for insert to authenticated with check (is_manager());
create policy "managers edit settings"  on org_settings for update to authenticated using (is_manager()) with check (is_manager());
grant select, insert, update on org_settings to authenticated;
grant all on org_settings to service_role;
