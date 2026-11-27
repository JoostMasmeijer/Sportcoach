-- Server-only helpers around the private schema. These functions are callable
-- only with the secret (service role) key, i.e. from Edge Functions — never from
-- the app or by anonymous visitors.

-- OAuth state (CSRF protection) --------------------------------------------
create or replace function public.srv_create_oauth_state(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare s text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  delete from private.oauth_states where created_at < now() - interval '30 minutes';
  insert into private.oauth_states (state, user_id) values (s, p_user);
  return s;
end $$;

create or replace function public.srv_consume_oauth_state(p_state text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  delete from private.oauth_states
   where state = p_state and created_at > now() - interval '30 minutes'
  returning user_id into u;
  return u;
end $$;

-- Polar tokens ---------------------------------------------------------------
create or replace function public.srv_save_polar_token(
  p_user uuid, p_polar_user bigint, p_token text, p_expires timestamptz
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.polar_tokens (user_id, polar_user_id, access_token, expires_at)
  values (p_user, p_polar_user, p_token, p_expires)
  on conflict (user_id) do update
    set polar_user_id = excluded.polar_user_id, access_token = excluded.access_token,
        expires_at = excluded.expires_at, created_at = now();
  insert into public.polar_link (user_id, polar_user_id, linked_at, token_expires_at)
  values (p_user, p_polar_user, now(), p_expires)
  on conflict (user_id) do update
    set polar_user_id = excluded.polar_user_id, linked_at = now(), token_expires_at = excluded.token_expires_at;
end $$;

create or replace function public.srv_get_polar_token(p_user uuid default null, p_polar_user bigint default null)
returns table (user_id uuid, polar_user_id bigint, access_token text, expires_at timestamptz)
language sql security definer set search_path = '' stable as $$
  select t.user_id, t.polar_user_id, t.access_token, t.expires_at
    from private.polar_tokens t
   where (p_user is null or t.user_id = p_user)
     and (p_polar_user is null or t.polar_user_id = p_polar_user);
$$;

create or replace function public.srv_delete_polar_token(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  delete from private.polar_tokens where user_id = p_user;
  delete from public.polar_link where user_id = p_user;
$$;

-- App secrets (e.g. webhook signing key) ------------------------------------
create or replace function public.srv_get_secret(p_name text) returns text
language sql security definer set search_path = '' stable as $$
  select value from private.app_secrets where name = p_name;
$$;

create or replace function public.srv_set_secret(p_name text, p_value text) returns void
language sql security definer set search_path = '' as $$
  insert into private.app_secrets (name, value) values (p_name, p_value)
  on conflict (name) do update set value = excluded.value, updated_at = now();
$$;

-- Webhook log ------------------------------------------------------------------
create or replace function public.srv_log_webhook(
  p_event text, p_polar_user bigint, p_entity text, p_payload jsonb
) returns bigint
language sql security definer set search_path = '' as $$
  insert into private.webhook_events (event, polar_user_id, entity_id, payload)
  values (p_event, p_polar_user, p_entity, p_payload)
  returning id;
$$;

create or replace function public.srv_finish_webhook(p_id bigint, p_error text) returns void
language sql security definer set search_path = '' as $$
  update private.webhook_events set processed_at = now(), error = p_error where id = p_id;
  delete from private.webhook_events where received_at < now() - interval '60 days';
$$;

-- Lock all srv_* functions down to the service role.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'srv\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
