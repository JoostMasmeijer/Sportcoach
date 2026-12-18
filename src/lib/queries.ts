// Read/write helpers for the screens. Everything goes through RLS as the signed-in user.
import { supabase } from './supabase'
import type { Warning } from '../../supabase/functions/_shared/core/types'

export interface MetricsRow {
  zone_seconds: number[]
  low_share: number | null
  aerobic_efficiency: number | null
  pace_at_easy_hr: number | null
  decoupling_pct: number | null
  intensity_class: string | null
  heat_flag: boolean
  plan_match: {
    plannedType: string; plannedDistanceM: number | null; plannedDurationS: number | null
    distanceDiffPct: number | null; durationDiffPct: number | null; verdict: string
  } | null
  warnings: Warning[]
  bottom_line: string | null
}

export interface SessionRow {
  id: string
  sport: 'running' | 'football' | 'cycling' | 'walking' | 'other'
  source: string
  start_time: string
  local_date: string
  duration_s: number
  distance_m: number | null
  hr_avg: number | null
  hr_max: number | null
  pace_s_per_km: number | null
  ascent_m: number | null
  cardio_load: number | null
  running_index: number | null
  intensity_override: string | null
  hr_source: string
  device: string | null
  shoe_id: string | null
  weather: Record<string, number | string | null> | null
  session_metrics: MetricsRow | null
  session_log: LogRow | null
}

export interface LogRow {
  feeling: number | null
  breathing: number | null
  inhaler_before: boolean | null
  complaint: string | null
  complaint_location: string | null
  note: string | null
}

export interface LapRow { lap_index: number; duration_s: number; distance_m: number | null; hr_avg: number | null; hr_max: number | null; pace_s_per_km: number | null }
export interface SamplesRow { interval_s: number; t_s: number[]; hr: (number | null)[] | null; speed_kmh: (number | null)[] | null; distance_m: (number | null)[] | null }

const SESSION_COLS = 'id, sport, source, start_time, local_date, duration_s, distance_m, hr_avg, hr_max, pace_s_per_km, ascent_m, cardio_load, running_index, intensity_override, hr_source, device, shoe_id, weather, session_metrics(*), session_log(*)'

const n = (v: unknown) => (v == null ? null : Number(v))
function normalize(r: Record<string, unknown>): SessionRow {
  const one = <T,>(v: unknown): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null)) as T | null
  return {
    ...(r as unknown as SessionRow),
    distance_m: n(r.distance_m), pace_s_per_km: n(r.pace_s_per_km), ascent_m: n(r.ascent_m), cardio_load: n(r.cardio_load),
    session_metrics: one<MetricsRow>(r.session_metrics),
    session_log: one<LogRow>(r.session_log),
  }
}

export async function listSessions(opts: { from?: string; to?: string; limit?: number } = {}): Promise<SessionRow[]> {
  let q = supabase.from('sessions').select(SESSION_COLS).order('start_time', { ascending: false })
  if (opts.from) q = q.gte('local_date', opts.from)
  if (opts.to) q = q.lte('local_date', opts.to)
  if (opts.limit) q = q.limit(opts.limit)
  const { data, error } = await q
  if (error) throw error
  return (data ?? []).map((r) => normalize(r as Record<string, unknown>))
}

export async function getSessionDetail(id: string) {
  const [s, laps, samples] = await Promise.all([
    supabase.from('sessions').select(SESSION_COLS).eq('id', id).single(),
    supabase.from('session_laps').select('lap_index, duration_s, distance_m, hr_avg, hr_max, pace_s_per_km').eq('session_id', id).order('lap_index'),
    supabase.from('session_samples').select('interval_s, t_s, hr, speed_kmh, distance_m').eq('session_id', id).maybeSingle(),
  ])
  if (s.error) throw s.error
  return {
    session: normalize(s.data as Record<string, unknown>),
    laps: (laps.data ?? []).map((l) => ({ ...l, distance_m: n(l.distance_m), pace_s_per_km: n(l.pace_s_per_km) })) as LapRow[],
    samples: (samples.data ?? null) as SamplesRow | null,
  }
}

export async function saveLog(sessionId: string, log: LogRow): Promise<void> {
  const { data: u } = await supabase.auth.getSession()
  const { error } = await supabase.from('session_log').upsert({ session_id: sessionId, user_id: u.session!.user.id, ...log })
  if (error) throw error
  await recompute([sessionId])
}

