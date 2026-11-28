// Storing Polar data and (re)computing session metrics.
import { admin, SUPABASE_URL } from './server.ts'
import * as polar from './polar.ts'
import { downsample, mapExercise, parseIsoDuration, pick, type MappedExercise } from './core/polar.ts'
import { daytimeHr } from './core/daily.ts'
import { computeLaps } from './core/series.ts'
import { addDays, analyzeSession } from './core/metrics.ts'
import { mergeRules } from './core/rules.ts'
import { recoveryStatus } from './core/recovery.ts'
import type { PlannedSession, Series, SessionLogEntry, UserSettings, Weather } from './core/types.ts'

// deno-lint-ignore no-explicit-any
type Json = any

const must = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

export async function loadSettings(userId: string): Promise<UserSettings & { latitude: number | null; longitude: number | null }> {
  const s = must(await admin.from('settings').select('*').eq('user_id', userId).maybeSingle()) as Json
  return {
    hrMax: s?.hr_max ?? null,
    zones: s?.zones ?? null,
    easyHrMin: s?.easy_hr_min ?? null,
    easyHrMax: s?.easy_hr_max ?? null,
    footballDays: s?.football_days ?? [],
    timezone: s?.timezone ?? 'Europe/Amsterdam',
    latitude: s?.latitude != null ? Number(s.latitude) : null,
    longitude: s?.longitude != null ? Number(s.longitude) : null,
  }
}

async function loadRules(userId: string) {
  const r = must(await admin.from('rules').select('config').eq('user_id', userId).maybeSingle()) as Json
  return mergeRules(r?.config)
}

const isoDow = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() || 7)

/** Football around a date: played sessions, planned football, and usual football days in the future. */
async function footballDatesAround(userId: string, date: string, settings: UserSettings): Promise<string[]> {
  const from = addDays(date, -1)
  const to = addDays(date, 1)
  const played = must(await admin.from('sessions').select('local_date').eq('user_id', userId).eq('sport', 'football')
    .gte('local_date', from).lte('local_date', to)) as Json[]
  const planned = must(await admin.from('planned_sessions').select('date').eq('user_id', userId).eq('type', 'football')
    .gte('date', from).lte('date', to)) as Json[]
  const today = new Date().toISOString().slice(0, 10)
  const usual = [from, to].filter((d) => d > today && settings.footballDays.includes(isoDow(d)))
  return [...new Set([...played.map((r) => r.local_date), ...planned.map((r) => r.date), ...usual])]
}

async function plannedFor(userId: string, date: string, sport: string): Promise<(PlannedSession & { id: string }) | null> {
  const rows = must(await admin.from('planned_sessions').select('*').eq('user_id', userId).eq('date', date)) as Json[]
  const want = (r: Json) => sport === 'football' ? r.type === 'football' : sport === 'running' ? !['football', 'rest'].includes(r.type) : false
  const r = rows.find(want)
  if (!r) return null
  return {
    id: r.id, date: r.date, type: r.type, distanceM: r.distance_m != null ? Number(r.distance_m) : null,
    durationS: r.duration_s, targetHrMin: r.target_hr_min, targetHrMax: r.target_hr_max,
  }
}

function seriesFromRow(r: Json): Series | null {
  if (!r) return null
  return { intervalS: r.interval_s, tS: r.t_s, hr: r.hr, speedKmh: r.speed_kmh, distanceM: r.distance_m, altitudeM: r.altitude_m }
}

