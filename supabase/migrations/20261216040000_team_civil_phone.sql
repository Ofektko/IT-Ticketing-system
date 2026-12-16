-- Regular (civilian) phone number per team, next to the internal red phone and VoIP.
alter table teams add column contact_civil_phone text check (length(contact_civil_phone) <= 40);
grant update (contact_civil_phone) on teams to authenticated;  -- managers only, via RLS policy
