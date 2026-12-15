-- =============================================================
-- IT Helpdesk – initial schema
-- Public users submit tickets WITHOUT logging in (via the Next.js
-- server, which uses the service-role key). Only active technicians,
-- authenticated through Supabase Auth, can read or change tickets.
-- =============================================================

-- ---------- Enums ----------
create type ticket_status   as enum ('new', 'in_progress', 'waiting', 'resolved', 'closed');
create type ticket_urgency  as enum ('low', 'normal', 'high', 'critical');
create type ticket_category as enum (
  'hardware', 'software', 'network', 'printer',
  'access', 'email', 'phone', 'other'
);
create type event_kind      as enum ('note', 'reply', 'status', 'assign', 'urgency');
create type staff_role      as enum ('admin', 'tech');

-- ---------- Technicians (staff) ----------
-- One row per Supabase Auth user that is allowed into /admin.
-- A logged-in user WITHOUT a row here sees nothing (RLS below).
create table technicians (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null,
  email      text not null unique,
  role       staff_role not null default 'tech',
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Tickets ----------
create table tickets (
  id              bigint generated always as identity (start with 1001) primary key,
  tracking_token  uuid not null unique default gen_random_uuid(), -- secret link for the requester
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  requester_name  text not null check (char_length(requester_name)  between 2 and 100),
  requester_email text          check (requester_email is null or char_length(requester_email) <= 200),
  requester_phone text          check (requester_phone is null or char_length(requester_phone) <= 30),
  department      text          check (department      is null or char_length(department)      <= 100),
  location        text          check (location        is null or char_length(location)        <= 100),

  category        ticket_category not null,
  urgency         ticket_urgency  not null default 'normal',
  subject         text not null check (char_length(subject)     between 3 and 150),
  description     text not null check (char_length(description) between 5 and 5000),
  attachment_path text,

  status          ticket_status not null default 'new',
  assigned_to     uuid references technicians (id) on delete set null,
  first_response_at timestamptz,
  resolved_at     timestamptz,
  source          text not null default 'web'
);

create index tickets_status_idx      on tickets (status);
create index tickets_created_at_idx  on tickets (created_at desc);
create index tickets_assigned_to_idx on tickets (assigned_to);

-- ---------- Ticket timeline (notes, replies, changes) ----------
create table ticket_events (
  id         bigint generated always as identity primary key,
  ticket_id  bigint not null references tickets (id) on delete cascade,
  author_id  uuid references technicians (id) on delete set null,
  kind       event_kind not null,
  body       text not null check (char_length(body) between 1 and 5000),
  is_public  boolean not null default false, -- visible on the requester's tracking page
  created_at timestamptz not null default now()
);

create index ticket_events_ticket_idx on ticket_events (ticket_id, created_at);

-- ---------- Anti-spam log for anonymous submissions ----------
create table submission_log (
  id         bigint generated always as identity primary key,
  ip_hash    text not null,
  created_at timestamptz not null default now()
);
create index submission_log_ip_idx on submission_log (ip_hash, created_at desc);

-- ---------- Triggers ----------
create or replace function set_ticket_timestamps()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status in ('resolved', 'closed') and old.status not in ('resolved', 'closed') then
    new.resolved_at := now();
  elsif new.status not in ('resolved', 'closed') then
    new.resolved_at := null;
  end if;
  if new.first_response_at is null and new.status <> 'new' then
    new.first_response_at := now();
  end if;
  return new;
end $$;

create trigger tickets_set_timestamps
  before update on tickets
  for each row execute function set_ticket_timestamps();

-- ---------- Helper: is the caller an active technician? ----------
create or replace function is_staff()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from technicians where id = auth.uid() and active
  );
$$;

-- ---------- Row Level Security ----------
alter table technicians    enable row level security;
alter table tickets        enable row level security;
alter table ticket_events  enable row level security;
alter table submission_log enable row level security; -- no policies: service role only

-- No policy for "anon" anywhere: anonymous access goes ONLY through the server.
create policy "staff read technicians" on technicians
  for select to authenticated using (is_staff());

create policy "staff read tickets" on tickets
  for select to authenticated using (is_staff());

create policy "staff update tickets" on tickets
  for update to authenticated using (is_staff()) with check (is_staff());

create policy "staff read events" on ticket_events
  for select to authenticated using (is_staff());

create policy "staff add events" on ticket_events
  for insert to authenticated with check (is_staff() and author_id = auth.uid());

-- ---------- Dashboard stats (one round-trip) ----------
create or replace function ticket_stats()
returns json
language sql stable security invoker as $$
  select json_build_object(
    'open',          count(*) filter (where status not in ('resolved', 'closed')),
    'new',           count(*) filter (where status = 'new'),
    'critical_open', count(*) filter (where urgency = 'critical' and status not in ('resolved', 'closed')),
    'today',         count(*) filter (where created_at >= date_trunc('day', now())),
    'resolved_7d',   count(*) filter (where resolved_at >= now() - interval '7 days'),
    'avg_resolve_hours',
      round(extract(epoch from avg(resolved_at - created_at)
            filter (where resolved_at >= now() - interval '30 days')) / 3600.0, 1)
  )
  from tickets;  -- RLS applies (security invoker): non-staff get zeros
$$;

-- ---------- Private storage bucket for screenshots ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 5242880,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'])
on conflict (id) do nothing;

create policy "staff read attachments" on storage.objects
  for select to authenticated using (bucket_id = 'attachments' and public.is_staff());
