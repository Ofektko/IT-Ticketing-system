-- Team contacts: internal "red phone" and VoIP numbers instead of e-mail.
alter table teams rename column contact_phone to contact_red_phone;
alter table teams drop column contact_email;
alter table teams add column contact_voip text check (length(contact_voip) <= 40);
grant update (contact_voip) on teams to authenticated;  -- managers only, via RLS policy

-- Managers may delete a handler outright (e.g. a typo). Tickets keep working:
-- handler_id / closed_handler_id are "on delete set null".
create policy "managers delete handlers" on handlers
  for delete to authenticated using (is_manager());
grant delete on handlers to authenticated;
