-- Routing for the new type (most network faults were handled by Bolt).
insert into category_routing (category, team) values ('no_network', 'bolt')
on conflict (category) do nothing;

-- Tickets imported from the old spreadsheet without an opening date have no real
-- duration: keep them in counts but out of every time average.
create or replace function sla_hours(p_ticket bigint, p_from timestamptz, p_to timestamptz)
returns numeric language sql stable security definer set search_path = public as $$
  select case
    when p_from is null or p_to is null then null
    when exists (select 1 from tickets where id = p_ticket and source = 'sheet_nodate') then null
    else greatest(0, business_hours(p_from, p_to) - coalesce((
      select sum(business_hours(greatest(s.started_at, p_from), least(coalesce(s.ended_at, now()), p_to)))
      from ticket_status_log s
      where s.ticket_id = p_ticket and s.status = 'waiting'
        and s.started_at < p_to and coalesce(s.ended_at, now()) > p_from), 0))
  end
$$;
