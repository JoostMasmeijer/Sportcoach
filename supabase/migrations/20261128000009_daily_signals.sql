-- Extra daily signals from Polar for the day advice: daytime heart rate,
-- cardio load status (strain vs tolerance), daily activity, skin temperature.
alter table public.recovery_daily
  add column if not exists day_hr_rest smallint,       -- lowest 30-min average while awake
  add column if not exists day_hr_avg smallint,
  add column if not exists day_hr_samples smallint,
  add column if not exists steps integer,
  add column if not exists active_time_s integer,
  add column if not exists cardio_load numeric(7,1),
  add column if not exists strain numeric(7,1),
  add column if not exists tolerance numeric(7,1),
  add column if not exists load_ratio numeric(5,2),
  add column if not exists load_status text,
  add column if not exists skin_temp_dev numeric(4,2),
  add column if not exists refreshed_at timestamptz;

-- Running index (Polar's VO2max estimate per run) for the fitness trend.
alter table public.sessions add column if not exists running_index smallint;
update public.sessions set running_index = coalesce((raw->>'running-index')::int, (raw->>'running_index')::int, (raw->>'runningIndex')::int)
 where running_index is null and coalesce(raw->>'running-index', raw->>'running_index', raw->>'runningIndex') is not null;
