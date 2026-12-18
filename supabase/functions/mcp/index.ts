// Remote MCP server for the Claude connector ("Coach").
// Auth: OAuth 2.1 with Supabase Auth as authorization server (discovery via
// withOAuthProtectedResource). Every query runs as the signed-in user, so Row
// Level Security limits the coach to this user's data. Read-only, except the
// explicit write tools (coach notes, week plan, coach profile, session log).
import 'jsr:@supabase/functions-js@2/edge-runtime.d.ts'
import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@^2.0.0'
import { pipeline } from 'npm:@supabase/middleware@1'
import { withOAuthProtectedResource, withSupabase } from 'npm:@supabase/server@^1.6.0'
import { z } from 'npm:zod@^4.3.6'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { recomputeMetrics } from '../_shared/ingest.ts'
import { addDays } from '../_shared/core/metrics.ts'
import { lowShareSignal, oneVariableGuard, plannedFootballConflicts, summarizeWeek, weekStart, type WeekSessionInput } from '../_shared/core/weekly.ts'
import { predictFinish } from '../_shared/core/riegel.ts'
import { shoeStatus } from '../_shared/core/shoes.ts'
import { mergeRules } from '../_shared/core/rules.ts'
import { aqiLabel, localDateTime, pickAir, pickHour, pollenSummary, weatherAdvice } from '../_shared/core/weather.ts'
import { airFor, forecastDay } from '../_shared/weather.ts'
import type { PlannedSession, PlanType } from '../_shared/core/types.ts'
import { analyzeBreathing, breathingRowFrom } from '../_shared/core/breathing.ts'
import { adherenceMeter } from '../_shared/core/adherence.ts'
import '../_shared/hooks.ts'

// deno-lint-ignore no-explicit-any
type Json = any

const ok = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] })
const fail = (message: string) => ({ content: [{ type: 'text' as const, text: JSON.stringify({ error: message }) }], isError: true })
const today = () => localDateTime(new Date().toISOString(), 'Europe/Amsterdam').slice(0, 10)
const r1 = (v: unknown) => (v == null ? null : Math.round(Number(v) * 10) / 10)
const must = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data }
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')

const SESSION_COLS = 'id, sport, local_date, start_time, duration_s, distance_m, hr_avg, hr_max, pace_s_per_km, cardio_load, hr_source, weather, shoe_id, session_metrics(intensity_class, zone_seconds, low_share, decoupling_pct, aerobic_efficiency, pace_at_easy_hr, heat_flag, plan_match, warnings, bottom_line), session_log(feeling, breathing, inhaler_before, complaint, complaint_location, note)'

const one = (v: Json) => (Array.isArray(v) ? v[0] ?? null : v ?? null)

function compactSession(s: Json, detail = false) {
  const m = one(s.session_metrics)
  const log = one(s.session_log)
  const w = s.weather && !s.weather.unavailable ? s.weather : null
  return {
    id: s.id, date: s.local_date, start: s.start_time, sport: s.sport,
    km: s.distance_m != null ? r1(Number(s.distance_m) / 1000) : null, min: Math.round(s.duration_s / 60),
    hr_avg: s.hr_avg, hr_max: s.hr_max,
    pace_per_km: s.pace_s_per_km ? `${Math.floor(s.pace_s_per_km / 60)}:${String(Math.round(s.pace_s_per_km % 60)).padStart(2, '0')}` : null,
    cardio_load: r1(s.cardio_load), class: m?.intensity_class ?? null,
    zones_min: m?.zone_seconds?.map((x: number) => Math.round(x / 60)) ?? null,
    low_share_pct: m?.low_share != null ? Math.round(m.low_share * 100) : null,
    drift_pct: r1(m?.decoupling_pct), heat: m?.heat_flag ?? false,
    weather: w ? {
      temp_c: w.temp_c, feels_like_c: w.feels_like_c, humidity_pct: w.humidity_pct, dew_point_c: w.dew_point_c ?? null, wind_kmh: w.wind_kmh,
      air_quality: w.air ? { label: aqiLabel(w.air.european_aqi), european_aqi: w.air.european_aqi, pm2_5: w.air.pm2_5, ozone: w.air.o3 } : null,
      pollen: w.air ? pollenSummary(w.air.pollen) : null,
    } : null,
    bottom_line: m?.bottom_line ?? null,
    warnings: (m?.warnings ?? []).map((x: Json) => (detail ? { level: x.level, message: x.message, data: x.data } : x.message)),
    log: log ? { feeling: log.feeling, breathing: log.breathing, inhaler_before: log.inhaler_before, complaint: log.complaint, complaint_location: log.complaint_location, note: log.note } : null,
    ...(detail ? { plan_vs_actual: m?.plan_match ?? null, hr_source: s.hr_source, aerobic_efficiency_m_per_beat: m?.aerobic_efficiency ?? null } : {}),
  }
}

