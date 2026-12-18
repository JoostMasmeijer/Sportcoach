-- Explicit memory: running agreements between athlete and coach, with a status.
create table public.coach_agreements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text text not null check (length(text) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'done', 'dropped')),
  review_on date,              -- when to look at it again (optional)
  source text not null default 'coach' check (source in ('coach', 'user')),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index coach_agreements_user on public.coach_agreements (user_id, status, created_at desc);
alter table public.coach_agreements enable row level security;
create policy owner_all on public.coach_agreements for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.coach_agreements from anon;
grant select, insert, update, delete on public.coach_agreements to authenticated, service_role;
