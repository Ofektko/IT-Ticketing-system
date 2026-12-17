-- Request-type-specific answers from the form (network, site, hierarchy, computer name…).
alter table tickets add column if not exists details jsonb
  check (details is null or (jsonb_typeof(details) = 'object' and pg_column_size(details) < 8000));
