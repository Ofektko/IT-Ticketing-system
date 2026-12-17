-- New request type: no network / internet (work-stopping, opened as critical).
-- Kept alone: a new enum value can't be used in the transaction that adds it.
alter type ticket_category add value if not exists 'no_network' after 'login_issue';
