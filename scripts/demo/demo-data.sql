-- Fictional demo data for README screenshots. LOCAL STACK ONLY (run by scripts/demo/screenshots.mjs,
-- which refuses any non-local database). Replaces every ticket in the local database.
-- All names, phones and rooms below are invented.
begin;
set local session_replication_role = replica; -- skip triggers: we set timestamps and teams ourselves

truncate tickets restart identity cascade;

-- The generic seed handlers are replaced by demo names (nothing references them after the truncate).
delete from handlers where full_name like 'Handler %';

insert into handlers (full_name) values ('רון'), ('מאיה'), ('עידו'), ('שירה')
on conflict (full_name) do nothing;

-- Ticket ids continue from the old numbering, as in production.
alter table tickets alter column id restart with 4810;

with h as (select full_name, id from handlers),
src (name, phone, floor, room, category, other, description, urgency, status, opened_h, closed_h, handler, rating, comment) as (values
  -- open: work-stopping, past target (bright red)
  ('נועה ברק',   '050-0000101', '2', 'חדר ישיבות 2', 'no_network',      null, 'אין רשת בכל חדר הישיבות, יש ישיבת הנהלה בעוד שעה', 'critical', 'in_progress', 50,  null, 'רון',  null, null),
  -- open: work-stopping, within target (red)
  ('אלון פרץ',   '050-0000102', '3', '305',          'login_issue',     null, 'לא מצליח להתחבר למחשב, הסיסמה נדחית', 'critical', 'new', 0.6, null, null, null, null),
  ('תמר שגיא',   '050-0000103', '1', 'קבלה',          'printer',         null, 'מדפסת הקבלה לא מדפיסה בכלל, לא ניתן להנפיק אישורים', 'critical', 'in_progress', 1.5, null, 'שירה', null, null),
  -- open: routine, past target (orange)
  ('יואב רז',    '050-0000104', '2', '214',          'software_install',null, 'בקשה להתקנת תוכנת עריכת PDF', 'normal', 'in_progress', 100, null, 'עידו', null, null),
  ('ליאת חן',    '050-0000105', '1', '118',          'screen',          null, 'המסך השני מהבהב לסירוגין', 'normal', 'in_progress', 80, null, 'מאיה', null, null),
  -- open: routine, fresh
  ('גיל אשכנזי', '050-0000106', '3', '322',          'phone',           null, 'השלוחה לא מצלצלת בשיחות נכנסות', 'normal', 'new', 2, null, null, null, null),
  ('מיכל דגן',   '050-0000107', '2', '207',          'new_user',        null, 'עובדת חדשה מתחילה ביום ראשון, צריך משתמש ותיבת דואר', 'high', 'in_progress', 4, null, 'שירה', null, null),
  ('אורי נבון',  '050-0000108', '1', '104',          'workstation_move',null, 'מעבר עמדה מחדר 104 לחדר 110', 'low', 'new', 3, null, null, null, null),
  ('הדס קרמר',   '050-0000109', '3', '301',          'scanner',         null, 'הסורק שומר קבצים ריקים', 'normal', 'new', 1, null, null, null, null),
  ('עומר טל',    '050-0000110', '2', '220',          'other',  'מקרן', 'המקרן בחדר ההדרכה לא מזהה את המחשב הנייד', 'normal', 'in_progress', 5, null, 'רון', null, null),
  -- closed in the last 30 days
  ('שני מור',    '050-0000111', '1', '112', 'printer',          null, 'תקיעת נייר חוזרת במדפסת', 'normal', 'resolved', 30,  26,  'שירה', 5, 'מהיר ומקצועי, תודה!'),
  ('דניאל לב',   '050-0000112', '2', '201', 'login_issue',      null, 'החשבון ננעל אחרי החלפת סיסמה', 'critical', 'resolved', 98, 97, 'רון', 5, null),
  ('רותם אלון',  '050-0000113', '3', '310', 'office',           null, 'Outlook נסגר מיד אחרי הפתיחה', 'normal', 'resolved', 120, 100, 'מאיה', 4, 'נפתר, לקח קצת זמן'),
  ('אביב כץ',    '050-0000114', '1', '120', 'no_network',       null, 'אין רשת בשלוש עמדות בחדר', 'critical', 'resolved', 150, 147, 'עידו', 5, 'הגיעו תוך דקות'),
  ('ענבל שמש',   '050-0000115', '2', '215', 'software_install', null, 'התקנת דפדפן נוסף', 'low', 'resolved', 200, 150, 'שירה', 4, null),
  ('יונתן גל',   '050-0000116', '3', '318', 'screen',           null, 'מסך לא נדלק', 'high', 'resolved', 230, 222, 'רון', 5, null),
  ('קרן אור',    '050-0000117', '1', '101', 'phone',            null, 'צריך להעביר שלוחה לחדר אחר', 'normal', 'resolved', 260, 240, 'מאיה', 3, 'היה צריך להתקשר פעמיים'),
  ('איתי בן דוד','050-0000118', '2', '209', 'hardware',         null, 'עכבר ומקלדת לא מגיבים', 'normal', 'resolved', 300, 296, 'עידו', 5, null),
  ('סיון רוזן',  '050-0000119', '3', '303', 'web_access',       null, 'בקשה לפתיחת גישה לאתר ספק', 'normal', 'resolved', 340, 310, 'שירה', 4, null),
  ('נדב לוי',    '050-0000120', '1', '115', 'pc_connect',       null, 'המחשב לא עולה אחרי עדכון', 'critical', 'resolved', 380, 376, 'רון', 5, 'הצילו לי את היום'),
  ('מור אדלר',   '050-0000121', '2', '204', 'local_admin',      null, 'הרשאת מנהל מקומי זמנית להתקנה', 'normal', 'resolved', 420, 400, 'מאיה', null, null),
  ('אסף בר',     '050-0000122', '3', '320', 'printer',          null, 'הדפסה בצבע יוצאת בשחור לבן', 'low', 'resolved', 470, 440, 'עידו', 4, null),
  ('רוני שלו',   '050-0000123', '1', '108', 'login_issue',      null, 'לא מקבל קוד אימות', 'high', 'resolved', 500, 494, 'שירה', 5, null),
  ('חן ויס',     '050-0000124', '2', '218', 'scanner',          null, 'סורק לא מופיע ברשת', 'normal', 'resolved', 560, 530, 'רון', 2, 'חיכיתי יותר מדי'),
  ('עדי נחום',   '050-0000125', '3', '307', 'no_network',       null, 'ניתוקים חוזרים מהרשת', 'critical', 'resolved', 600, 594, 'מאיה', 4, null),
  ('בועז קליין', '050-0000126', '1', '119', 'office',           null, 'Excel קורס בפתיחת קובץ גדול', 'normal', 'resolved', 650, 630, 'עידו', 5, null),
  ('טל גרין',    '050-0000129', '1', '106', 'printer',          null, 'טונר נגמר במדפסת המשותפת', 'low', 'resolved', 140, 120, 'רון', null, null),
  ('נטע הלר',    '050-0000130', '2', '219', 'login_issue',      null, 'סיסמה פגה ולא ניתן לאפס', 'high', 'resolved', 180, 176, 'רון', null, null),
  ('ירדן שפירא', '050-0000131', '3', '312', 'hardware',         null, 'מקלדת חדשה לעמדה', 'low', 'resolved', 210, 190, 'מאיה', null, null),
  ('אלה ממן',    '050-0000132', '1', '103', 'office',           null, 'Word לא שומר קבצים', 'normal', 'resolved', 280, 270, 'מאיה', null, null),
  ('צחי גבאי',   '050-0000133', '2', '206', 'pc_connect',       null, 'המחשב מאוד איטי', 'normal', 'resolved', 320, 300, 'עידו', null, null),
  ('מאיר פז',    '050-0000134', '3', '316', 'web_access',       null, 'גישה לפורטל ספקים', 'normal', 'resolved', 360, 340, 'עידו', null, null),
  ('גלית רוט',   '050-0000135', '1', '117', 'scanner',          null, 'סריקה לתיקייה משותפת לא עובדת', 'normal', 'resolved', 450, 430, 'שירה', null, null),
  ('ליה פישר',   '050-0000127', '2', '211', 'workstation_move', null, 'העברת עמדה לקומה 3', 'low', 'cancelled', 120, 110, 'שירה', null, null),
  ('שחר עזרא',   '050-0000128', '3', '315', 'printer',          null, 'המדפסת לא מדפיסה', 'normal', 'cancelled', 60, 58, 'רון', null, null)
),
ins as (
  insert into tickets (requester_name, requester_phone, floor, room, category, category_other, description,
                       team, urgency, work_stopped, status, cancel_reason, created_at, updated_at,
                       first_response_at, taken_at, resolved_at, closed_at, closed_team, handler_id, closed_handler_id)
  select s.name, s.phone, s.floor, s.room, s.category::ticket_category, s.other, s.description,
         r.team, s.urgency::ticket_urgency, s.urgency = 'critical', s.status::ticket_status,
         case when s.status = 'cancelled' then 'כפילות של פנייה קיימת' end,
         now() - make_interval(secs => s.opened_h * 3600),
         now() - make_interval(secs => coalesce(s.closed_h, s.opened_h * 0.5) * 3600),
         case when s.status <> 'new' then now() - make_interval(secs => (s.opened_h - least(0.3, s.opened_h / 4)) * 3600) end,
         case when s.handler is not null then now() - make_interval(secs => (s.opened_h - least(0.3, s.opened_h / 4)) * 3600) end,
         case when s.status = 'resolved' then now() - make_interval(secs => s.closed_h * 3600) end,
         case when s.closed_h is not null then now() - make_interval(secs => s.closed_h * 3600) end,
         case when s.closed_h is not null then r.team end,
         h.id,
         case when s.closed_h is not null then h.id end
  from src s
  join category_routing r on r.category = s.category::ticket_category
  left join h on h.full_name = s.handler
  order by s.opened_h desc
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
  ('050-0000111', 5, 'מהיר ומקצועי, תודה!'), ('050-0000112', 5, null), ('050-0000113', 4, 'נפתר, לקח קצת זמן'),
  ('050-0000114', 5, 'הגיעו תוך דקות'), ('050-0000115', 4, null), ('050-0000116', 5, null),
  ('050-0000117', 3, 'היה צריך להתקשר פעמיים'), ('050-0000118', 5, null), ('050-0000119', 4, null),
  ('050-0000120', 5, 'הצילו לי את היום'), ('050-0000122', 4, null), ('050-0000123', 5, null),
  ('050-0000124', 2, 'חיכיתי יותר מדי'), ('050-0000125', 4, null), ('050-0000126', 5, null))
insert into ticket_feedback (ticket_id, rating, comment, created_at)
select t.id, s.rating, s.comment, t.closed_at + interval '2 hours'
from src s join tickets t on t.requester_phone = s.phone;

-- A short timeline on the bright-red ticket (shown on the ticket page)
insert into ticket_events (ticket_id, kind, body, is_public, created_at)
select id, e.kind::event_kind, e.body, e.pub, now() - make_interval(secs => e.ago_h * 3600)
from tickets, (values
  ('assign', 'הוקצה לרון', false, 49.7),
  ('note',   'המתג בקומה 2 לא מגיב, בודקים מול ספק התקשורת', false, 49.0),
  ('reply',  'אנחנו מטפלים בתקלה. בינתיים אפשר להשתמש בחדר הישיבות בקומה 1.', true, 48.8)
) as e(kind, body, pub, ago_h)
where requester_phone = '050-0000101';

commit;
