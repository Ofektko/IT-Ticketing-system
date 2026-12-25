-- Fictional demo data for README screenshots. LOCAL STACK ONLY (run by scripts/demo/screenshots.mjs,
-- which refuses any non-local database). Replaces every ticket in the local database.
-- All names, phones and rooms below are invented.
begin;
set local session_replication_role = replica; -- skip triggers: we set timestamps and teams ourselves

truncate tickets restart identity cascade;

-- The generic seed handlers are replaced by demo names (nothing references them after the truncate).
delete from handlers where full_name like 'Handler %';

insert into handlers (full_name) values ('Ron'), ('Maya'), ('Ido'), ('Shira')
on conflict (full_name) do nothing;

-- Ticket ids continue from the old numbering, as in production.
alter table tickets alter column id restart with 4810;

with h as (select full_name, id from handlers),
-- Closed tickets are timed back from the last working day (Sun-Thu) at 16:00 Israel time, so the
-- working-hours averages look the same whichever day this runs. Open tickets are timed back from now.
workday as (
  select max(t) as t0
  from generate_series(0, 6) as d,
       lateral (select (date_trunc('day', now() at time zone 'Asia/Jerusalem') - make_interval(days => d) + interval '16 hours') as local) as l,
       lateral (select l.local at time zone 'Asia/Jerusalem' as t) as z
  where extract(dow from l.local) between 0 and 4 and t <= now()
),
rows (name, phone, floor, room, category, other, description, urgency, status, opened_h, closed_h, handler, rating, comment) as (values
  -- open: work-stopping, past target (bright red)
  ('Noa Barak',   '050-0000101', '2', 'Meeting room 2', 'no_network',      null, 'No network anywhere in the meeting room, and there is a management meeting in an hour', 'critical', 'in_progress', 50,  null, 'Ron',  null, null),
  -- open: work-stopping, within target (red)
  ('Alon Peretz',   '050-0000102', '3', '305',          'login_issue',     null, 'Can''t log in to the computer, the password is rejected', 'critical', 'new', 0.6, null, null, null, null),
  ('Tamar Sagi',   '050-0000103', '1', 'Reception',          'printer',         null, 'The reception printer does not print at all, so we can''t issue permits', 'critical', 'in_progress', 1.5, null, 'Shira', null, null),
  -- open: routine, past target (orange)
  ('Yoav Raz',    '050-0000104', '2', '214',          'software_install',null, 'Please install PDF editing software', 'normal', 'in_progress', 100, null, 'Ido', null, null),
  ('Liat Chen',    '050-0000105', '1', '118',          'screen',          null, 'The second monitor flickers on and off', 'normal', 'in_progress', 80, null, 'Maya', null, null),
  -- open: routine, fresh
  ('Gil Ashkenazi', '050-0000106', '3', '322',          'phone',           null, 'The extension does not ring on incoming calls', 'normal', 'new', 2, null, null, null, null),
  ('Michal Dagan',   '050-0000107', '2', '207',          'new_user',        null, 'A new employee starts on Sunday and needs a user account and a mailbox', 'high', 'in_progress', 4, null, 'Shira', null, null),
  ('Uri Navon',  '050-0000108', '1', '104',          'workstation_move',null, 'Moving a workstation from room 104 to room 110', 'low', 'new', 3, null, null, null, null),
  ('Hadas Kramer',   '050-0000109', '3', '301',          'scanner',         null, 'The scanner saves empty files', 'normal', 'new', 1, null, null, null, null),
  ('Omer Tal',    '050-0000110', '2', '220',          'other',  'Projector', 'The training room projector does not detect the laptop', 'normal', 'in_progress', 5, null, 'Ron', null, null),
  -- closed in the last 30 days
  ('Shani Mor',    '050-0000111', '1', '112', 'printer',          null, 'The printer keeps jamming', 'normal', 'resolved', 30,  26,  'Shira', 5, 'Fast and professional, thank you!'),
  ('Daniel Lev',   '050-0000112', '2', '201', 'login_issue',      null, 'The account was locked after a password change', 'critical', 'resolved', 170, 168.5, 'Ron', 5, null),
  ('Rotem Alon',  '050-0000113', '3', '310', 'office',           null, 'Outlook closes right after it opens', 'normal', 'resolved', 120, 100, 'Maya', 4, 'Solved, took a little while'),
  ('Aviv Katz',    '050-0000114', '1', '120', 'no_network',       null, 'No network at three workstations in the room', 'critical', 'resolved', 171, 169, 'Ido', 5, 'They arrived within minutes'),
  ('Inbal Shemesh',   '050-0000115', '2', '215', 'software_install', null, 'Install an additional browser', 'low', 'resolved', 200, 150, 'Shira', 4, null),
  ('Yonatan Gal',   '050-0000116', '3', '318', 'screen',           null, 'The monitor does not turn on', 'high', 'resolved', 230, 222, 'Ron', 5, null),
  ('Keren Or',    '050-0000117', '1', '101', 'phone',            null, 'An extension needs to move to another room', 'normal', 'resolved', 260, 240, 'Maya', 3, 'I had to call twice'),
  ('Itay Ben David','050-0000118', '2', '209', 'hardware',         null, 'Mouse and keyboard do not respond', 'normal', 'resolved', 300, 296, 'Ido', 5, null),
  ('Sivan Rosen',  '050-0000119', '3', '303', 'web_access',       null, 'Please open access to a supplier website', 'normal', 'resolved', 340, 310, 'Shira', 4, null),
  ('Nadav Levi',    '050-0000120', '1', '115', 'pc_connect',       null, 'The computer does not start after an update', 'critical', 'resolved', 340, 337, 'Ron', 5, 'You saved my day'),
  ('Mor Adler',   '050-0000121', '2', '204', 'local_admin',      null, 'Temporary local admin rights for an installation', 'normal', 'resolved', 420, 400, 'Maya', null, null),
  ('Asaf Bar',     '050-0000122', '3', '320', 'printer',          null, 'Color prints come out in black and white', 'low', 'resolved', 470, 440, 'Ido', 4, null),
  ('Roni Shalev',   '050-0000123', '1', '108', 'login_issue',      null, 'Not receiving the verification code', 'high', 'resolved', 500, 494, 'Shira', 5, null),
  ('Chen Weiss',     '050-0000124', '2', '218', 'scanner',          null, 'The scanner does not appear on the network', 'normal', 'resolved', 560, 530, 'Ron', 2, 'I waited too long'),
  ('Adi Nahum',   '050-0000125', '3', '307', 'no_network',       null, 'The network keeps disconnecting', 'critical', 'resolved', 509, 505.5, 'Maya', 4, null),
  ('Boaz Klein', '050-0000126', '1', '119', 'office',           null, 'Excel crashes when opening a large file', 'normal', 'resolved', 650, 630, 'Ido', 5, null),
  ('Tal Green',    '050-0000129', '1', '106', 'printer',          null, 'The shared printer is out of toner', 'low', 'resolved', 140, 120, 'Ron', null, null),
  ('Neta Heller',    '050-0000130', '2', '219', 'login_issue',      null, 'The password expired and can''t be reset', 'high', 'resolved', 180, 176, 'Ron', null, null),
  ('Yarden Shapira', '050-0000131', '3', '312', 'hardware',         null, 'A new keyboard for a workstation', 'low', 'resolved', 210, 190, 'Maya', null, null),
  ('Ella Maman',    '050-0000132', '1', '103', 'office',           null, 'Word does not save files', 'normal', 'resolved', 280, 270, 'Maya', null, null),
  ('Tzachi Gabay',   '050-0000133', '2', '206', 'pc_connect',       null, 'The computer is very slow', 'normal', 'resolved', 320, 300, 'Ido', null, null),
  ('Meir Paz',    '050-0000134', '3', '316', 'web_access',       null, 'Access to the supplier portal', 'normal', 'resolved', 360, 340, 'Ido', null, null),
  ('Galit Roth',   '050-0000135', '1', '117', 'scanner',          null, 'Scanning to a shared folder does not work', 'normal', 'resolved', 450, 430, 'Shira', null, null),
  ('Lia Fisher',   '050-0000127', '2', '211', 'workstation_move', null, 'Moving a workstation to floor 3', 'low', 'cancelled', 120, 110, 'Shira', null, null),
  ('Shahar Ezra',   '050-0000128', '3', '315', 'printer',          null, 'The printer does not print', 'normal', 'cancelled', 60, 58, 'Ron', null, null)
),
src as (select rows.*, case when closed_h is null then now() else workday.t0 end as t0 from rows, workday),
ins as (
  insert into tickets (requester_name, requester_phone, floor, room, category, category_other, description,
                       team, urgency, work_stopped, status, cancel_reason, created_at, updated_at,
                       first_response_at, taken_at, resolved_at, closed_at, closed_team, handler_id, closed_handler_id)
  select s.name, s.phone, s.floor, s.room, s.category::ticket_category, s.other, s.description,
         r.team, s.urgency::ticket_urgency, s.urgency = 'critical', s.status::ticket_status,
         case when s.status = 'cancelled' then 'Duplicate of an existing ticket' end,
         s.t0 - make_interval(secs => s.opened_h * 3600),
         s.t0 - make_interval(secs => coalesce(s.closed_h, s.opened_h * 0.5) * 3600),
         case when s.status <> 'new' then s.t0 - make_interval(secs => (s.opened_h - least(0.3, s.opened_h / 4)) * 3600) end,
         case when s.handler is not null then s.t0 - make_interval(secs => (s.opened_h - least(0.3, s.opened_h / 4)) * 3600) end,
         case when s.status = 'resolved' then s.t0 - make_interval(secs => s.closed_h * 3600) end,
         case when s.closed_h is not null then s.t0 - make_interval(secs => s.closed_h * 3600) end,
         case when s.closed_h is not null then r.team end,
         h.id,
         case when s.closed_h is not null then h.id end
  from src s
  join category_routing r on r.category = s.category::ticket_category
  left join h on h.full_name = s.handler
  order by s.t0 - make_interval(secs => s.opened_h * 3600)
  returning id, status, created_at, closed_at, first_response_at, requester_name
)
insert into ticket_status_log (ticket_id, status, started_at, ended_at)
select id, 'new', created_at, coalesce(first_response_at, closed_at) from ins
union all
select id, case when status in ('resolved','cancelled') then 'in_progress'::ticket_status else status end,
       first_response_at, closed_at from ins where first_response_at is not null
