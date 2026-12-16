-- Contact details per team, shown to the requester on the tracking page.
-- Maintained by managers in the app (no org data in the repo).
alter table teams
  add column contact_phone text check (length(contact_phone) <= 40),
  add column contact_email text check (length(contact_email) <= 120),
  add column contact_note  text check (length(contact_note) <= 200);  -- e.g. hours

create policy "managers edit team contacts" on teams
  for update to authenticated using (is_manager()) with check (is_manager());
grant update (contact_phone, contact_email, contact_note) on teams to authenticated;
