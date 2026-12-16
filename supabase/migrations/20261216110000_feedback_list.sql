-- Analytics: + every rating given in the range, with its free-text feedback (managers only).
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
  resolved as (select * from closed where status = 'resolved'),
  reopens as (
    select r.* from ticket_reopens r
    where r.reopened_at >= t0 and r.reopened_at < t1 and (p_team is null or r.closed_team = p_team)
  ),
  per_handler as (
    select hid as id,
      count(*) filter (where src = 'c' and status = 'resolved') as resolved,
      count(*) filter (where src = 'c' and status = 'cancelled') as cancelled,
      count(*) filter (where src = 'r') as reopened,
      avg(handling_h) filter (where src = 'c' and status = 'resolved') as avg_h,
      percentile_cont(0.5) within group (order by handling_h)
        filter (where src = 'c' and status = 'resolved') as med_h,
      avg(rating) filter (where src = 'c') as avg_rating,
      count(rating) filter (where src = 'c') as ratings
    from (
      select 'c' as src, closed_handler_id as hid, status::text as status, handling_h, rating from closed
      union all
      select 'r', closed_handler_id, null, null, null from reopens
    ) x
    where hid is not null
    group by hid
  )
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
                    select hd.id, hd.full_name, hd.active, p.resolved, p.cancelled, p.reopened,
                      round(p.avg_h::numeric, 2) as avg_handling,
                      round(p.med_h::numeric, 2) as median_handling,
                      round(p.avg_rating::numeric, 2) as avg_rating,
                      p.ratings
                    from per_handler p join handlers hd on hd.id = p.id) h), '[]'::jsonb),
    'unassigned_closed', (select count(*) from closed where closed_handler_id is null),
    'reopens', jsonb_build_object(
      'count',        (select count(*) from reopens),
      'by_requester', (select count(*) from reopens where reopened_by is null),
      'tickets',      (select count(distinct ticket_id) from reopens),
      'list', coalesce((select jsonb_agg(l order by l.reopened_at desc) from (
        select r.id, r.ticket_id, r.reopened_at, r.prev_status, r.closed_at, r.closed_team,
          coalesce(hd.full_name, r.closed_handler_name) as closed_handler,
          r.reopened_by is null as by_requester,
          tech.full_name as reopened_by_name,
          r.message,
          extract(epoch from (r.reopened_at - r.closed_at)) / 3600.0 as after_h,
          t.category, t.category_other, t.requester_name, t.status as current_status,
          ch.full_name as current_handler,
          r.prev_rating as rating, r.prev_feedback,
          (select count(*) from ticket_reopens r2 where r2.ticket_id = r.ticket_id) as times_reopened
        from reopens r
        join tickets t on t.id = r.ticket_id
        left join handlers hd on hd.id = r.closed_handler_id
        left join handlers ch on ch.id = t.handler_id
        left join technicians tech on tech.id = r.reopened_by
        order by r.reopened_at desc
        limit 200) l), '[]'::jsonb)
    ),
    'feedback', coalesce((select jsonb_agg(x order by x.created_at desc) from (
        select f.ticket_id, f.rating, f.comment, f.created_at,
          t.category, t.category_other, t.requester_name, t.status, t.closed_team,
          coalesce(hc.full_name, hh.full_name) as handler
        from ticket_feedback f
        join tickets t on t.id = f.ticket_id
        left join handlers hc on hc.id = t.closed_handler_id
        left join handlers hh on hh.id = t.handler_id
        where f.created_at >= t0 and f.created_at < t1
          and (p_team is null or coalesce(t.closed_team, t.team) = p_team)
        order by f.created_at desc
        limit 500) x), '[]'::jsonb),
    'min_sample', p_min_sample
  ) into result;

  return result;
end $$;
