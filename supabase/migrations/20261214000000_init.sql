-- =============================================================
-- IT Helpdesk – schema
-- Employees submit tickets WITHOUT logging in (via the Next.js server,
-- which uses the secret key). Only active technicians, authenticated
-- through Supabase Auth, can read or change tickets.
-- =============================================================

-- ---------- Enums ----------
create type ticket_status   as enum ('new', 'in_progress', 'waiting', 'resolved', 'cancelled');
create type ticket_urgency  as enum ('low', 'normal', 'high', 'critical');
-- Mirrors the organization's request form (labels live in src/lib/constants.ts)
create type ticket_category as enum (
  'pc_connect', 'login_issue', 'screen', 'web_access', 'pc_install',
  'software_install', 'phone', 'scanner', 'printer', 'new_user',
  'workstation_move', 'hardware', 'office', 'local_admin', 'other'
);
create type event_kind as enum (
  'note',      -- internal note
  'reply',     -- message to the requester
  'status', 'assign', 'urgency',
  'transfer',  -- moved to another team (note is mandatory)
  'cancel',    -- cancelled (reason is mandatory, sent to requester)
  'reopen',    -- requester reopened the ticket
  'email'      -- e-mail delivery problems
);
-- manager: sees requester ratings/feedback and (later) the analytics dashboard.
create type staff_role as enum ('manager', 'tech');

-- ---------- Teams & automatic routing ----------
create table teams (
  slug         text primary key,               -- 'bolt', 'cliff'
  name         text not null,
  notify_email text                            -- comma-separated; gets "new ticket" e-mails
);

-- Which team receives each request type. Change routing with an UPDATE, no deploy needed.
create table category_routing (
  category ticket_category primary key,
  team     text not null references teams (slug) on update cascade
);

insert into teams (slug, name) values ('bolt', 'Bolt'), ('cliff', 'Cliff');

insert into category_routing (category, team) values
  ('pc_connect',       'bolt'),
  ('login_issue',      'bolt'),
  ('screen',           'bolt'),
  ('workstation_move', 'bolt'),
  ('hardware',         'bolt'),
  ('pc_install',       'cliff'),
  ('web_access',       'cliff'),
  ('software_install', 'cliff'),
  ('phone',            'cliff'),
  ('scanner',          'cliff'),
  ('printer',          'cliff'),
  ('new_user',         'cliff'),
  ('office',           'cliff'),
  ('local_admin',      'cliff'),
  ('other',            'cliff');

-- ---------- Staff (technicians and managers) ----------
-- One row per Supabase Auth user allowed into /admin.
-- A logged-in user WITHOUT a row here sees nothing (RLS below).
create table technicians (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null,
  email      text not null unique,
  team       text references teams (slug) on update cascade,  -- managers may have no team
  role       staff_role not null default 'tech',
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  constraint tech_needs_team check (role = 'manager' or team is not null)
);

-- ---------- Tickets ----------
create table tickets (
  id              bigint generated always as identity (start with 1001) primary key,
  tracking_token  uuid not null unique default gen_random_uuid(), -- secret link for the requester
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  -- Requester fields: the fields of the organization's request form.
  requester_name  text not null check (char_length(requester_name)  between 2 and 100),
  requester_email text          check (requester_email is null or char_length(requester_email) <= 200),
  requester_phone text not null check (char_length(requester_phone) between 3 and 30),
  floor           text not null check (char_length(floor) between 1 and 20),
  room            text not null check (char_length(room)  between 1 and 100),
  category        ticket_category not null,
  category_other  text check (category_other is null or char_length(category_other) <= 100),
  description     text not null check (char_length(description) between 5 and 5000),
  attachment_path text,
  constraint other_needs_text check (category <> 'other' or category_other is not null),

  -- Handling (technicians only)
  team            text not null references teams (slug) on update cascade,
  assigned_to     uuid references technicians (id) on delete set null,
  urgency         ticket_urgency not null default 'normal',
  status          ticket_status  not null default 'new',
  cancel_reason   text check (cancel_reason is null or char_length(cancel_reason) <= 2000),
  constraint cancel_needs_reason check (status <> 'cancelled' or cancel_reason is not null),
  first_response_at timestamptz,
  resolved_at     timestamptz,     -- set when status becomes 'resolved'
  closed_at       timestamptz,     -- set when resolved OR cancelled


  source          text not null default 'web'
);

create index tickets_status_idx      on tickets (status);
create index tickets_team_status_idx on tickets (team, status);
create index tickets_created_at_idx  on tickets (created_at desc);
create index tickets_assigned_to_idx on tickets (assigned_to);

-- ---------- Ticket timeline ----------
create table ticket_events (
  id         bigint generated always as identity primary key,
  ticket_id  bigint not null references tickets (id) on delete cascade,
  author_id  uuid references technicians (id) on delete set null, -- null = requester / system
  kind       event_kind not null,
  body       text not null check (char_length(body) between 1 and 5000),
  is_public  boolean not null default false, -- shown on the requester's tracking page
  created_at timestamptz not null default now()
);
create index ticket_events_ticket_idx on ticket_events (ticket_id, created_at);

