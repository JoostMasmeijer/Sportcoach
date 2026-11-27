-- Coach app: initial schema.
-- Every table in `public` carries user_id and has Row Level Security that only
-- lets the signed-in owner see and change their own rows.
-- Secrets (Polar tokens, webhook key) live in the `private` schema, which is not
-- exposed through the API and is only reachable by Edge Functions (service role).
-- No personal data or personal defaults in this file: the repo is public.

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helper: updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Settings & rules (one row per user). Values are entered in the app.
-- ---------------------------------------------------------------------------
create table public.settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  hr_max smallint check (hr_max between 120 and 230),
  -- [{zone:1,min:..,max:..}, ...] upper bounds inclusive; null = derive from hr_max
  zones jsonb,
  -- easy-run heart-rate band for the aerobic-efficiency trend
  easy_hr_min smallint,
  easy_hr_max smallint,
  location_name text,
  latitude numeric(7,4),
  longitude numeric(7,4),
  timezone text not null default 'Europe/Amsterdam',
  -- ISO weekdays (1 = Monday ... 7 = Sunday) on which football usually happens
  football_days smallint[] not null default '{}',
  inhaler_reminder_enabled boolean not null default false,
  inhaler_reminder_minutes smallint not null default 30 check (inhaler_reminder_minutes between 0 and 240),
  morning_check_time time,
  updated_at timestamptz not null default now()
);

