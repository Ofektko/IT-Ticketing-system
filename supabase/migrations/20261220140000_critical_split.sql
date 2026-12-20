-- Critical vs. regular counts for the dashboard and analytics.
-- "Critical" = urgency 'critical' (auto: work-stopping text, critical categories, reopened tickets);
-- "regular" = every other urgency. Totals stay as they were.
-- Additive: ticket_stats keeps every existing key (only adds *_critical keys); one new function.

create or replace function ticket_stats(p_team text default null)
returns json
language sql stable security invoker as $$
  select json_build_object(
    'open',          count(*) filter (where status in ('new', 'in_progress', 'waiting')),
    'new',           count(*) filter (where status = 'new'),
    'critical_open', count(*) filter (where urgency = 'critical' and status in ('new', 'in_progress', 'waiting')),
    'overdue',       count(*) filter (where overdue(t)),
    'today',         count(*) filter (where created_at >= (now() at time zone 'Asia/Jerusalem')::date::timestamp at time zone 'Asia/Jerusalem'),
    'resolved',      count(*) filter (where status = 'resolved'),
    'avg_resolve_hours',
      round(avg(sla_hours(id, taken_at, closed_at)) filter (where status = 'resolved' and closed_at >= now() - interval '30 days'), 1),
    -- critical share of each count above (regular = total - critical)
    'new_critical',      count(*) filter (where urgency = 'critical' and status = 'new'),
    'overdue_critical',  count(*) filter (where urgency = 'critical' and overdue(t)),
    'today_critical',    count(*) filter (where urgency = 'critical' and created_at >= (now() at time zone 'Asia/Jerusalem')::date::timestamp at time zone 'Asia/Jerusalem'),
    'resolved_critical', count(*) filter (where urgency = 'critical' and status = 'resolved'),
    -- managers' tile: average downtime of a critical ticket = SLA hours from opening to closing, last 30 days
    'avg_resolve_hours_critical',
      round(avg(sla_hours(id, created_at, closed_at)) filter (where urgency = 'critical' and status = 'resolved' and closed_at >= now() - interval '30 days'), 1),
    'resolved_critical_30d',
      count(*) filter (where urgency = 'critical' and status = 'resolved' and closed_at >= now() - interval '30 days')
  )
  from tickets t
  where p_team is null or team = p_team;  -- RLS applies: non-staff get zeros
$$;

-- Analytics tiles: critical share of opened / resolved / cancelled in the range (same filters as analytics()).
create or replace function analytics_critical(p_from date, p_to date, p_team text default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  t0 timestamptz := p_from::timestamp at time zone 'Asia/Jerusalem';
  t1 timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Jerusalem';
begin
  if not is_manager() then
    return null;
  end if;
  return jsonb_build_object(
    'opened', (select count(*) from tickets
               where urgency = 'critical' and created_at >= t0 and created_at < t1
                 and (p_team is null or team = p_team)),
    'resolved', (select count(*) from tickets
               where urgency = 'critical' and status = 'resolved' and closed_at >= t0 and closed_at < t1
                 and (p_team is null or closed_team = p_team)),
    'cancelled', (select count(*) from tickets
               where urgency = 'critical' and status = 'cancelled' and closed_at >= t0 and closed_at < t1
                 and (p_team is null or closed_team = p_team))
  );
end $$;

revoke all on function analytics_critical(date, date, text) from public, anon;
grant execute on function analytics_critical(date, date, text) to authenticated;
