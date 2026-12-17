-- SLA (business hours) + automatic "critical" classification.
-- SLA clock: Sunday–Thursday 09:00–17:00 Israel time. Time while the ticket waits for the
-- customer (status "waiting") does not count. Holidays are not excluded.

-- ---------- status history: one row per period a ticket spent in a status ----------
create table ticket_status_log (
  id         bigint generated always as identity primary key,
  ticket_id  bigint not null references tickets (id) on delete cascade,
  status     ticket_status not null,
  started_at timestamptz not null default now(),
  ended_at   timestamptz
);
create index ticket_status_log_ticket_idx on ticket_status_log (ticket_id, started_at);
alter table ticket_status_log enable row level security;
create policy "staff read status log" on ticket_status_log for select to authenticated using (is_staff());

create or replace function log_ticket_status()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    update ticket_status_log set ended_at = now() where ticket_id = new.id and ended_at is null;
  end if;
  insert into ticket_status_log (ticket_id, status, started_at)
  values (new.id, new.status, case when tg_op = 'INSERT' then new.created_at else now() end);
  return null;
end $$;

create trigger tickets_log_status_insert after insert on tickets
  for each row execute function log_ticket_status();
create trigger tickets_log_status_update after update of status on tickets
  for each row when (old.status is distinct from new.status) execute function log_ticket_status();

-- Backfill existing tickets (no past "waiting" periods are known for them).
insert into ticket_status_log (ticket_id, status, started_at, ended_at)
select id, 'new', created_at, coalesce(taken_at, closed_at) from tickets
union all
select id, case when status = 'waiting' then 'waiting'::ticket_status else 'in_progress' end, taken_at, closed_at
  from tickets where taken_at is not null
union all
select id, status, closed_at, null from tickets where status in ('resolved', 'cancelled');

-- ---------- business hours between two moments ----------
create or replace function business_hours(p_from timestamptz, p_to timestamptz)
returns numeric
language sql immutable parallel safe set search_path = public as $$
  select case
    when p_from is null or p_to is null then null
    when p_to <= p_from then 0
    else coalesce((
      select sum(extract(epoch from (least(p_to, day_end) - greatest(p_from, day_start))))
      from (
        select ((g.d::date + time '09:00') at time zone 'Asia/Jerusalem') as day_start,
               ((g.d::date + time '17:00') at time zone 'Asia/Jerusalem') as day_end
        from generate_series((p_from at time zone 'Asia/Jerusalem')::date::timestamp,
                             (p_to at time zone 'Asia/Jerusalem')::date::timestamp, interval '1 day') g(d)
        where extract(dow from g.d) between 0 and 4   -- Sunday (0) … Thursday (4)
      ) days
      where least(p_to, day_end) > greatest(p_from, day_start)
    ), 0) / 3600.0
  end
$$;

-- SLA hours of a ticket between two moments: business hours minus time spent waiting for the customer.
create or replace function sla_hours(p_ticket bigint, p_from timestamptz, p_to timestamptz)
returns numeric
language sql stable security definer set search_path = public as $$
  select case when p_from is null or p_to is null then null else
    greatest(0, business_hours(p_from, p_to) - coalesce((
      select sum(business_hours(greatest(s.started_at, p_from), least(coalesce(s.ended_at, now()), p_to)))
      from ticket_status_log s
      where s.ticket_id = p_ticket and s.status = 'waiting'
        and s.started_at < p_to and coalesce(s.ended_at, now()) > p_from), 0))
  end
$$;

-- Computed columns (usable in API selects and filters): SLA age of an open ticket and "overdue".
-- Overdue = open for more than 2 working days (16 SLA hours) and not waiting for the customer.
create or replace function sla_age(t tickets)
returns numeric
language sql stable set search_path = public as $$
  select round(sla_hours(t.id, t.created_at, coalesce(t.closed_at, now())), 1)
$$;
create or replace function overdue(t tickets)
returns boolean
language sql stable set search_path = public as $$
  select t.status in ('new', 'in_progress') and sla_hours(t.id, t.created_at, now()) > 16
$$;

-- ---------- critical: work-stopping tickets and reopened tickets ----------
alter table tickets add column work_stopped boolean not null default false;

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
    -- a reopened ticket is critical: the problem was not solved the first time
    if old.status in ('resolved', 'cancelled') and new.status not in ('resolved', 'cancelled') then
      new.urgency := 'critical';
    end if;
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

-- ---------- dashboard tiles ----------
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
      round(avg(sla_hours(id, taken_at, closed_at)) filter (where status = 'resolved' and closed_at >= now() - interval '30 days'), 1)
  )
  from tickets t
  where p_team is null or team = p_team;  -- RLS applies: non-staff get zeros
$$;

revoke all on function business_hours(timestamptz, timestamptz), sla_hours(bigint, timestamptz, timestamptz),
  sla_age(tickets), overdue(tickets) from public, anon;
grant execute on function business_hours(timestamptz, timestamptz), sla_hours(bigint, timestamptz, timestamptz),
  sla_age(tickets), overdue(tickets) to authenticated;

-- ---------- analytics: times in SLA hours ----------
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
      sla_hours(t.id, t.taken_at, t.closed_at)   as handling_h,
      sla_hours(t.id, t.created_at, t.closed_at) as total_h,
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
      sla_hours(t.id, t.taken_at, t.closed_at)   as handling_h,
      sla_hours(t.id, t.created_at, t.closed_at) as total_h,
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