/** (Re)compute metrics for one session and store them. */
export async function recomputeMetrics(userId: string, sessionId: string): Promise<{ bottomLine: string; warnings: Json[] }> {
  const s = must(await admin.from('sessions').select('*').eq('id', sessionId).eq('user_id', userId).single()) as Json
  const samples = must(await admin.from('session_samples').select('*').eq('session_id', sessionId).maybeSingle())
  const log = must(await admin.from('session_log').select('*').eq('session_id', sessionId).maybeSingle()) as Json
  const settings = await loadSettings(userId)
  const rules = await loadRules(userId)
  const planned = await plannedFor(userId, s.local_date, s.sport)
  const weather: Weather | null = s.weather && !s.weather.unavailable
    ? { tempC: s.weather.temp_c ?? null, feelsLikeC: s.weather.feels_like_c ?? null, humidityPct: s.weather.humidity_pct ?? null, windKmh: s.weather.wind_kmh ?? null }
    : null
  const logEntry: SessionLogEntry | null = log ? {
    feeling: log.feeling, breathing: log.breathing, inhalerBefore: log.inhaler_before,
    complaint: log.complaint, complaintLocation: log.complaint_location, note: log.note,
  } : null

  const a = analyzeSession({
    session: {
      sport: s.sport, startTime: s.start_time, localDate: s.local_date, durationS: s.duration_s,
      distanceM: s.distance_m != null ? Number(s.distance_m) : null, hrAvg: s.hr_avg, hrMax: s.hr_max,
    },
    series: seriesFromRow(samples),
    settings, rules, planned, weather,
    footballDates: await footballDatesAround(userId, s.local_date, settings),
    log: logEntry,
    intensityOverride: s.intensity_override ?? null,
  })

  must(await admin.from('session_metrics').upsert({
    session_id: sessionId, user_id: userId,
    zone_seconds: a.zoneSeconds, low_share: a.lowShare, aerobic_efficiency: a.aerobicEfficiency,
    pace_at_easy_hr: a.paceAtEasyHr, decoupling_pct: a.decouplingPct, intensity_class: a.intensityClass,
    heat_flag: a.heatFlag, plan_match: a.planMatch, warnings: a.warnings, bottom_line: a.bottomLine,
    metrics_version: a.metricsVersion, computed_at: new Date().toISOString(),
  }))
  if (planned) must(await admin.from('planned_sessions').update({ session_id: sessionId }).eq('id', planned.id))
  return { bottomLine: a.bottomLine, warnings: a.warnings }
}

/** Hook for later milestones (weather, push). Set by the caller to avoid import cycles. */
export const hooks: {
  weatherFor?: (userId: string, startIso: string, durationS: number) => Promise<Json | null>
  notifySession?: (userId: string, sessionId: string, bottomLine: string, localDate: string) => Promise<void>
} = {}

