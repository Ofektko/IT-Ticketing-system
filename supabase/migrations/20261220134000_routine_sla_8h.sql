-- Owner's decision: the routine SLA target is 8 working hours (one working day), not 16.
update sla_targets set hours = 8, updated_at = now() where urgency = 'normal' and hours = 16;

-- Fallback if a row is ever missing follows the new default.
create or replace function sla_target(p_urgency ticket_urgency)
returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select hours from sla_targets
     where urgency = case when p_urgency = 'critical' then 'critical' else 'normal' end::ticket_urgency),
    case when p_urgency = 'critical' then 4 else 8 end)
$$;