export async function recompute(ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 25) {
    const { error } = await supabase.functions.invoke('app-actions', { body: { action: 'recompute', ids: ids.slice(i, i + 25) } })
    if (error) throw new Error('Herberekenen lukte niet.')
  }
}

export async function allSessionIds(): Promise<string[]> {
  const { data, error } = await supabase.from('sessions').select('id').order('start_time', { ascending: false })
  if (error) throw error
  return (data ?? []).map((r) => r.id)
}

// Recovery ---------------------------------------------------------------------
export interface RecoveryRow {
  date: string; status: 'green' | 'orange' | 'red' | null; status_reason: string | null
  nightly_recharge_status: number | null; ans_charge: number | null; hrv_avg_ms: number | null
  resting_hr: number | null; sleep_duration_s: number | null; sleep_score: number | null
  breathing_rate: number | null; day_hr_rest: number | null; day_hr_avg: number | null; steps: number | null; active_time_s: number | null
  load_status: string | null; load_ratio: number | null; strain: number | null; tolerance: number | null; cardio_load: number | null
}
export async function listRecovery(fromDate: string): Promise<RecoveryRow[]> {
  const { data, error } = await supabase.from('recovery_daily')
    .select('date, status, status_reason, nightly_recharge_status, ans_charge, hrv_avg_ms, resting_hr, sleep_duration_s, sleep_score, breathing_rate, day_hr_rest, day_hr_avg, steps, active_time_s, load_status, load_ratio, strain, tolerance, cardio_load')
    .gte('date', fromDate).order('date', { ascending: false })
  if (error) throw error
  return (data ?? []).map((r) => ({
    ...r, ans_charge: n(r.ans_charge), hrv_avg_ms: n(r.hrv_avg_ms), breathing_rate: n(r.breathing_rate), load_ratio: n(r.load_ratio),
    strain: n(r.strain), tolerance: n(r.tolerance), cardio_load: n(r.cardio_load),
  })) as RecoveryRow[]
}

// Planning -----------------------------------------------------------------------
export interface PlannedRow {
  id: string; week_plan_id: string; date: string; planned_time: string | null; type: string
  distance_m: number | null; duration_s: number | null; target_hr_min: number | null; target_hr_max: number | null
  notes: string | null; session_id: string | null
}
export interface WeekPlanRow { id: string; week_start: string; week_change: string | null; week_change_kind: string | null; notes: string | null; created_by: string }

export async function getWeekPlans(starts: string[]): Promise<{ plans: WeekPlanRow[]; planned: PlannedRow[] }> {
  const { data: plans, error } = await supabase.from('week_plans').select('*').in('week_start', starts)
  if (error) throw error
  const ids = (plans ?? []).map((p) => p.id)
  const { data: planned, error: e2 } = ids.length
    ? await supabase.from('planned_sessions').select('*').in('week_plan_id', ids).order('date').order('planned_time')
    : { data: [], error: null }
  if (e2) throw e2
  return {
    plans: (plans ?? []) as WeekPlanRow[],
    planned: (planned ?? []).map((p) => ({ ...p, distance_m: n(p.distance_m) })) as PlannedRow[],
  }
}

export async function ensureWeekPlan(weekStart: string): Promise<string> {
  const { data: u } = await supabase.auth.getSession()
  const { data, error } = await supabase.from('week_plans')
    .upsert({ user_id: u.session!.user.id, week_start: weekStart }, { onConflict: 'user_id,week_start', ignoreDuplicates: false })
    .select('id').single()
  if (error) throw error
  return data.id
}

export async function saveWeekChange(weekStart: string, change: string | null, kind: string | null): Promise<void> {
  const id = await ensureWeekPlan(weekStart)
  const { error } = await supabase.from('week_plans').update({ week_change: change, week_change_kind: kind }).eq('id', id)
  if (error) throw error
}

export async function savePlanned(weekStart: string, p: Omit<PlannedRow, 'id' | 'week_plan_id' | 'session_id'> & { id?: string }): Promise<void> {
  const week_plan_id = await ensureWeekPlan(weekStart)
  const { data: u } = await supabase.auth.getSession()
  const row = { ...p, week_plan_id, user_id: u.session!.user.id }
  const { error } = p.id
    ? await supabase.from('planned_sessions').update(row).eq('id', p.id)
    : await supabase.from('planned_sessions').insert(row)
  if (error) throw error
}

export async function deletePlanned(id: string): Promise<void> {
  const { error } = await supabase.from('planned_sessions').delete().eq('id', id)
  if (error) throw error
}

