-- Drill-down for the analytics dashboard: the tickets behind each number.
-- Uses exactly the same definitions as analytics() so a list always adds up to its tile.
--   opened     tickets created in the range (current team)       [+ p_category]
--   resolved   closed as resolved in the range (closing team)
--   cancelled  closed as cancelled in the range (closing team)
--   handling   resolved in the range with a taken_at (longest handling first)
--   total      resolved in the range (longest total time first)
--   handler    closed in the range by p_handler
--   unassigned closed in the range with no handler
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
      t.created_at, t.taken_at, t.closed_at, t.cancel_reason, t.closed_handler_id,
      coalesce(hc.full_name, hh.full_name) as handler,
      extract(epoch from (t.closed_at - t.taken_at)) / 3600.0  as handling_h,
      extract(epoch from (t.closed_at - t.created_at)) / 3600.0 as total_h,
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
      when 'handler'    then closed_handler_id = p_handler and status in ('resolved', 'cancelled')
      when 'unassigned' then closed_handler_id is null and status in ('resolved', 'cancelled')
      else false
    end
  )
  select jsonb_build_object(
    'count', (select count(*) from picked),
    'list', coalesce((select jsonb_agg(p) from (
      select id, category, category_other, requester_name, status, coalesce(closed_team, team) as team,
        created_at, taken_at, closed_at, cancel_reason, handler,
        round(handling_h::numeric, 2) as handling_h, round(total_h::numeric, 2) as total_h, rating, reopens
      from picked
      order by
        case when p_view = 'handling' then handling_h end desc nulls last,
        case when p_view = 'total' then total_h end desc nulls last,
        case when p_view = 'opened' then created_at end desc,
        closed_at desc nulls last
      limit 500) p), '[]'::jsonb)
  ) into result;
  return result;
end $$;

revoke all on function analytics_tickets(date, date, text, text, bigint, text) from public, anon;
grant execute on function analytics_tickets(date, date, text, text, bigint, text) to authenticated;
