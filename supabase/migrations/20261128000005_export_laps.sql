-- Laps can now come straight from the watch via the Polar Flow export.
alter table public.session_laps drop constraint if exists session_laps_source_check;
alter table public.session_laps add constraint session_laps_source_check check (source in ('fit', 'computed', 'export'));
