-- Successful / skipped e-mail sends are logged too (kind "email" stays for failures).
alter type event_kind add value if not exists 'email_sent';

-- Reopen tracking: a snapshot of how a ticket was closed, taken at the moment it is
-- reopened (the closing trigger clears closed_team / closed_handler_id on reopen).
create table ticket_reopens (
  id                  bigint generated always as identity primary key,
  ticket_id           bigint not null references tickets (id) on delete cascade,
  reopened_at         timestamptz not null default now(),
  reopened_by         uuid references technicians (id) on delete set null, -- null = requester
  prev_status         ticket_status not null,
  closed_at           timestamptz,
  closed_team         text,
  closed_handler_id   bigint references handlers (id) on delete set null,
  closed_handler_name text,           -- kept even if the handler is later deleted
  message             text check (message is null or char_length(message) <= 5000)
);
create index ticket_reopens_at_idx on ticket_reopens (reopened_at);
create index ticket_reopens_ticket_idx on ticket_reopens (ticket_id);

alter table ticket_reopens enable row level security;
create policy "managers read reopens" on ticket_reopens for select to authenticated using (is_manager());

create or replace function record_reopen()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status in ('resolved', 'cancelled') and new.status not in ('resolved', 'cancelled') then
    insert into ticket_reopens (ticket_id, reopened_by, prev_status, closed_at, closed_team,
                                closed_handler_id, closed_handler_name)
    values (old.id, auth.uid(), old.status, old.closed_at, old.closed_team, old.closed_handler_id,
            (select full_name from handlers where id = old.closed_handler_id));
  end if;
  return null;
end $$;

create trigger tickets_record_reopen
  after update of status on tickets
  for each row execute function record_reopen();

-- Analytics: + reopens that happened in the range (attributed to the team / handler that
-- closed the ticket), a per-handler "reopened" count, and the full list for investigation.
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
          f.rating,
          (select count(*) from ticket_reopens r2 where r2.ticket_id = r.ticket_id) as times_reopened
        from reopens r
        join tickets t on t.id = r.ticket_id
        left join handlers hd on hd.id = r.closed_handler_id
        left join handlers ch on ch.id = t.handler_id
        left join technicians tech on tech.id = r.reopened_by
        left join ticket_feedback f on f.ticket_id = r.ticket_id
        order by r.reopened_at desc
        limit 200) l), '[]'::jsonb)
    ),
    'min_sample', p_min_sample
  ) into result;

  return result;
end $$;
