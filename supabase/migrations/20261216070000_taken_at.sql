-- "Taken into handling" timestamp, for handling-time statistics
-- (handling time = closed_at - taken_at; total time = closed_at - created_at).
-- Set once, the first time a ticket leaves "new" or gets a handler, and never
-- reset (a reopened ticket keeps its original start).
alter table tickets add column taken_at timestamptz;
update tickets set taken_at = first_response_at where taken_at is null;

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
  -- taken into handling: first status change away from "new" or first handler assignment
  new.taken_at := old.taken_at;
  if new.taken_at is null and (new.status <> 'new' or new.handler_id is not null) then
    new.taken_at := now();
  end if;
  return new;
end $$;

create index tickets_closed_at_idx on tickets (closed_at) where closed_at is not null;
create index tickets_created_at_idx on tickets (created_at);