union all
select id, status, closed_at, null from ins where closed_at is not null;

-- Ratings (managers only)
with src (phone, rating, comment) as (values
  ('050-0000111', 5, 'Fast and professional, thank you!'), ('050-0000112', 5, null), ('050-0000113', 4, 'Solved, took a little while'),
  ('050-0000114', 5, 'They arrived within minutes'), ('050-0000115', 4, null), ('050-0000116', 5, null),
  ('050-0000117', 3, 'I had to call twice'), ('050-0000118', 5, null), ('050-0000119', 4, null),
  ('050-0000120', 5, 'You saved my day'), ('050-0000122', 4, null), ('050-0000123', 5, null),
  ('050-0000124', 2, 'I waited too long'), ('050-0000125', 4, null), ('050-0000126', 5, null))
insert into ticket_feedback (ticket_id, rating, comment, created_at)
select t.id, s.rating, s.comment, t.closed_at + interval '2 hours'
from src s join tickets t on t.requester_phone = s.phone;

-- A short timeline on the bright-red ticket (shown on the ticket page)
insert into ticket_events (ticket_id, kind, body, is_public, created_at)
select id, e.kind::event_kind, e.body, e.pub, now() - make_interval(secs => e.ago_h * 3600)
from tickets, (values
  ('assign', 'Assigned to Ron', false, 49.7),
  ('note',   'The switch on floor 2 is not responding, checking with the network provider', false, 49.0),
  ('reply',  'We are working on it. Meanwhile you can use the meeting room on floor 1.', true, 48.8)
) as e(kind, body, pub, ago_h)
where requester_phone = '050-0000101';

commit;
