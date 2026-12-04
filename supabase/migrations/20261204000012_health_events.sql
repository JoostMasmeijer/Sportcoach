-- Injury / illness periods ("pauze"): while active the day advice is about recovery, not training.
create table public.health_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('blessure', 'ziek')),
  body_part text,
  started_on date not null default current_date,
  ended_on date,
  note text,
  created_at timestamptz not null default now(),
  check (ended_on is null or ended_on >= started_on)
);
create index health_events_user on public.health_events (user_id, started_on desc);
alter table public.health_events enable row level security;
create policy owner_all on public.health_events for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.health_events from anon;
grant select, insert, update, delete on public.health_events to authenticated, service_role;
