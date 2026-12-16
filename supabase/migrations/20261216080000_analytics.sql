-- Managers' analytics for a custom date range (see docs/analytics-spec.md).
-- Dates are calendar days in Israel time; p_to is inclusive.
-- Volume / request types: tickets OPENED in the range (current team).
-- Times, handlers, ratings: tickets CLOSED in the range (team that closed them).
create or replace function analytics(p_from date, p_to date, p_team text default null, p_min_sample int default 5)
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

  with opened as (
    select * from tickets
    where created_at >= t0 and created_at < t1 and (p_team is null or team = p_team)
  ),
  closed as (
    select t.*,
      extract(epoch from (t.closed_at - t.taken_at)) / 3600.0  as handling_h,
      extract(epoch from (t.closed_at - t.created_at)) / 3600.0 as total_h,
      f.rating
    from tickets t
    left join ticket_feedback f on f.ticket_id = t.id
    where t.closed_at >= t0 and t.closed_at < t1 and (p_team is null or t.closed_team = p_team)
  ),
  resolved as (select * from closed where status = 'resolved')
  select jsonb_build_object(
    'opened',    (select count(*) from opened),
    'resolved',  (select count(*) from resolved),
    'cancelled', (select count(*) from closed where status = 'cancelled'),
    'handling',  (select jsonb_build_object(
                    'avg', round(avg(handling_h)::numeric, 2),
                    'median', round((percentile_cont(0.5) within group (order by handling_h))::numeric, 2),
                    'n', count(handling_h))
                  from resolved where taken_at is not null),
    'total',     (select jsonb_build_object(
                    'avg', round(avg(total_h)::numeric, 2),
                    'median', round((percentile_cont(0.5) within group (order by total_h))::numeric, 2),
                    'n', count(*))
                  from resolved),
    'rating',    (select jsonb_build_object('avg', round(avg(rating)::numeric, 2), 'n', count(rating)) from resolved),
    'categories', coalesce((select jsonb_agg(c order by c.count desc, c.category) from (
                    select category, count(*) as count from opened group by category) c), '[]'::jsonb),
    'handlers',  coalesce((select jsonb_agg(h order by h.resolved desc, h.avg_handling nulls last) from (
                    select hd.id, hd.full_name, hd.active,
                      count(*) filter (where c.status = 'resolved') as resolved,
                      count(*) filter (where c.status = 'cancelled') as cancelled,
                      round((avg(c.handling_h) filter (where c.status = 'resolved'))::numeric, 2) as avg_handling,
                      round((percentile_cont(0.5) within group (order by c.handling_h)
                             filter (where c.status = 'resolved'))::numeric, 2) as median_handling,
                      round((avg(c.rating))::numeric, 2) as avg_rating,
                      count(c.rating) as ratings
                    from closed c join handlers hd on hd.id = c.closed_handler_id
                    group by hd.id) h), '[]'::jsonb),
    'unassigned_closed', (select count(*) from closed where closed_handler_id is null),
    'min_sample', p_min_sample
  ) into result;

  return result;
end $$;

revoke all on function analytics(date, date, text, int) from public, anon;
grant execute on function analytics(date, date, text, int) to authenticated;
