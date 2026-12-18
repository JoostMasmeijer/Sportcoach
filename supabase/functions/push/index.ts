// Push notifications.
//   GET                             → { publicKey } (VAPID public key, public by design)
//   POST { action: "test" }         (user JWT) → sends a test message to all of the user's devices
//   POST { action: "reminders" }    (secret key, every 15 min via pg_cron) → inhaler reminders before planned sessions
import { admin, handle, HttpError, json, requireSecret, requireUser } from '../_shared/server.ts'
import { pushConfigured, sendOnce, sendToUser, vapidPublicKey } from '../_shared/push.ts'
import { localDateTime } from '../_shared/core/weather.ts'
import { healthSignals, type HealthDay } from '../_shared/core/health.ts'
import { refreshToday } from '../_shared/ingest.ts'
import { addDays } from '../_shared/core/metrics.ts'
import { weekReview } from '../_shared/core/adherence.ts'
import { weekStart } from '../_shared/core/weekly.ts'

const TYPE_NL: Record<string, string> = {
  easy: 'easy run', long: 'lange duurloop', interval: 'intervallen', tempo: 'tempoloop', race: 'wedstrijd', football: 'voetbal', other: 'training',
}

async function reminders() {
  const { data: users } = await admin.from('settings').select('user_id, timezone, inhaler_reminder_minutes').eq('inhaler_reminder_enabled', true)
  let sent = 0
  for (const u of users ?? []) {
    const now = localDateTime(new Date().toISOString(), u.timezone ?? 'Europe/Amsterdam')
    const today = now.slice(0, 10)
    const nowMin = Number(now.slice(11, 13)) * 60 + Number(now.slice(14, 16))
    const { data: planned } = await admin.from('planned_sessions').select('id, type, planned_time, distance_m, target_hr_min, target_hr_max')
      .eq('user_id', u.user_id).eq('date', today).not('planned_time', 'is', null).neq('type', 'rest')
    for (const p of planned ?? []) {
      const [h, m] = String(p.planned_time).split(':').map(Number)
      const at = h * 60 + m - (u.inhaler_reminder_minutes ?? 30)
      if (nowMin < at || nowMin > at + 25) continue // cron runs every 15 min
      const what = `${TYPE_NL[p.type] ?? 'training'}${p.distance_m ? ` ${(Number(p.distance_m) / 1000).toFixed(1).replace('.', ',')} km` : ''}`
      const hr = p.target_hr_min || p.target_hr_max ? ` · doel ${p.target_hr_min ?? ''}–${p.target_hr_max ?? ''} bpm` : ''
      if (await sendOnce(u.user_id, 'inhaler', p.id, {
        title: 'Pufje vóór de training', body: `Om ${String(p.planned_time).slice(0, 5)}: ${what}${hr}.`, url: '', tag: `inhaler-${p.id}`,
      })) sent++
    }
  }
  return { sent }
}

// deno-lint-ignore no-explicit-any
const toDay = (r: any): HealthDay => ({
  date: r.date, status: r.status, nrStatus: r.nightly_recharge_status, hrv: r.hrv_avg_ms != null ? Number(r.hrv_avg_ms) : null,
  nightHr: r.resting_hr, breathingRate: r.breathing_rate != null ? Number(r.breathing_rate) : null, sleepS: r.sleep_duration_s,
  dayHrRest: r.day_hr_rest, loadStatus: r.load_status,
})

