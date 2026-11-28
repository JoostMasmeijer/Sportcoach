-- Newer Supabase projects no longer grant table privileges to API roles
-- automatically. Edge Functions use the service role (secret key); give it
-- explicit access to the app tables. The app itself (authenticated) already
-- has explicit grants plus RLS; anon has nothing.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