/** Store a mapped exercise (from API or import). Returns null when it already existed. */
export async function storeExercise(userId: string, m: MappedExercise, source: 'polar_api' | 'polar_import'):
  Promise<{ sessionId: string; isNew: boolean; bottomLine: string } | null> {
  // Dedupe: same Polar id, or (for imports) same start time ±60 s and sport.
  let existing = must(await admin.from('sessions').select('id').eq('user_id', userId).eq('polar_id', m.polarId).maybeSingle()) as Json
  if (!existing) {
    const t = Date.parse(m.startTime)
    const near = must(await admin.from('sessions').select('id, polar_id').eq('user_id', userId).eq('sport', m.sport)
      .gte('start_time', new Date(t - 60_000).toISOString()).lte('start_time', new Date(t + 60_000).toISOString()).limit(1)) as Json[]
    existing = near[0] ?? null
    if (existing && source === 'polar_import') return null // API version already present
  }

  let shoeId: string | null = null
  if (m.sport === 'running' && !existing) {
    const shoe = must(await admin.from('shoes').select('id').eq('user_id', userId).eq('is_default', true).eq('active', true).maybeSingle()) as Json
    shoeId = shoe?.id ?? null
  }

  const weather = !existing && hooks.weatherFor ? await hooks.weatherFor(userId, m.startTime, m.durationS).catch(() => null) : undefined

  const row: Json = {
    user_id: userId, polar_id: m.polarId, source, sport: m.sport, polar_sport: m.polarSport, detailed_sport: m.detailedSport,
    start_time: m.startTime, utc_offset_min: m.utcOffsetMin, local_date: m.localDate, duration_s: m.durationS,
    distance_m: m.distanceM, hr_avg: m.hrAvg, hr_max: m.hrMax, pace_s_per_km: m.paceSPerKm, ascent_m: m.ascentM,
    descent_m: m.descentM, calories: m.calories, cardio_load: m.cardioLoad, training_load: m.trainingLoad,
    hr_source: m.hrSource, device: m.device, raw: m.raw,
    running_index: m.raw?.['running-index'] ?? m.raw?.running_index ?? m.raw?.runningIndex ?? null,
  }
  if (shoeId) row.shoe_id = shoeId
  if (weather) row.weather = weather

  const saved = existing
    ? must(await admin.from('sessions').update(row).eq('id', existing.id).select('id').single()) as Json
    : must(await admin.from('sessions').insert(row).select('id').single()) as Json
  const sessionId: string = saved.id

  if (m.series) {
    const stored = downsample(m.series, Math.max(1, Math.round(10 / m.series.intervalS))) // 10 s resolution
    must(await admin.from('session_samples').upsert({
      session_id: sessionId, user_id: userId, interval_s: stored.intervalS, t_s: stored.tS,
      hr: stored.hr, speed_kmh: stored.speedKmh, distance_m: stored.distanceM, altitude_m: stored.altitudeM,
    }))
  }
  {
    const laps = m.laps?.length ? m.laps : m.series && m.sport === 'running' ? computeLaps(m.series, 500) : []
    const lapSource = m.laps?.length ? 'export' : 'computed'
    if (laps.length || m.laps) {
      must(await admin.from('session_laps').delete().eq('session_id', sessionId))
      if (laps.length) {
        must(await admin.from('session_laps').insert(laps.map((l) => ({
          session_id: sessionId, user_id: userId, lap_index: l.lapIndex, start_offset_s: l.startOffsetS,
          duration_s: l.durationS, distance_m: l.distanceM, hr_avg: l.hrAvg, hr_max: l.hrMax,
          pace_s_per_km: l.paceSPerKm, source: lapSource,
        }))))
      }
    }
  }

  const { bottomLine } = await recomputeMetrics(userId, sessionId)
  if (!existing && source === 'polar_api' && hooks.notifySession) {
    await hooks.notifySession(userId, sessionId, bottomLine, m.localDate).catch((e) => console.error('push', e))
  }
  return { sessionId, isNew: !existing, bottomLine }
}

export async function ingestExercise(userId: string, token: string, exerciseId: string) {
  const ex = await polar.getExercise(token, exerciseId)
  if (!ex) return null
  return await storeExercise(userId, mapExercise(ex), 'polar_api')
}

// Recovery -----------------------------------------------------------------------
export async function storeRecovery(userId: string, date: string, nr: Json | null, sleep: Json | null) {
  if (!nr && !sleep) return
  const sleepDur = sleep ? ['light_sleep', 'deep_sleep', 'rem_sleep'].reduce((a, k) => a + (Number(pick(sleep, k)) || 0), 0) : null
  const row: Json = { user_id: userId, date }
  if (nr) Object.assign(row, {
    nightly_recharge_status: pick(nr, 'nightly_recharge_status') ?? null,
    ans_charge: pick(nr, 'ans_charge') ?? null,
    hrv_avg_ms: pick(nr, 'heart_rate_variability_avg') ?? null,
    breathing_rate: pick(nr, 'breathing_rate_avg') ?? null,
    resting_hr: pick(nr, 'heart_rate_avg') ?? null,
  })
  if (sleep) Object.assign(row, {
    sleep_duration_s: sleepDur || null,
    sleep_score: pick(sleep, 'sleep_score') ?? null,
    sleep_charge: pick(sleep, 'sleep_charge') ?? null,
  })
  const prev = must(await admin.from('recovery_daily').select('*').eq('user_id', userId).eq('date', date).maybeSingle()) as Json
  const merged = { ...(prev ?? {}), ...row }
  const st = recoveryStatus({
    nightlyRechargeStatus: merged.nightly_recharge_status ?? null,
    ansChargeStatus: nr ? pick(nr, 'ans_charge_status') ?? null : prev?.raw?.nr?.ans_charge_status ?? null,
    sleepScore: merged.sleep_score ?? null,
    sleepDurationS: merged.sleep_duration_s ?? null,
  })
  const raw = { ...(prev?.raw ?? {}) }
  if (nr) { const { hrv_samples: _h, breathing_samples: _b, ...rest } = nr; raw.nr = rest }
  if (sleep) { const { hypnogram: _h, heart_rate_samples: _s, ...rest } = sleep; raw.sleep = rest }
  must(await admin.from('recovery_daily').upsert({ ...row, status: st?.status ?? null, status_reason: st?.reason ?? null, raw }))
}

