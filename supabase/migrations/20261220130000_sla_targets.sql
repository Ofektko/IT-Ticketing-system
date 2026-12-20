-- SLA targets by urgency (replaces the single 16-hour "overdue" threshold).
-- Targets are SLA hours: business hours (Sun–Thu 09:00–17:00 Israel) minus time waiting for the customer.
-- Additive: a new table + new functions; overdue()/ticket_stats/system_health keep their signatures.

create table sla_targets (
  urgency    ticket_urgency primary key,
  hours      numeric(5, 1) not null check (hours > 0 and hours <= 400),
  updated_at timestamptz not null default now()
);

-- Defaults (owner's decision): critical = 4 hours (half a working day); everything else = 16 hours (two working days, the old rule).
insert into sla_targets (urgency, hours) values
  ('critical', 4), ('high', 16), ('normal', 16), ('low', 16)
on conflict (urgency) do nothing;

alter table sla_targets enable row level security;
create policy "staff read sla targets"    on sla_targets for select to authenticated using (is_staff());
create policy "managers edit sla targets" on sla_targets for update to authenticated using (is_manager()) with check (is_manager());
grant select, update (hours, updated_at) on sla_targets to authenticated;
grant all on sla_targets to service_role;

-- Target for one urgency. Falls back to 16 hours if a row is ever missing.
create or replace function sla_target(p_urgency ticket_urgency)
returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select hours from sla_targets where urgency = p_urgency), 16)
$$;

-- Computed columns: the target of a ticket (by its current urgency) and "overdue" against it.
create or replace function sla_target(t tickets)
returns numeric
language sql stable set search_path = public as $$
  select sla_target(t.urgency)
$$;

-- Overdue = open (not waiting for the customer) and older than the target for its urgency.
create or replace function overdue(t tickets)
returns boolean
language sql stable set search_path = public as $$
  select t.status in ('new', 'in_progress') and sla_hours(t.id, t.created_at, now()) > sla_target(t.urgency)
$$;

revoke all on function sla_target(ticket_urgency), sla_target(tickets) from public, anon;
grant execute on function sla_target(ticket_urgency), sla_target(tickets) to authenticated;

-- Daily self-check: same rule as the queue.
create or replace function system_health()
returns jsonb language sql stable security definer set search_path = public, storage as $$
  select jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'storage_bytes', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects),
    'email_failures_24h', (select count(*) from ticket_events where kind = 'email' and created_at > now() - interval '24 hours'),
    'overdue_open', (select count(*) from tickets t where overdue(t)),
    'new_unassigned_24h', (select count(*) from tickets where status = 'new' and handler_id is null and created_at < now() - interval '24 hours')
  )
$$;
revoke all on function system_health() from public, anon, authenticated;
grant execute on function system_health() to service_role;

-- ---------- analytics: SLA compliance of tickets resolved in the range ----------
-- Met = total SLA time (opening to closing) within the target of the ticket's urgency at closing.
create or replace function analytics_sla(p_from date, p_to date, p_team text default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  t0 timestamptz := p_from::timestamp at time zone 'Asia/Jerusalem';
  t1 timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Jerusalem';
  result jsonb;
begin
  if not is_manager() then
    return null;
  end if;

  with r as (
    select t.urgency, sla_hours(t.id, t.created_at, t.closed_at) as total_h, sla_target(t.urgency) as target
    from tickets t
    where t.status = 'resolved' and t.closed_at >= t0 and t.closed_at < t1
      and (p_team is null or t.closed_team = p_team)
  ),
  m as (select *, total_h <= target as met from r where total_h is not null)
  select jsonb_build_object(
    'n',      (select count(*) from m),
    'met',    (select count(*) from m where met),
    'by_urgency', (select coalesce(jsonb_agg(u order by u.ord desc), '[]'::jsonb) from (
        select s.urgency, array_position(enum_range(null::ticket_urgency), s.urgency) as ord, s.hours as target,
          count(m.urgency) as n, count(m.urgency) filter (where m.met) as met
        from sla_targets s left join m on m.urgency = s.urgency
        group by s.urgency, s.hours) u)
  ) into result;
  return result;
end $$;

revoke all on function analytics_sla(date, date, text) from public, anon;
grant execute on function analytics_sla(date, date, text) to authenticated;

-- Drill-down: same as before, plus the "breached" view (resolved in range, over the target).
create or replace function analytics_tickets(
  p_from date, p_to date, p_team text default null, p_view text default 'opened',
  p_handler bigint default null, p_category text default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  t0 timestamptz := p_from::timestamp at time zone 'Asia/Jerusalem';
  t1 timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Jerusalem';
  result jsonb;
begin
  if not is_manager() then
    return null;
  end if;

  with base as (
    select t.id, t.category, t.category_other, t.requester_name, t.status, t.team, t.closed_team,
      t.created_at, t.taken_at, t.closed_at, t.cancel_reason, t.closed_handler_id, t.urgency,
      coalesce(hc.full_name, hh.full_name) as handler,
      sla_hours(t.id, t.taken_at, t.closed_at)   as handling_h,
      sla_hours(t.id, t.created_at, t.closed_at) as total_h,
      sla_target(t.urgency) as sla_target,
      f.rating,
      (select count(*) from ticket_reopens r where r.ticket_id = t.id) as reopens,
      case
        when p_view = 'opened' then t.created_at >= t0 and t.created_at < t1
             and (p_team is null or t.team = p_team)
             and (p_category is null or t.category::text = p_category)
        else t.closed_at >= t0 and t.closed_at < t1 and (p_team is null or t.closed_team = p_team)
      end as in_range
    from tickets t
    left join handlers hc on hc.id = t.closed_handler_id
    left join handlers hh on hh.id = t.handler_id
    left join ticket_feedback f on f.ticket_id = t.id
  ),
  picked as (
    select * from base
    where in_range and case p_view
      when 'opened'     then true
      when 'resolved'   then status = 'resolved'
      when 'cancelled'  then status = 'cancelled'
      when 'handling'   then status = 'resolved' and taken_at is not null
      when 'total'      then status = 'resolved'
      when 'breached'   then status = 'resolved' and total_h > sla_target
      when 'handler'    then closed_handler_id = p_handler and status in ('resolved', 'cancelled')
      when 'unassigned' then closed_handler_id is null and status in ('resolved', 'cancelled')
      else false
    end
  )
  select jsonb_build_object(
    'count', (select count(*) from picked),
    'list', coalesce((select jsonb_agg(p) from (
      select id, category, category_other, requester_name, status, coalesce(closed_team, team) as team,
        created_at, taken_at, closed_at, cancel_reason, handler, urgency, sla_target,
        round(handling_h::numeric, 2) as handling_h, round(total_h::numeric, 2) as total_h, rating, reopens
      from picked
      order by
        case when p_view = 'handling' then handling_h end desc nulls last,
        case p_view when 'total' then total_h when 'breached' then total_h - sla_target end desc nulls last,
        case when p_view = 'opened' then created_at end desc,
        closed_at desc nulls last
      limit 500) p), '[]'::jsonb)
  ) into result;
  return result;
end $$;

revoke all on function analytics_tickets(date, date, text, text, bigint, text) from public, anon;
grant execute on function analytics_tickets(date, date, text, text, bigint, text) to authenticated;
