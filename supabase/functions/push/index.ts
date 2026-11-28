// Push notifications.
//   GET                             → { publicKey } (VAPID public key, public by design)
//   POST { action: "test" }         (user JWT) → sends a test message to all of the user's devices
//   POST { action: "reminders" }    (secret key, every 15 min via pg_cron) → inhaler reminders before planned sessions
import { admin, handle, HttpError, json, requireSecret, requireUser } from '../_shared/server.ts'
import { pushConfigured, sendOnce, sendToUser, vapidPublicKey } from '../_shared/push.ts'
import { localDateTime } from '../_shared/core/weather.ts'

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

Deno.serve(handle(async (req) => {
  if (req.method === 'GET') return json({ publicKey: vapidPublicKey(), configured: pushConfigured() })
  if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
  const body = await req.clone().json().catch(() => ({}))
  if (body.action === 'reminders') { requireSecret(req); return json(await reminders()) }
  const userId = await requireUser(req)
  if (body.action === 'test') {
    const n = await sendToUser(userId, { title: 'Coach', body: 'Meldingen werken. Je krijgt een bericht na elke training.', url: '', tag: 'test' })
    return json({ sent: n })
  }
  throw new HttpError(400, 'onbekende actie')
}))
