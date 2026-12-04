-- Morning health check push: time (morning_check_time, existing) and mode.
alter table public.settings add column if not exists morning_check_mode text not null default 'changes'
  check (morning_check_mode in ('changes', 'daily'));