function toWeekInput(s: Json): WeekSessionInput {
  const m = one(s.session_metrics)
  return {
    localDate: s.local_date, sport: s.sport, durationS: s.duration_s, distanceM: s.distance_m != null ? Number(s.distance_m) : null,
    cardioLoad: s.cardio_load != null ? Number(s.cardio_load) : null, intensityClass: m?.intensity_class ?? null,
    zoneSeconds: m?.zone_seconds ?? null, warnings: m?.warnings ?? [], complaint: one(s.session_log)?.complaint ?? null,
  }
}

const toCore = (p: Json): PlannedSession => ({
  date: p.date, type: p.type, distanceM: p.distance_m != null ? Number(p.distance_m) : null, durationS: p.duration_s,
  targetHrMin: p.target_hr_min, targetHrMax: p.target_hr_max,
})

async function planFor(db: SupabaseClient, week: string) {
  const plan = must(await db.from('week_plans').select('id, week_start, week_change, week_change_kind, notes, created_by').eq('week_start', week).maybeSingle()) as Json
  const planned = plan
    ? must(await db.from('planned_sessions').select('id, date, planned_time, type, distance_m, duration_s, target_hr_min, target_hr_max, notes, session_id').eq('week_plan_id', plan.id).order('date')) as Json[]
    : []
  return { plan, planned }
}

