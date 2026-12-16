-- Free-plan housekeeping.
-- usage_stats(): how much of the database / file-storage quota is used (managers only).
create or replace function usage_stats()
returns table (db_bytes bigint, storage_bytes bigint, files bigint, tickets bigint)
language sql stable security definer set search_path = public, storage as $$
  select
    pg_database_size(current_database()),
    coalesce((select sum((metadata->>'size')::bigint) from storage.objects where bucket_id = 'attachments'), 0),
    (select count(*) from storage.objects where bucket_id = 'attachments'),
    (select count(*) from tickets)
  where is_manager();
$$;
revoke all on function usage_stats() from public, anon;
grant execute on function usage_stats() to authenticated;

-- Closed tickets whose attachment may be purged (used by the daily maintenance job).
create index tickets_attachment_cleanup_idx on tickets (closed_at) where attachment_path is not null;
