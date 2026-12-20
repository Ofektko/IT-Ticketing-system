-- Daily self-check used by the maintenance cron. Only the server (service role) may call it.
create or replace function system_health()
returns jsonb language sql stable security definer set search_path = public, storage as $$
  select jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'storage_bytes', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects),
    'email_failures_24h', (select count(*) from ticket_events where kind = 'email' and created_at > now() - interval '24 hours'),
    'overdue_open', (select count(*) from tickets t where t.status in ('new', 'in_progress') and sla_hours(t.id, t.created_at, now()) > 16),
    'new_unassigned_24h', (select count(*) from tickets where status = 'new' and handler_id is null and created_at < now() - interval '24 hours')
  )
$$;
revoke all on function system_health() from public, anon, authenticated;
grant execute on function system_health() to service_role;
