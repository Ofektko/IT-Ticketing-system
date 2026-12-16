-- Record which team (and who) closed a ticket, at the moment it was closed.
-- tickets.team changes on transfer/reopen, so it can't answer
-- "how many tickets did each team close" for the analytics dashboard.
alter table tickets
  add column closed_team text references teams(slug),
  add column closed_by uuid references technicians(id) on delete set null;

create index tickets_closed_team_idx on tickets (closed_team, closed_at);

create or replace function set_ticket_timestamps()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    new.resolved_at := case when new.status = 'resolved' then now() end;
    new.closed_at   := case when new.status in ('resolved', 'cancelled') then now() end;
    if new.status in ('resolved', 'cancelled') then
      new.closed_team := new.team;
      -- the handler gets the credit; fall back to whoever closed it
      new.closed_by := coalesce(
        new.assigned_to,
        (select id from technicians where id = auth.uid())
      );
    else
      new.closed_team := null;
      new.closed_by := null;
    end if;
    if new.status <> 'cancelled' then new.cancel_reason := null; end if;
  else
    -- only the trigger sets these
    new.closed_team := old.closed_team;
    new.closed_by := old.closed_by;
  end if;
  if new.first_response_at is null and new.status <> 'new' then
    new.first_response_at := now();
  end if;
  return new;
end $$;