// Coach profile ------------------------------------------------------------------
export async function getCoachProfile(): Promise<{ markdown: string; version: number; updated_at: string | null }> {
  const { data, error } = await supabase.from('coach_profile').select('markdown, version, updated_at').maybeSingle()
  if (error) throw error
  return data ?? { markdown: '', version: 0, updated_at: null }
}

export async function saveCoachProfile(markdown: string): Promise<void> {
  const { data: u } = await supabase.auth.getSession()
  const { error } = await supabase.from('coach_profile').upsert({ user_id: u.session!.user.id, markdown })
  if (error) throw error
}

// Shoes ----------------------------------------------------------------------------
export interface ShoeRow { id: string; name: string; started_on: string | null; start_km: number; max_km: number; active: boolean; is_default: boolean; logged_km: number }

export async function getShoes(): Promise<ShoeRow[]> {
  const [shoes, runs] = await Promise.all([
    supabase.from('shoes').select('id, name, started_on, start_km, max_km, active, is_default').order('active', { ascending: false }).order('created_at'),
    supabase.from('sessions').select('shoe_id, distance_m').not('shoe_id', 'is', null),
  ])
  if (shoes.error) throw shoes.error
  const km = new Map<string, number>()
  for (const r of runs.data ?? []) km.set(r.shoe_id, (km.get(r.shoe_id) ?? 0) + Number(r.distance_m ?? 0) / 1000)
  return (shoes.data ?? []).map((s) => ({ ...s, start_km: Number(s.start_km), max_km: Number(s.max_km), logged_km: km.get(s.id) ?? 0 }))
}

export async function saveShoe(shoe: { id?: string; name: string; started_on: string | null; start_km: number; max_km: number; active: boolean; is_default: boolean }, assignFrom?: string | null): Promise<void> {
  const { data: u } = await supabase.auth.getSession()
  const uid = u.session!.user.id
  if (shoe.is_default) {
    const q = supabase.from('shoes').update({ is_default: false }).eq('is_default', true)
    const { error } = shoe.id ? await q.neq('id', shoe.id) : await q
    if (error) throw error
  }
  const res = shoe.id
    ? await supabase.from('shoes').update(shoe).eq('id', shoe.id).select('id').single()
    : await supabase.from('shoes').insert({ ...shoe, user_id: uid }).select('id').single()
  if (res.error) throw res.error
  if (assignFrom !== undefined) {
    let q = supabase.from('sessions').update({ shoe_id: res.data.id }).eq('sport', 'running').is('shoe_id', null)
    if (assignFrom) q = q.gte('local_date', assignFrom)
    const { error } = await q
    if (error) throw error
  }
}

export async function deleteShoe(id: string): Promise<void> {
  const { error } = await supabase.from('shoes').delete().eq('id', id)
  if (error) throw error
}

export async function setSessionShoe(sessionId: string, shoeId: string | null): Promise<void> {
  const { error } = await supabase.from('sessions').update({ shoe_id: shoeId }).eq('id', sessionId)
  if (error) throw error
}

// Goals ----------------------------------------------------------------------------
export interface GoalRow { id: string; distance_m: number; target_time_s: number | null; event_name: string | null; event_date: string | null; status: string; notes: string | null }

export async function getGoals(): Promise<GoalRow[]> {
  const { data, error } = await supabase.from('goals').select('*').order('status').order('event_date', { nullsFirst: false })
  if (error) throw error
  return (data ?? []).map((g) => ({ ...g, distance_m: Number(g.distance_m) }))
}

export async function saveGoal(g: Omit<GoalRow, 'id'> & { id?: string }): Promise<void> {
  const { data: u } = await supabase.auth.getSession()
  const { error } = g.id
    ? await supabase.from('goals').update(g).eq('id', g.id)
    : await supabase.from('goals').insert({ ...g, user_id: u.session!.user.id })
  if (error) throw error
}

// Weather --------------------------------------------------------------------------
export interface Forecast {
  available: boolean; reason?: string
  hourly?: { time: string[]; temperature_2m: number[]; apparent_temperature: number[]; relative_humidity_2m: number[]; wind_speed_10m: number[]; precipitation?: number[] }
  at?: (import('../components/WeatherDetails').WeatherJson & { hour: string }) | null
  advice?: string | null
}
export async function getForecast(date: string, time: string | null): Promise<Forecast> {
  const { data, error } = await supabase.functions.invoke('weather', { body: { action: 'forecast', date, time } })
  if (error) throw error
  return data as Forecast
}
export async function backfillWeather(): Promise<{ filled: number; remaining: number }> {
  const { data, error } = await supabase.functions.invoke('weather', { body: { action: 'backfill' } })
  if (error) throw new Error('Weer ophalen lukte niet.')
  return data
}