-- ---------- Requester feedback (MANAGERS ONLY) ----------
-- Kept in its own table so RLS can hide it completely from technicians.
create table ticket_feedback (
  ticket_id  bigint primary key references tickets (id) on delete cascade,
  rating     smallint not null check (rating between 1 and 5),
  comment    text check (comment is null or char_length(comment) <= 2000),
  created_at timestamptz not null default now()
);

-- ---------- Anti-spam log for anonymous submissions ----------
create table submission_log (
  id         bigint generated always as identity primary key,
  ip_hash    text not null,
  created_at timestamptz not null default now()
);
create index submission_log_ip_idx on submission_log (ip_hash, created_at desc);

-- ---------- Triggers ----------
-- Route new tickets to a team by request type.
create or replace function route_ticket()
returns trigger language plpgsql as $$
begin
  if new.team is null then
    select team into new.team from category_routing where category = new.category;
  end if;
  if new.team is null then
    select slug into new.team from teams order by slug limit 1; -- safety net
  end if;
  return new;
end $$;

create trigger tickets_route
  before insert on tickets
  for each row execute function route_ticket();

-- Keep lifecycle timestamps correct whatever client changes a ticket.
create or replace function set_ticket_timestamps()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    new.resolved_at := case when new.status = 'resolved' then now() end;
    new.closed_at   := case when new.status in ('resolved', 'cancelled') then now() end;
    if new.status <> 'cancelled' then new.cancel_reason := null; end if;
  end if;
  if new.first_response_at is null and new.status <> 'new' then
    new.first_response_at := now();
  end if;
  return new;
end $$;

create trigger tickets_set_timestamps
  before update on tickets
  for each row execute function set_ticket_timestamps();

-- Any new timeline entry counts as an update to the ticket ("last updated").
create or replace function touch_ticket()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update tickets set updated_at = now() where id = new.ticket_id;
  return new;
end $$;

create trigger ticket_events_touch
  after insert on ticket_events
  for each row execute function touch_ticket();

-- ---------- Helper: is the caller an active technician? ----------
create or replace function is_staff()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from technicians where id = auth.uid() and active);
$$;

create or replace function is_manager()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from technicians where id = auth.uid() and active and role = 'manager');
$$;

-- ---------- Row Level Security ----------
alter table teams            enable row level security;
alter table category_routing enable row level security;
alter table technicians      enable row level security;
alter table tickets          enable row level security;
alter table ticket_events    enable row level security;
alter table ticket_feedback  enable row level security;
alter table submission_log   enable row level security; -- no policies: server only

-- No policy for "anon" anywhere: anonymous access goes ONLY through the server.
create policy "staff read teams"    on teams            for select to authenticated using (is_staff());
create policy "staff read routing"  on category_routing for select to authenticated using (is_staff());
create policy "staff read technicians" on technicians   for select to authenticated using (is_staff());

create policy "staff read tickets" on tickets
  for select to authenticated using (is_staff());
create policy "staff update tickets" on tickets
  for update to authenticated using (is_staff()) with check (is_staff());

create policy "staff read events" on ticket_events
  for select to authenticated using (is_staff());
create policy "staff add events" on ticket_events
  for insert to authenticated with check (is_staff() and author_id = auth.uid());

-- Ratings: managers only. Technicians get zero rows even through the API.
create policy "managers read feedback" on ticket_feedback
  for select to authenticated using (is_manager());

-- ---------- Dashboard stats (one round-trip, optionally per team) ----------
create or replace function ticket_stats(p_team text default null)
returns json
language sql stable security invoker as $$
  select json_build_object(
    'open',          count(*) filter (where status in ('new', 'in_progress', 'waiting')),
    'new',           count(*) filter (where status = 'new'),
    'critical_open', count(*) filter (where urgency = 'critical' and status in ('new', 'in_progress', 'waiting')),
    'today',         count(*) filter (where created_at >= date_trunc('day', now())),
    'resolved_7d',   count(*) filter (where resolved_at >= now() - interval '7 days'),
    'avg_resolve_hours',
      round(extract(epoch from avg(resolved_at - created_at)
            filter (where resolved_at >= now() - interval '30 days')) / 3600.0, 1)
  )
  from tickets
  where p_team is null or team = p_team;  -- RLS applies: non-staff get zeros
$$;

-- Average rating (30 days). RLS on ticket_feedback ⇒ null for anyone but managers.
create or replace function feedback_stats(p_team text default null)
returns json
language sql stable security invoker as $$
  select json_build_object('avg_rating', round(avg(f.rating), 1), 'count', count(*))
  from ticket_feedback f
  join tickets t on t.id = f.ticket_id
  where f.created_at >= now() - interval '30 days'
    and (p_team is null or t.team = p_team);
$$;

-- ---------- Private storage bucket for attachments ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 5242880,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'])
on conflict (id) do nothing;

create policy "staff read attachments" on storage.objects
  for select to authenticated using (bucket_id = 'attachments' and public.is_staff());

-- ---------- Explicit privileges (least privilege; don't rely on platform defaults) ----------
-- anon: nothing at all. All anonymous flows go through the server (service_role).
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, public;

grant select on teams, category_routing, technicians, tickets, ticket_events, ticket_feedback to authenticated;
grant update on tickets to authenticated;
grant insert on ticket_events to authenticated;
grant execute on function is_staff(), is_manager(), ticket_stats(text), feedback_stats(text) to authenticated;

grant all on all tables    in schema public to service_role;
grant all on all functions in schema public to service_role;