// Webhook management ---------------------------------------------------------------
export const WEBHOOK_URL = `${SUPABASE_URL}/functions/v1/polar-webhook`

/** Make sure exactly our webhook exists, is active and we know its signing key. */
export async function ensureWebhook(): Promise<string> {
  const wh = await polar.getWebhook()
  const { data: secret } = await admin.rpc('srv_get_secret', { p_name: 'polar_webhook_secret' })
  const complete = wh && wh.url === WEBHOOK_URL && polar.WEBHOOK_EVENTS.every((e) => wh.events?.includes(e))
  if (wh && (!complete || !secret)) await polar.deleteWebhook(wh.id)
  if (!wh || !complete || !secret) {
    const created = await polar.createWebhook(WEBHOOK_URL)
    must(await admin.rpc('srv_set_secret', { p_name: 'polar_webhook_secret', p_value: created.signature_secret_key }))
    return 'aangemaakt'
  }
  if (wh.active === false) return (await polar.activateWebhook()) ? 'opnieuw geactiveerd' : 'activeren mislukt'
  return 'actief'
}

/** Full sync for one user: missing exercises + recovery of the last 28 days. */
export async function syncUser(userId: string, token: string) {
  const list = await polar.listExercises(token)
  const ids = list.map((e: Json) => String(e.id))
  const known = ids.length
    ? (must(await admin.from('sessions').select('polar_id').eq('user_id', userId).in('polar_id', ids)) as Json[]).map((r) => r.polar_id)
    : []
  let added = 0
  for (const id of ids.filter((i) => !known.includes(i))) {
    const r = await ingestExercise(userId, token, id)
    if (r?.isNew) added++
  }
  const [nrs, nights] = await Promise.all([polar.listNightlyRecharge(token), polar.listSleep(token)])
  const dates = new Set<string>([...nrs.map((n: Json) => n.date), ...nights.map((n: Json) => n.date)])
  for (const d of dates) {
    await storeRecovery(userId, d, nrs.find((n: Json) => n.date === d) ?? null, nights.find((n: Json) => n.date === d) ?? null)
  }
  return { exercisesSeen: ids.length, added, recoveryDays: dates.size }
}

/** Fill in weather for sessions that have none yet (oldest first), then recompute their metrics. */
export async function backfillWeather(userId: string, limit = 20): Promise<{ filled: number; remaining: number }> {
  if (!hooks.weatherFor) return { filled: 0, remaining: 0 }
  const { data, error, count } = await admin.from('sessions').select('id, start_time, duration_s', { count: 'exact' })
    .eq('user_id', userId).or('weather.is.null,weather->>v.is.null').order('start_time', { ascending: false }).limit(limit)
  if (error) throw error
  let filled = 0
  for (const s of data ?? []) {
    const w = await hooks.weatherFor(userId, s.start_time, s.duration_s).catch(() => null)
    // store an explicit "unavailable" marker so we do not retry forever
    await admin.from('sessions').update({ weather: w ?? { unavailable: true, v: 2 } }).eq('id', s.id)
    if (w) { filled++; await recomputeMetrics(userId, s.id) }
  }
  return { filled, remaining: Math.max(0, (count ?? 0) - (data?.length ?? 0)) }
}

// Daily signals ---------------------------------------------------------------------

function hrDaysFrom(raw: Json): { date: string; samples: Json[] }[] {
  const list: Json[] = Array.isArray(raw) ? raw : raw ? [raw] : []
  return list.filter((d) => d?.date).map((d) => ({ date: String(d.date), samples: d.heart_rate_samples ?? d.samples ?? [] }))
}

