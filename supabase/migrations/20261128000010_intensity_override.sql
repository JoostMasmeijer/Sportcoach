-- The athlete can correct the detected session type (e.g. "this was a race").
alter table public.sessions add column if not exists intensity_override text
  check (intensity_override in ('easy', 'interval', 'tempo', 'race', 'football', 'other'));
