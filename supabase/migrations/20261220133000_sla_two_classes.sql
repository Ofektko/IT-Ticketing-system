-- SLA targets: two classes only (owner's decision) – a work-stopping (critical) ticket, and a routine one
-- (every other urgency). The "normal" row holds the routine target; the high/low rows are dropped.
delete from sla_targets where urgency not in ('critical', 'normal');
alter table sla_targets add constraint sla_targets_two_classes check (urgency in ('critical', 'normal'));

create or replace function sla_target(p_urgency ticket_urgency)
returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select hours from sla_targets
     where urgency = case when p_urgency = 'critical' then 'critical' else 'normal' end::ticket_urgency),
    case when p_urgency = 'critical' then 4 else 16 end)
$$;

-- SLA compliance of tickets resolved in the range, split into critical / routine.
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
    select case when t.urgency = 'critical' then 'critical' else 'routine' end as class,
      sla_hours(t.id, t.created_at, t.closed_at) as total_h, sla_target(t.urgency) as target
    from tickets t
    where t.status = 'resolved' and t.closed_at >= t0 and t.closed_at < t1
      and (p_team is null or t.closed_team = p_team)
  ),
  m as (select *, total_h <= target as met from r where total_h is not null)
  select jsonb_build_object(
    'n',   (select count(*) from m),
    'met', (select count(*) from m where met),
    'by_class', (select jsonb_agg(c order by c.class) from (
        select k.class, sla_target(k.u) as target,
          count(m.class) as n, count(m.class) filter (where m.met) as met
        from (values ('critical', 'critical'::ticket_urgency), ('routine', 'normal'::ticket_urgency)) k(class, u)
        left join m on m.class = k.class
        group by k.class, k.u) c)
  ) into result;
  return result;
end $$;