/** Daytime HR, cardio load status, activity and (if the watch supports it) skin temperature for a date range. */
export async function syncDailySignals(userId: string, token: string, from: string, to: string) {
  const out = { hrDays: 0, loadDays: 0, activityDays: 0, skinDays: 0 }
  const up = async (rows: Json[]) => {
    if (!rows.length) return
    const { error } = await admin.from('recovery_daily').upsert(rows.map((r) => ({ user_id: userId, ...r })), { onConflict: 'user_id,date', defaultToNull: false })
    if (error) throw new Error(error.message)
  }
  // Continuous heart rate (range; fall back to per-day for short ranges)
  let hr = hrDaysFrom(await polar.listContinuousHr(token, from, to).catch(() => null))
  if (!hr.length && Date.parse(to) - Date.parse(from) <= 2 * 86_400_000) {
    for (let d = from; d <= to; d = addDays(d, 1)) hr.push(...hrDaysFrom(await polar.getContinuousHr(token, d).catch(() => null)))
  }
  hr = hr.filter((d) => d.date >= from && d.date <= to)
  const hrRows = hr.map((d) => ({ date: d.date, ...(() => { const x = daytimeHr(d.samples); return { day_hr_rest: x?.rest ?? null, day_hr_avg: x?.avg ?? null, day_hr_samples: x?.samples ?? 0 } })() }))
  await up(hrRows); out.hrDays = hrRows.filter((r) => r.day_hr_rest != null).length

  // Cardio load status (last 28 days)
  const loads = (await polar.listCardioLoad(token).catch(() => [])).filter((l: Json) => l?.date >= from && l?.date <= to)
  await up(loads.map((l: Json) => ({
    date: l.date, cardio_load: l.cardio_load ?? null, strain: l.strain ?? null, tolerance: l.tolerance ?? null,
    load_ratio: l.cardio_load_ratio ?? null, load_status: l.cardio_load_status && l.cardio_load_status !== 'LOAD_STATUS_NOT_AVAILABLE' ? l.cardio_load_status : null,
  })))
  out.loadDays = loads.length

  // Daily activity (steps, active time)
  const acts = await polar.listActivities(token, from, to).catch(() => [])
  const actRows = acts.map((a: Json) => ({
    date: String(a.start_time ?? a.date ?? '').slice(0, 10), steps: a.steps ?? null, active_time_s: a.active_duration ? parseIsoDuration(a.active_duration) : null,
  })).filter((r: Json) => /^\d{4}-\d{2}-\d{2}$/.test(r.date))
  await up(actRows); out.activityDays = actRows.length

  // Skin temperature (Elixir; not all watches)
  const skin = await polar.listSkinTemperature(token, from, to)
  const skinList: Json[] = Array.isArray(skin) ? skin : skin?.data ?? skin?.skin_temperatures ?? []
  const skinRows = skinList.map((s: Json) => ({ date: String(s.sleep_date ?? s.date ?? '').slice(0, 10), skin_temp_dev: s.sleep_skin_temperature_deviation_celsius ?? s.deviation ?? null }))
    .filter((r: Json) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.skin_temp_dev != null)
  await up(skinRows); out.skinDays = skinRows.length
  return out
}

/** Fresh data for "Vandaag": last night's recovery and yesterday/today signals. Throttled to once per 20 min. */
export async function refreshToday(userId: string, token: string, today: string, force = false) {
  const { data: row } = await admin.from('recovery_daily').select('refreshed_at').eq('user_id', userId).eq('date', today).maybeSingle()
  if (!force && row?.refreshed_at && Date.now() - Date.parse(row.refreshed_at) < 20 * 60_000) return { skipped: true }
  const yesterday = addDays(today, -1)
  const [nr, sleep] = await Promise.all([polar.getNightlyRecharge(token, today).catch(() => null), polar.getSleep(token, today).catch(() => null)])
  await storeRecovery(userId, today, nr, sleep)
  const signals = await syncDailySignals(userId, token, yesterday, today)
  await admin.from('recovery_daily').upsert({ user_id: userId, date: today, refreshed_at: new Date().toISOString() }, { onConflict: 'user_id,date', defaultToNull: false })
  return { skipped: false, nightlyRecharge: !!nr, sleep: !!sleep, ...signals }
}