// Day advice ----------------------------------------------------------------------
export async function refreshToday(force = false): Promise<{ linked?: boolean; skipped?: boolean }> {
  const { data, error } = await supabase.functions.invoke('today', { body: { action: 'refresh', force } })
  if (error) throw error
  return data
}

export async function applySuggestion(plannedId: string, oldNotes: string | null, s: { type: string; distanceM: number | null; durationS: number | null; targetHrMin: number | null; targetHrMax: number | null; note: string }): Promise<void> {
  const { error } = await supabase.from('planned_sessions').update({
    type: s.type, distance_m: s.distanceM, duration_s: s.durationS, target_hr_min: s.targetHrMin, target_hr_max: s.targetHrMax,
    notes: oldNotes ? `${oldNotes} · ${s.note}` : s.note,
  }).eq('id', plannedId)
  if (error) throw error
}

export async function setIntensityOverride(sessionId: string, value: string | null): Promise<void> {
  const { error } = await supabase.from('sessions').update({ intensity_override: value }).eq('id', sessionId)
  if (error) throw error
  await recompute([sessionId])
}

// Injury / illness ----------------------------------------------------------------
export interface HealthEvent { id: string; kind: 'blessure' | 'ziek'; body_part: string | null; started_on: string; ended_on: string | null; note: string | null }

export async function getHealthEvents(): Promise<HealthEvent[]> {
  const { data, error } = await supabase.from('health_events').select('id, kind, body_part, started_on, ended_on, note').order('started_on', { ascending: false }).limit(20)
  if (error) throw error
  return (data ?? []) as HealthEvent[]
}

export async function startHealthEvent(e: { kind: 'blessure' | 'ziek'; body_part: string | null; started_on: string; note: string | null }): Promise<void> {
  const { data: u } = await supabase.auth.getSession()
  const { error } = await supabase.from('health_events').insert({ ...e, user_id: u.session!.user.id })
  if (error) throw error
}

export async function endHealthEvent(id: string, endedOn: string): Promise<void> {
  const { error } = await supabase.from('health_events').update({ ended_on: endedOn }).eq('id', id)
  if (error) throw error
}

/** Set all planned sessions from a date up to and including `to` to rest (keeps what was planned in the note). */
export async function restPlanned(from: string, to: string, reason: string): Promise<number> {
  const { data, error } = await supabase.from('planned_sessions').select('id, type, notes, distance_m').gte('date', from).lte('date', to).neq('type', 'rest')
  if (error) throw error
  for (const p of data ?? []) {
    const was = `was ${p.type}${p.distance_m ? ` ${Math.round(Number(p.distance_m) / 100) / 10} km` : ''}`
    const { error: e2 } = await supabase.from('planned_sessions').update({ type: 'rest', notes: `${p.notes ? `${p.notes} · ` : ''}${reason} (${was})` }).eq('id', p.id)
    if (e2) throw e2
  }
  return data?.length ?? 0
}

// Coach memory ----------------------------------------------------------------------
export interface Agreement { id: string; text: string; status: 'open' | 'done' | 'dropped'; review_on: string | null; source: string; created_at: string; closed_at: string | null }
export interface CoachNote { id: string; created_at: string; type: string; text: string; source: string }

export async function getCoachMemory(): Promise<{ agreements: Agreement[]; notes: CoachNote[] }> {
  const [a, n] = await Promise.all([
    supabase.from('coach_agreements').select('*').order('created_at', { ascending: false }),
    supabase.from('coach_notes').select('id, created_at, type, text, source').order('created_at', { ascending: false }).limit(100),
  ])
  if (a.error) throw a.error
  if (n.error) throw n.error
  return { agreements: (a.data ?? []) as Agreement[], notes: (n.data ?? []) as CoachNote[] }
}

export async function addAgreement(text: string): Promise<void> {
  const { data: u } = await supabase.auth.getSession()
  const { error } = await supabase.from('coach_agreements').insert({ user_id: u.session!.user.id, text, source: 'user' })
  if (error) throw error
}

export async function setAgreementStatus(id: string, status: Agreement['status']): Promise<void> {
  const { error } = await supabase.from('coach_agreements').update({ status, closed_at: status === 'open' ? null : new Date().toISOString() }).eq('id', id)
  if (error) throw error
}