-- Thresholds for warnings. Stored as JSON; the app merges with code defaults.
create table public.rules (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Polar connection. Public part (status) vs. private part (token).
-- ---------------------------------------------------------------------------
create table public.polar_link (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  polar_user_id bigint unique,
  linked_at timestamptz,
  token_expires_at timestamptz,
  last_sync_at timestamptz,
  last_sync_status text,
  updated_at timestamptz not null default now()
);

create table private.polar_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  polar_user_id bigint not null unique,
  access_token text not null,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- Short-lived OAuth state values (CSRF protection for the Polar flow).
create table private.oauth_states (
  state text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- App-level secrets that are created at runtime (e.g. the Polar webhook signing key,
-- which Polar returns exactly once when the webhook is created).
create table private.app_secrets (
  name text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

-- Raw webhook deliveries, for idempotency and debugging.
create table private.webhook_events (
  id bigint generated always as identity primary key,
  received_at timestamptz not null default now(),
  event text not null,
  polar_user_id bigint,
  entity_id text,
  payload jsonb not null,
  processed_at timestamptz,
  error text
);
create index on private.webhook_events (event, entity_id);

-- ---------------------------------------------------------------------------
-- Shoes
-- ---------------------------------------------------------------------------
create table public.shoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  started_on date,
  start_km numeric(7,1) not null default 0,
  max_km numeric(7,1) not null default 700,
  active boolean not null default true,
  is_default boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index shoes_one_default_per_user on public.shoes (user_id) where is_default;

-- ---------------------------------------------------------------------------
-- Sessions and their detail
-- ---------------------------------------------------------------------------
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  polar_id text,                       -- AccessLink exercise id (null for imported/manual)
  source text not null default 'polar_api' check (source in ('polar_api', 'polar_import', 'manual')),
  sport text not null check (sport in ('running', 'football', 'other')),
  polar_sport text,                    -- e.g. RUNNING, SOCCER
  detailed_sport text,
  start_time timestamptz not null,
  utc_offset_min smallint,
  local_date date not null,
  duration_s integer not null check (duration_s >= 0),
  distance_m numeric(9,1),
  hr_avg smallint,
  hr_max smallint,
  pace_s_per_km numeric(7,1),
  ascent_m numeric(7,1),
  descent_m numeric(7,1),
  calories integer,
  cardio_load numeric(7,1),
  training_load jsonb,
  hr_source text not null default 'unknown' check (hr_source in ('chest', 'wrist', 'unknown')),
  device text,
  shoe_id uuid references public.shoes (id) on delete set null,
  weather jsonb,
  raw jsonb,                           -- summary as delivered by Polar (without samples)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, polar_id)
);
create index sessions_user_start on public.sessions (user_id, start_time desc);
create index sessions_user_date on public.sessions (user_id, local_date);

create table public.session_laps (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lap_index smallint not null,
  start_offset_s integer not null,
  duration_s integer not null,
  distance_m numeric(8,1),
  hr_avg smallint,
  hr_max smallint,
  pace_s_per_km numeric(7,1),
  source text not null default 'computed' check (source in ('fit', 'computed')),
  unique (session_id, lap_index)
);

-- Downsampled series, one row per session (arrays share the same index).
create table public.session_samples (
  session_id uuid primary key references public.sessions (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  interval_s smallint not null,
  t_s integer[] not null,
  hr smallint[],
  speed_kmh real[],
  distance_m real[],
  altitude_m real[]
);

create table public.session_metrics (
  session_id uuid primary key references public.sessions (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  zone_seconds integer[] not null default '{0,0,0,0,0}',
  low_share numeric(5,4),              -- share of time in Z1-Z2
  aerobic_efficiency numeric(8,4),     -- metres per heartbeat (higher = fitter)
  pace_at_easy_hr numeric(7,1),        -- s/km, only for easy runs in the easy band
  decoupling_pct numeric(6,2),
  intensity_class text check (intensity_class in ('easy', 'interval', 'tempo', 'race', 'football', 'other')),
  heat_flag boolean not null default false,
  plan_match jsonb,                    -- plan vs. actual
  warnings jsonb not null default '[]'::jsonb,
  bottom_line text,
  metrics_version smallint not null default 1,
  computed_at timestamptz not null default now()
);

create table public.session_log (
  session_id uuid primary key references public.sessions (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  feeling smallint check (feeling between 1 and 5),
  breathing smallint check (breathing between 1 and 5),
  inhaler_before boolean,
  complaint text,
  complaint_location text,
  note text,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Recovery
-- ---------------------------------------------------------------------------
create table public.recovery_daily (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  nightly_recharge_status smallint,    -- Polar scale
  ans_charge numeric(5,1),
  hrv_avg_ms numeric(6,1),
  breathing_rate numeric(5,2),
  resting_hr smallint,
  sleep_duration_s integer,
  sleep_score smallint,
  sleep_charge smallint,
  status text check (status in ('green', 'orange', 'red')),
  status_reason text,
  raw jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

-- ---------------------------------------------------------------------------
-- Planning
-- ---------------------------------------------------------------------------
create table public.week_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  week_change text,                    -- the one variable that changes this week
  week_change_kind text check (week_change_kind in ('distance', 'frequency', 'intensity', 'long_run', 'none')),
  notes text,
  created_by text not null default 'user' check (created_by in ('user', 'coach')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week_start)
);

create table public.planned_sessions (
  id uuid primary key default gen_random_uuid(),
  week_plan_id uuid not null references public.week_plans (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  planned_time time,
  type text not null check (type in ('easy', 'long', 'interval', 'tempo', 'race', 'football', 'rest', 'other')),
  distance_m numeric(8,1),
  duration_s integer,
  target_hr_min smallint,
  target_hr_max smallint,
  notes text,
  session_id uuid references public.sessions (id) on delete set null,
  created_at timestamptz not null default now()
);
create index planned_sessions_user_date on public.planned_sessions (user_id, date);

-- ---------------------------------------------------------------------------
-- Goals
-- ---------------------------------------------------------------------------
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  distance_m numeric(8,1) not null,
  target_time_s integer,
  event_name text,
  event_date date,
  status text not null default 'active' check (status in ('active', 'achieved', 'dropped')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Coach profile (with versions) and coach notes
-- ---------------------------------------------------------------------------
create table public.coach_profile (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  markdown text not null default '',
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

create table public.coach_profile_versions (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version integer not null,
  markdown text not null,
  saved_by text not null default 'user' check (saved_by in ('user', 'coach')),
  created_at timestamptz not null default now()
);

-- Keep the previous text whenever the profile changes.
create or replace function public.coach_profile_keep_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.markdown is distinct from old.markdown then
    insert into public.coach_profile_versions (user_id, version, markdown, saved_by)
    values (old.user_id, old.version, old.markdown,
            coalesce(nullif(current_setting('app.saved_by', true), ''), 'user'));
    new.version = old.version + 1;
  end if;
  new.updated_at = now();
  return new;
end $$;
create trigger coach_profile_versions before update on public.coach_profile
  for each row execute function public.coach_profile_keep_version();

create table public.coach_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  type text not null check (type in ('advies', 'besluit', 'observatie')),
  text text not null check (length(text) between 1 and 8000),
  source text not null default 'coach' check (source in ('coach', 'user'))
);
create index coach_notes_user_created on public.coach_notes (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Push
-- ---------------------------------------------------------------------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create table public.notifications_sent (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null,
  ref text not null,                   -- e.g. planned_session id or session id
  sent_at timestamptz not null default now(),
  unique (user_id, kind, ref)
);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['settings','rules','polar_link','shoes','sessions','session_log',
                           'recovery_daily','week_plans','goals'] loop
    execute format('create trigger %I_touch before update on public.%I
                    for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Row Level Security: on for every table in public, owner-only policies.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy owner_all on public.%I for all to authenticated
                    using ((select auth.uid()) = user_id)
                    with check ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- polar_link is written only by Edge Functions; the app may read and delete it.
drop policy owner_all on public.polar_link;
create policy owner_read on public.polar_link for select to authenticated using ((select auth.uid()) = user_id);
revoke insert, update on public.polar_link from authenticated;

-- Versions are append-only history (written by the trigger).
drop policy owner_all on public.coach_profile_versions;
create policy owner_read on public.coach_profile_versions for select to authenticated using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.coach_profile_versions from authenticated;

-- Identity columns need sequence usage for inserts by the owner.
grant usage on all sequences in schema public to authenticated;

-- Private schema: nothing for API roles.
revoke all on all tables in schema private from public, anon, authenticated;