function buildServer(db: SupabaseClient, userId: string) {
  const server = new McpServer({ name: 'coach', version: '1.0.0' })
  const RO = { readOnlyHint: true, openWorldHint: false }

  server.registerTool('get_coach_brief', {
    title: 'Coach-briefing (start hier)',
    description: 'START EVERY CONVERSATION WITH THIS. One call with everything needed to coach consistently: the coach profile, open agreements (with status), any active injury/illness, goals, the last 14 days of sessions (compact), how well recent runs stuck to the plan, this week\'s plan and the latest recovery. Then fetch details with the other tools only when needed.',
    inputSchema: z.object({}), annotations: RO,
  }, async () => {
    const from = addDays(today(), -14)
    const [profile, agreements, health, goals, rows, notes, rec] = await Promise.all([
      db.from('coach_profile').select('markdown, version, updated_at').maybeSingle(),
      db.from('coach_agreements').select('id, text, status, review_on, created_at').eq('status', 'open').order('created_at'),
      db.from('health_events').select('id, kind, body_part, started_on, ended_on, note').order('started_on', { ascending: false }).limit(5),
      db.from('goals').select('distance_m, target_time_s, event_name, event_date, status, notes').eq('status', 'active'),
      db.from('sessions').select(SESSION_COLS).gte('local_date', addDays(today(), -42)).order('start_time'),
      db.from('coach_notes').select('created_at, type, text').order('created_at', { ascending: false }).limit(10),
      db.from('recovery_daily').select('date, status, nightly_recharge_status, hrv_avg_ms, resting_hr, breathing_rate, sleep_duration_s, day_hr_rest, load_status').gte('date', addDays(today(), -3)).order('date', { ascending: false }),
    ])
    const sess = (rows.data ?? []) as Json[]
    const adh = adherenceMeter(sess.map((x) => ({ localDate: x.local_date, sport: x.sport, distanceM: x.distance_m != null ? Number(x.distance_m) : null, planMatch: one(x.session_metrics)?.plan_match ?? null, complaint: one(x.session_log)?.complaint ?? null })))
    const week = await planFor(db, weekStart(today()))
    const activeHealth = ((health.data ?? []) as Json[]).filter((e) => !e.ended_on || e.ended_on > today())
    return ok({
      today: today(),
      coach_profile: profile.data?.markdown ?? '',
      open_agreements: agreements.data ?? [],
      injury_or_illness_active: activeHealth,
      goals: goals.data ?? [],
      plan_adherence: { text: adh.text, over_plan_count: adh.over, hint: adh.hint },
      this_week_plan: week,
      latest_recovery: rec.data ?? [],
      recent_notes: notes.data ?? [],
      last_14_days: sess.filter((x) => x.local_date >= from).map((x) => compactSession(x)),
    })
  })

  server.registerTool('set_agreement', {
    title: 'Afspraak vastleggen of bijwerken',
    description: 'Keep the list of running agreements with the athlete explicit (e.g. "max 9 km per run until the physio clears it", "no intervals for 2 weeks after the knee injury"). Add one with text (optionally review_on), or close one with id + status done/dropped. Agree on it with the athlete first; the athlete sees and can tick off this list in the app.',
    inputSchema: z.object({
      id: z.string().uuid().optional(), text: z.string().min(1).max(500).optional(),
      status: z.enum(['open', 'done', 'dropped']).optional(), review_on: dateSchema.optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ id, text, status, review_on }) => {
    if (id) {
      const patch: Json = {}
      if (text) patch.text = text
      if (review_on) patch.review_on = review_on
      if (status) { patch.status = status; patch.closed_at = status === 'open' ? null : new Date().toISOString() }
      return ok(must(await db.from('coach_agreements').update(patch).eq('id', id).select('id, text, status, review_on').single()))
    }
    if (!text) return fail('Give text to add an agreement, or id to update one.')
    return ok(must(await db.from('coach_agreements').insert({ user_id: userId, text, review_on: review_on ?? null, source: 'coach' }).select('id, text, status, review_on').single()))
  })

  server.registerTool('get_coach_profile', {
    title: 'Coachprofiel lezen',
    description: 'Returns the athlete\'s coach profile (markdown): background, health notes and preferences. Usually already included in get_coach_brief.',
    inputSchema: z.object({}), annotations: RO,
  }, async () => {
    const p = must(await db.from('coach_profile').select('markdown, version, updated_at').maybeSingle()) as Json
    return ok(p ?? { markdown: '', version: 0, note: 'No coach profile yet.' })
  })

  server.registerTool('get_coach_notes', {
    title: 'Coachnotities lezen',
    description: 'Earlier advice, decisions and observations recorded by the coach (newest first). Call this right after get_coach_profile to continue where the last conversation ended.',
    inputSchema: z.object({ since: dateSchema.optional().describe('Only notes from this date on'), limit: z.number().int().min(1).max(200).default(40) }),
    annotations: RO,
  }, async ({ since, limit }) => {
    let q = db.from('coach_notes').select('created_at, type, text').order('created_at', { ascending: false }).limit(limit)
    if (since) q = q.gte('created_at', since)
    return ok(must(await q))
  })

  server.registerTool('get_recent_sessions', {
    title: 'Recente trainingen',
    description: 'Overview of recent sessions (running, football, cycling, walking) with key numbers, metrics (intensity class, zones, drift, 80/20 share), weather, warnings and the athlete\'s session log. No raw samples.',
    inputSchema: z.object({ days: z.number().int().min(1).max(180).default(14) }), annotations: RO,
  }, async ({ days }) => {
    const rows = must(await db.from('sessions').select(SESSION_COLS).gte('local_date', addDays(today(), -days)).order('start_time', { ascending: false })) as Json[]
    return ok({ days, count: rows.length, sessions: rows.map((s) => compactSession(s)) })
  })

  server.registerTool('get_session_detail', {
    title: 'Trainingsdetail',
    description: 'Full detail of one session: laps, zones, drift, weather, warnings with underlying numbers, plan vs. actual and session log. Identify it by id, or by date (the first/only session that day, optionally filtered by sport). Set include_samples for a 1-minute HR/pace series.',
    inputSchema: z.object({
      id: z.string().uuid().optional(), date: dateSchema.optional(),
      sport: z.enum(['running', 'football', 'cycling', 'walking', 'other']).optional(),
      include_samples: z.boolean().default(false),
    }), annotations: RO,
  }, async ({ id, date, sport, include_samples }) => {
    if (!id && !date) return fail('Give id or date.')
    let q = db.from('sessions').select(SESSION_COLS).order('start_time')
    q = id ? q.eq('id', id) : q.eq('local_date', date!)
    if (sport) q = q.eq('sport', sport)
    const rows = must(await q) as Json[]
    if (!rows.length) return fail('No session found.')
    const s = rows[0]
    const laps = must(await db.from('session_laps').select('lap_index, distance_m, duration_s, pace_s_per_km, hr_avg, hr_max').eq('session_id', s.id).order('lap_index')) as Json[]
    const out: Json = {
      ...compactSession(s, true),
      other_sessions_that_day: rows.slice(1).map((x) => ({ id: x.id, sport: x.sport })),
      laps: laps.map((l) => ({ n: l.lap_index, km: r1(Number(l.distance_m) / 1000), sec: l.duration_s, pace_s_per_km: r1(l.pace_s_per_km), hr_avg: l.hr_avg, hr_max: l.hr_max })),
    }
    if (include_samples) {
      const sm = must(await db.from('session_samples').select('interval_s, t_s, hr, speed_kmh').eq('session_id', s.id).maybeSingle()) as Json
      if (sm) {
        const step = Math.max(1, Math.round(60 / sm.interval_s))
        out.samples_per_minute = sm.t_s.filter((_: number, i: number) => i % step === 0).map((t: number, k: number) => ({
          min: Math.round(t / 60), hr: sm.hr?.[k * step] ?? null, kmh: sm.speed_kmh?.[k * step] ?? null,
        }))
      }
    }
    return ok(out)
  })

  server.registerTool('get_week_summary', {
    title: 'Weekoverzicht',
    description: 'Summary of one ISO week (Mon–Sun): running volume, football load, 80/20 share (week and 4-week signal), warnings, complaints, the planned sessions, the week_change and the one-variable guard. Pass any date in that week; default is the current week.',
    inputSchema: z.object({ week: dateSchema.optional() }), annotations: RO,
  }, async ({ week }) => {
    const start = weekStart(week ?? today())
    const rows = must(await db.from('sessions').select(SESSION_COLS).gte('local_date', addDays(start, -21)).lte('local_date', addDays(start, 6))) as Json[]
    const inputs = rows.map(toWeekInput)
    const rules = mergeRules((must(await db.from('rules').select('config').maybeSingle()) as Json)?.config)
    const settings = must(await db.from('settings').select('football_days').maybeSingle()) as Json
    const [{ plan, planned }, prev] = await Promise.all([planFor(db, start), planFor(db, addDays(start, -7))])
    const fbDays: number[] = settings?.football_days ?? []
    const fbDates = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((_, i) => fbDays.includes(i + 1))
    const guard = oneVariableGuard(prev.planned.map(toCore), planned.map(toCore), plan?.week_change ?? null)
    const recovery = must(await db.from('recovery_daily').select('date, status').gte('date', start).lte('date', addDays(start, 6))) as Json[]
    const health = must(await db.from('health_events').select('kind, body_part, started_on, ended_on').or(`ended_on.is.null,ended_on.gte.${start}`)) as Json[]
    return ok({
      week_start: start, injury_or_illness: health, summary: summarizeWeek(start, inputs),
      low_share_4w_signal: lowShareSignal(inputs, start, rules.lowShareMin)?.message ?? null,
      week_change: plan?.week_change ?? null, week_change_kind: plan?.week_change_kind ?? null,
      one_variable_guard: guard?.message ?? null,
      football_conflicts: plannedFootballConflicts(planned.map(toCore), fbDates).map((w) => w.message),
      planned, recovery_days: recovery,
      sessions: rows.filter((s) => s.local_date >= start).map((s) => compactSession(s)),
    })
  })

  server.registerTool('get_trends', {
    title: 'Trends',
    description: 'Time series for one metric over N weeks. efficiency = easy-run pace (s/km) at the athlete\'s easy heart-rate band (lower = fitter; heat-flagged runs marked); drift = decoupling % per easy run; volume = weekly running km and football minutes; eighty_twenty = weekly low-intensity share; recovery = daily recovery status/HRV/sleep.',
    inputSchema: z.object({ metric: z.enum(['efficiency', 'drift', 'volume', 'eighty_twenty', 'recovery']), weeks: z.number().int().min(2).max(52).default(12) }),
    annotations: RO,
  }, async ({ metric, weeks }) => {
    const from = addDays(weekStart(today()), -7 * (weeks - 1))
    if (metric === 'recovery') {
      return ok(must(await db.from('recovery_daily').select('date, status, nightly_recharge_status, hrv_avg_ms, resting_hr, breathing_rate, sleep_duration_s, sleep_score, day_hr_rest, load_status, load_ratio').gte('date', from).order('date')))
    }
    const rows = must(await db.from('sessions').select(SESSION_COLS).gte('local_date', from).order('start_time')) as Json[]
    if (metric === 'efficiency' || metric === 'drift') {
      const pts = rows.map((s) => ({ s, m: one(s.session_metrics) }))
        .filter(({ s, m }) => s.sport === 'running' && (metric === 'efficiency' ? m?.pace_at_easy_hr != null : m?.intensity_class === 'easy' && m?.decoupling_pct != null))
        .map(({ s, m }) => ({ date: s.local_date, value: r1(metric === 'efficiency' ? m.pace_at_easy_hr : m.decoupling_pct), hr_avg: s.hr_avg, heat: m.heat_flag, temp_c: s.weather?.temp_c ?? null }))
      return ok({ metric, unit: metric === 'efficiency' ? 's/km at easy HR (lower is better)' : 'decoupling %', points: pts })
    }
    const inputs = rows.map(toWeekInput)
    const out = Array.from({ length: weeks }, (_, i) => summarizeWeek(addDays(from, 7 * i), inputs))
      .map((w) => metric === 'volume'
        ? { week: w.weekStart, run_km: w.runKm, runs: w.runCount, longest_km: w.longestRunKm, football_min: Math.round(w.footballDurationS / 60), football_load: w.footballLoad }
        : { week: w.weekStart, low_share_pct: w.lowShare != null ? Math.round(w.lowShare * 100) : null })
    return ok({ metric, weeks: out })
  })

  server.registerTool('get_recovery', {
    title: 'Herstel',
    description: 'Daily recovery from Polar (Nightly Recharge 1–6, HRV, night heart rate, night breathing rate, sleep), daytime resting heart rate (lowest 30 min while awake), steps, and Polar cardio load status (strain = 7-day load, tolerance = 28-day load), with the app\'s green/orange/red verdict, newest first.',
    inputSchema: z.object({ days: z.number().int().min(1).max(90).default(14) }), annotations: RO,
  }, async ({ days }) => ok(must(await db.from('recovery_daily')
    .select('date, status, status_reason, nightly_recharge_status, ans_charge, hrv_avg_ms, resting_hr, breathing_rate, sleep_duration_s, sleep_score, day_hr_rest, steps, load_status, strain, tolerance, load_ratio')
    .gte('date', addDays(today(), -days)).order('date', { ascending: false }))))

  server.registerTool('get_plan', {
    title: 'Weekplan lezen',
    description: 'The planned sessions and week_change of an ISO week (any date in the week; default current week), with links to completed sessions.',
    inputSchema: z.object({ week: dateSchema.optional() }), annotations: RO,
  }, async ({ week }) => {
    const start = weekStart(week ?? today())
    return ok({ week_start: start, ...(await planFor(db, start)) })
  })

  server.registerTool('get_goals', {
    title: 'Doelen',
    description: 'The athlete\'s goals with a predicted finish time (Riegel formula, an indication) and the recent session it is based on.',
    inputSchema: z.object({}), annotations: RO,
  }, async () => {
    const goals = must(await db.from('goals').select('id, distance_m, target_time_s, event_name, event_date, status, notes').order('event_date')) as Json[]
    const runs = must(await db.from('sessions').select(SESSION_COLS).eq('sport', 'running').gte('local_date', addDays(today(), -56))) as Json[]
    const efforts = runs.filter((s) => s.distance_m).map((s) => ({ id: s.id, localDate: s.local_date, distanceM: Number(s.distance_m), durationS: s.duration_s, intensityClass: one(s.session_metrics)?.intensity_class ?? null }))
    return ok(goals.map((g) => {
      const p = predictFinish(Number(g.distance_m), efforts)
      return { ...g, prediction: p ? { predicted_s: p.predictedS, quality: p.quality, based_on: { date: p.basedOn.localDate, km: r1(p.basedOn.distanceM / 1000), duration_s: p.basedOn.durationS, class: p.basedOn.intensityClass } } : null }
    }))
  })

  server.registerTool('get_shoes', {
    title: 'Schoenen',
    description: 'Running shoes with total km, maximum km and wear warnings.',
    inputSchema: z.object({}), annotations: RO,
  }, async () => {
    const shoes = must(await db.from('shoes').select('id, name, started_on, start_km, max_km, active, is_default')) as Json[]
    const runs = must(await db.from('sessions').select('shoe_id, distance_m').not('shoe_id', 'is', null)) as Json[]
    return ok(shoes.map((s) => {
      const logged = runs.filter((r) => r.shoe_id === s.id).reduce((a, r) => a + Number(r.distance_m ?? 0) / 1000, 0)
      const st = shoeStatus({ name: s.name, startKm: Number(s.start_km), maxKm: Number(s.max_km), loggedKm: logged }, [80, 100])
      return { ...s, km: st.km, pct: st.pct, warning: st.message }
    }))
  })

  server.registerTool('get_weather_forecast', {
    title: 'Weersverwachting',
    description: 'Hourly weather forecast (Open-Meteo) for the athlete\'s home location on a date, plus advice for running at a given time (heat, cold air for breathing, wind).',
    inputSchema: z.object({ date: dateSchema, time: z.string().regex(/^\d{2}:\d{2}$/).optional().describe('HH:MM local time of the planned run') }),
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, async ({ date, time }) => {
    const s = must(await db.from('settings').select('latitude, longitude').maybeSingle()) as Json
    if (s?.latitude == null) return fail('No home location set in the app.')
    const h = await forecastDay(Number(s.latitude), Number(s.longitude), date)
    if (!h) return fail('No forecast available for that date (max ~16 days ahead).')
    const rules = mergeRules((must(await db.from('rules').select('config').maybeSingle()) as Json)?.config)
    const at = time ? pickHour(h, `${date}T${time}`, 'forecast') : null
    if (at) at.air = pickAir(await airFor(Number(s.latitude), Number(s.longitude), date), `${date}T${time}`)
    const hours = h.time.map((t, i) => ({ hour: t.slice(11, 16), temp_c: h.temperature_2m[i], feels_like_c: h.apparent_temperature[i], humidity_pct: h.relative_humidity_2m[i], wind_kmh: h.wind_speed_10m[i], precip_mm: h.precipitation?.[i] ?? null }))
      .filter((x) => x.hour >= '06:00' && x.hour <= '22:00')
    return ok({ date, at, air_quality: at?.air ? aqiLabel(at.air.european_aqi) : null, pollen: at?.air ? pollenSummary(at.air.pollen) : null,
      advice: at ? weatherAdvice(at, rules.heatThresholdC) : null, hours })
  })

  server.registerTool('get_breathing_context', {
    title: 'Ademhaling en omstandigheden',
    description: 'Breathing score (session log, 1 = tight … 5 = free), inhaler use before training and complaints per session, together with temperature, humidity, dew point, air quality (European AQI, PM2.5) and pollen at that time, plus a grouped analysis. Use for questions about the athlete\'s lungs/asthma, weather and inhaler use. Descriptive only, not a diagnosis.',
    inputSchema: z.object({ days: z.number().int().min(7).max(365).default(90) }), annotations: RO,
  }, async ({ days }) => {
    const rows = must(await db.from('sessions').select(SESSION_COLS).gte('local_date', addDays(today(), -days)).order('start_time')) as Json[]
    const br = rows.map(breathingRowFrom)
    return ok({ days, analysis: analyzeBreathing(br), sessions: br.filter((r) => r.breathing != null || r.inhalerBefore != null || r.complaint) })
  })

  server.registerTool('get_health_status', {
    title: 'Blessure of ziekte',
    description: 'Current and recent injury/illness periods reported by the athlete (kind blessure/ziek, body part, since, ended_on = the day the athlete was fit again). While one is active (no end date), do not plan training; focus on recovery and the physio\'s advice. Check this before planning.',
    inputSchema: z.object({}), annotations: RO,
  }, async () => {
    const ev = must(await db.from('health_events').select('id, kind, body_part, started_on, ended_on, note').order('started_on', { ascending: false }).limit(20)) as Json[]
    return ok({ active: ev.filter((e) => !e.ended_on || e.ended_on > today()), recent: ev })
  })

  // ---- write tools ----
  server.registerTool('record_health_event', {
    title: 'Blessure of ziekte vastleggen',
    description: 'Start or end an injury/illness period when the athlete tells you about it. To start: kind + body_part (for an injury) + started_on. To end (athlete is fit again): id + ended_on. Confirm with the athlete before recording.',
    inputSchema: z.object({
      id: z.string().uuid().optional().describe('Existing period to end'),
      kind: z.enum(['blessure', 'ziek']).optional(), body_part: z.string().max(100).optional(),
      started_on: dateSchema.optional(), ended_on: dateSchema.optional(), note: z.string().max(1000).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ id, kind, body_part, started_on, ended_on, note }) => {
    if (id) {
      const patch: Json = {}
      if (ended_on) patch.ended_on = ended_on
      if (note) patch.note = note
      return ok(must(await db.from('health_events').update(patch).eq('id', id).select('id, kind, body_part, started_on, ended_on').single()))
    }
    if (!kind) return fail('Give kind (blessure/ziek) to start a period, or id to end one.')
    return ok(must(await db.from('health_events').insert({ user_id: userId, kind, body_part: body_part ?? null, started_on: started_on ?? today(), ended_on: ended_on ?? null, note: note ?? null }).select('id, kind, body_part, started_on').single()))
  })

  server.registerTool('add_coach_note', {
    title: 'Coachnotitie vastleggen',
    description: 'Record advice, a decision or an observation so the next conversation can build on it. Use after giving advice or agreeing on something with the athlete. Write it in Dutch, self-contained, with the date context.',
    inputSchema: z.object({ type: z.enum(['advies', 'besluit', 'observatie']), text: z.string().min(1).max(4000) }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ type, text }) => ok(must(await db.from('coach_notes').insert({ type, text, source: 'coach' }).select('id, created_at, type').single())))

  server.registerTool('set_week_plan', {
    title: 'Weekplan zetten',
    description: 'Write the planned sessions of one ISO week plus the single variable that changes this week (week_change). Refuses to replace an existing plan unless overwrite is true — only set overwrite after the athlete explicitly agreed to replace it. Types: easy, long, interval, tempo, race, football, rest, other.',
    inputSchema: z.object({
      week: dateSchema.describe('Any date in the target week'),
      week_change: z.string().max(300).describe('The one thing that changes vs. last week, e.g. "lange duurloop +1 km"'),
      week_change_kind: z.enum(['distance', 'frequency', 'intensity', 'long_run', 'none']).optional(),
      sessions: z.array(z.object({
        date: dateSchema, type: z.enum(['easy', 'long', 'interval', 'tempo', 'race', 'football', 'rest', 'other']),
        time: z.string().regex(/^\d{2}:\d{2}$/).optional(), distance_km: z.number().min(0).max(100).optional(),
        duration_min: z.number().min(0).max(600).optional(), target_hr_min: z.number().int().min(60).max(220).optional(),
        target_hr_max: z.number().int().min(60).max(220).optional(), notes: z.string().max(500).optional(),
      })).max(21),
      overwrite: z.boolean().default(false),
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  }, async ({ week, week_change, week_change_kind, sessions, overwrite }) => {
    const start = weekStart(week)
    const end = addDays(start, 6)
    const bad = sessions.find((s) => s.date < start || s.date > end)
    if (bad) return fail(`Session date ${bad.date} is outside the week ${start}..${end}.`)
    const existing = await planFor(db, start)
    if (existing.planned.length && !overwrite) {
      return fail(`Week ${start} already has ${existing.planned.length} planned sessions. Ask the athlete whether to replace them, then call again with overwrite=true.`)
    }
    const plan = must(await db.from('week_plans').upsert({ user_id: userId, week_start: start, week_change, week_change_kind: week_change_kind ?? null, created_by: 'coach' }, { onConflict: 'user_id,week_start' }).select('id').single()) as Json
    if (existing.planned.length) must(await db.from('planned_sessions').delete().eq('week_plan_id', plan.id))
    if (sessions.length) {
      must(await db.from('planned_sessions').insert(sessions.map((s) => ({
        week_plan_id: plan.id, user_id: userId, date: s.date, type: s.type as PlanType, planned_time: s.time ?? null,
        distance_m: s.distance_km != null ? Math.round(s.distance_km * 1000) : null, duration_s: s.duration_min != null ? Math.round(s.duration_min * 60) : null,
        target_hr_min: s.target_hr_min ?? null, target_hr_max: s.target_hr_max ?? null, notes: s.notes ?? null,
      }))))
    }
    const prev = await planFor(db, addDays(start, -7))
    const now = await planFor(db, start)
    const guard = oneVariableGuard(prev.planned.map(toCore), now.planned.map(toCore), week_change)
    return ok({ saved: true, week_start: start, sessions: now.planned.length, one_variable_guard: guard?.message ?? null })
  })

  server.registerTool('update_coach_profile', {
    title: 'Coachprofiel bijwerken',
    description: 'Replace the coach profile markdown with an updated version (the previous version is kept automatically). Only do this when the athlete agreed to the change; send the complete new text.',
    inputSchema: z.object({ markdown: z.string().min(1).max(100_000) }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  }, async ({ markdown }) => {
    const { data, error } = await db.rpc('coach_update_profile', { p_markdown: markdown })
    if (error) return fail(error.message)
    return ok({ saved: true, version: data })
  })

  server.registerTool('add_session_log', {
    title: 'Sessielog invullen',
    description: 'Fill in or update the athlete\'s log for a session: feeling (1–5), breathing (1–5), inhaler used before (yes/no), complaints/pain with location, note. Only fields given are changed. Identify the session by id or by date.',
    inputSchema: z.object({
      session_id: z.string().uuid().optional(), date: dateSchema.optional(),
      feeling: z.number().int().min(1).max(5).optional(), breathing: z.number().int().min(1).max(5).optional(),
      inhaler_before: z.boolean().optional(), complaint: z.string().max(500).optional(), complaint_location: z.string().max(200).optional(),
      note: z.string().max(2000).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ session_id, date, ...fields }) => {
    if (!session_id && !date) return fail('Give session_id or date.')
    let q = db.from('sessions').select('id, sport, local_date').order('start_time')
    q = session_id ? q.eq('id', session_id) : q.eq('local_date', date!)
    const rows = must(await q) as Json[]
    if (!rows.length) return fail('No session found.')
    if (rows.length > 1 && !session_id) return fail(`Multiple sessions that day: ${rows.map((r) => `${r.id} (${r.sport})`).join(', ')}. Pass session_id.`)
    const id = rows[0].id
    const patch = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))
    must(await db.from('session_log').upsert({ session_id: id, user_id: userId, ...patch }, { onConflict: 'session_id' }))
    const { bottomLine } = await recomputeMetrics(userId, id)
    return ok({ saved: true, session_id: id, bottom_line: bottomLine })
  })

  return server
}

Deno.serve(
  pipeline(
    [withOAuthProtectedResource(), withSupabase({ auth: 'user' })],
    // deno-lint-ignore no-explicit-any
    (req: Request, ctx: any) => {
      const userId = ctx.userClaims?.id ?? ctx.jwtClaims?.sub
      const handler = createMcpHandler(() => buildServer(ctx.supabase, userId))
      return handler.fetch(req)
    },
  ),
)