/** Morning health check at the user's chosen time (default mode: only when something changed). */
async function morningChecks() {
  const { data: users } = await admin.from('settings').select('user_id, timezone, morning_check_time, morning_check_mode').not('morning_check_time', 'is', null)
  let sent = 0
  for (const u of users ?? []) {
    const now = localDateTime(new Date().toISOString(), u.timezone ?? 'Europe/Amsterdam')
    const today = now.slice(0, 10)
    const nowMin = Number(now.slice(11, 13)) * 60 + Number(now.slice(14, 16))
    const [h, m] = String(u.morning_check_time).split(':').map(Number)
    if (nowMin < h * 60 + m || nowMin > h * 60 + m + 25) continue
    const { data: done } = await admin.from('notifications_sent').select('id').eq('user_id', u.user_id).eq('kind', 'morning').eq('ref', today).maybeSingle()
    if (done) continue
    // fresh data from Polar first
    const { data: tok } = await admin.rpc('srv_get_polar_token', { p_user: u.user_id })
    const t = (tok as { access_token: string }[])[0]
    if (t) await refreshToday(u.user_id, t.access_token, today, true).catch((e) => console.error('morning refresh', e))
    const { data: rows } = await admin.from('recovery_daily').select('*').eq('user_id', u.user_id).gte('date', addDays(today, -29)).order('date')
    const all = (rows ?? []).map(toDay)
    const h1 = healthSignals(all.find((d) => d.date === today) ?? null, all.find((d) => d.date === addDays(today, -1)) ?? null,
      all.filter((d) => d.date < addDays(today, -1)))
    if (!h1.changed && u.morning_check_mode !== 'daily') { await admin.from('notifications_sent').insert({ user_id: u.user_id, kind: 'morning', ref: today }); continue }
    const body = h1.changed ? `${h1.signals.slice(0, 2).map((x) => x.text).join(' ')} ${h1.advice}` : h1.advice
    if (await sendOnce(u.user_id, 'morning', today, { title: h1.title, body, url: '', tag: `morning-${today}` })) sent++
  }
  return sent
}

/** Sunday 20:00 (local): weekly review with a link to plan next week with the coach. */
async function weeklyReviews() {
  const { data: users } = await admin.from('settings').select('user_id, timezone')
  let sent = 0
  for (const u of users ?? []) {
    const now = localDateTime(new Date().toISOString(), u.timezone ?? 'Europe/Amsterdam')
    const today = now.slice(0, 10)
    const dow = new Date(`${today}T12:00:00Z`).getUTCDay() // 0 = Sunday
    const nowMin = Number(now.slice(11, 13)) * 60 + Number(now.slice(14, 16))
    if (dow !== 0 || nowMin < 20 * 60 || nowMin > 20 * 60 + 25) continue
    const start = weekStart(today)
    const { data: plan } = await admin.from('week_plans').select('id').eq('user_id', u.user_id).eq('week_start', start).maybeSingle()
    const { data: planned } = plan ? await admin.from('planned_sessions').select('date, type, session_id').eq('week_plan_id', plan.id) : { data: [] }
    const { data: rows } = await admin.from('sessions').select('local_date, sport, distance_m, session_metrics(plan_match), session_log(complaint)').eq('user_id', u.user_id).gte('local_date', start).lte('local_date', today)
    // deno-lint-ignore no-explicit-any
    const one = (v: any) => (Array.isArray(v) ? v[0] ?? null : v ?? null)
    // deno-lint-ignore no-explicit-any
    const sessions = (rows ?? []).map((r: any) => ({ localDate: r.local_date, sport: r.sport, distanceM: r.distance_m != null ? Number(r.distance_m) : null, planMatch: one(r.session_metrics)?.plan_match ?? null, complaint: one(r.session_log)?.complaint ?? null }))
    // deno-lint-ignore no-explicit-any
    const plannedRows = (planned ?? []).map((p: any) => ({ date: p.date, type: p.type, done: !!p.session_id || sessions.some((x: any) => x.localDate === p.date && (p.type === 'football' ? x.sport === 'football' : x.sport === 'running')) }))
    const r = weekReview(start, addDays(start, 6), plannedRows, sessions)
    if (await sendOnce(u.user_id, 'week', start, { title: 'Je week in het kort', body: `${r.summary}. Tik om volgende week met je coach te plannen.`, url: 'training?weekafsluiting=1', tag: `week-${start}` })) sent++
  }
  return sent
}

Deno.serve(handle(async (req) => {
  if (req.method === 'GET') return json({ publicKey: vapidPublicKey(), configured: pushConfigured() })
  if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
  const body = await req.clone().json().catch(() => ({}))
  if (body.action === 'reminders') { requireSecret(req); const r = await reminders(); return json({ ...r, morning: await morningChecks().catch((e) => { console.error(e); return -1 }), week: await weeklyReviews().catch((e) => { console.error(e); return -1 }) }) }
  const userId = await requireUser(req)
  if (body.action === 'test') {
    const n = await sendToUser(userId, { title: 'Coach', body: 'Meldingen werken. Je krijgt een bericht na elke training.', url: '', tag: 'test' })
    return json({ sent: n })
  }
  throw new HttpError(400, 'onbekende actie')
}))
