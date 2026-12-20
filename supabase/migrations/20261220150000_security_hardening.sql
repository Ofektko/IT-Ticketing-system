-- Security hardening (defense in depth). No data is changed.
--
-- 1. Least privilege: Supabase's default privileges gave the public `anon` role (and
--    `authenticated`) full table rights on every table created after the init migration.
--    RLS already blocked them, but a grant that is never needed is one mistake away
--    from a leak (and TRUNCATE is not covered by RLS at all). Take them away.
-- 2. Trigger functions are not meant to be called by anyone directly.
-- 3. New objects created later by `postgres` no longer get anon rights automatically.
-- 4. login_failures: per-IP counter for failed staff logins (app-level brute-force guard).

-- 1. Tables
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- Written only by security-definer triggers; staff only read them.
revoke insert, update, delete on ticket_reopens, ticket_status_log from authenticated;
-- Managers update these through the app; rows are never added or deleted from the app.
revoke insert, delete on sla_targets from authenticated;
revoke delete on org_settings from authenticated;

-- 2. Trigger functions
revoke all on function keep_one_manager(), record_reopen(), log_ticket_status() from public, anon, authenticated;

-- 3. Future objects
alter default privileges for role postgres in schema public revoke all on tables    from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke all on functions from anon, public;

-- 4. Failed staff logins (hashed IP only, like submission_log). Server-only: RLS on, no policies.
create table if not exists login_failures (
  id         bigint generated always as identity primary key,
  ip_hash    text not null,
  created_at timestamptz not null default now()
);
create index if not exists login_failures_ip_time on login_failures (ip_hash, created_at);
alter table login_failures enable row level security;
revoke all on login_failures from anon, authenticated;
grant all on login_failures to service_role;
