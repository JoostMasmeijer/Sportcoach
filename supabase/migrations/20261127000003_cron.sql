-- Daily backup sync with Polar (in case a webhook was missed). It also keeps the
-- free project active. The project URL and secret key are read from Supabase
-- Vault (set once in the dashboard, see README) so they are never in this repo.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create or replace function public.srv_call_function(p_name text, p_body jsonb default '{}'::jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
  v_key text := (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key');
begin
  if v_url is null or v_key is null then
    raise notice 'Vault secrets project_url/secret_key missing; skipping %', p_name;
    return null;
  end if;
  return net.http_post(
    url := v_url || '/functions/v1/' || p_name,
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_key),
    body := p_body,
    timeout_milliseconds := 120000
  );
end $$;
revoke all on function public.srv_call_function(text, jsonb) from public, anon, authenticated;

-- 04:40 UTC ≈ 05:40/06:40 in Amsterdam (after the night's recovery data).
select cron.schedule('polar-daily-sync', '40 4 * * *', $$ select public.srv_call_function('polar-sync') $$);
