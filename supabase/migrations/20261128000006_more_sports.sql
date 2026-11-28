-- Cycling and walking as their own sports (count towards weekly load and 80/20, not as running).
alter table public.sessions drop constraint if exists sessions_sport_check;
alter table public.sessions add constraint sessions_sport_check check (sport in ('running', 'football', 'cycling', 'walking', 'other'));
