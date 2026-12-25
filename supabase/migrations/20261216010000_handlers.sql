-- Handlers ("assignee" in the UI) are a managed list of names, separate from logins.
-- Logins can be personal or shared (e.g. one account for the whole section);
-- the handler is whoever is picked on the ticket. Names are entered by managers
-- in the app, so no personal e-mail addresses are needed.
create table handlers (
  id         int generated always as identity primary key,
  full_name  text not null unique check (length(trim(full_name)) between 2 and 80),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

alter table handlers enable row level security;
create policy "staff read handlers"     on handlers for select to authenticated using (is_staff());
create policy "managers add handlers"   on handlers for insert to authenticated with check (is_manager());
create policy "managers edit handlers"  on handlers for update to authenticated using (is_manager()) with check (is_manager());
grant select, insert, update on handlers to authenticated;
grant all on handlers to service_role;

-- Tickets point at a handler instead of a login.
alter table tickets drop column assigned_to;
alter table tickets drop column closed_by;
alter table tickets
  add column handler_id        int references handlers (id) on delete set null,
  add column closed_handler_id int references handlers (id) on delete set null;
create index tickets_handler_idx on tickets (handler_id);

-- A login no longer has to belong to a team (shared accounts see all teams).
alter table technicians drop constraint tech_needs_team;

create or replace function set_ticket_timestamps()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    new.resolved_at := case when new.status = 'resolved' then now() end;
    new.closed_at   := case when new.status in ('resolved', 'cancelled') then now() end;
    if new.status in ('resolved', 'cancelled') then
      new.closed_team       := new.team;        -- frozen: transfers later don't rewrite history
      new.closed_handler_id := new.handler_id;
    else
      new.closed_team       := null;
      new.closed_handler_id := null;
    end if;
    if new.status <> 'cancelled' then new.cancel_reason := null; end if;
  else
    -- only the trigger sets these
    new.closed_team       := old.closed_team;
    new.closed_handler_id := old.closed_handler_id;
  end if;
  if new.first_response_at is null and new.status <> 'new' then
    new.first_response_at := now();
  end if;
  return new;
end $$;
