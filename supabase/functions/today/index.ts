// Fresh data for the Today screen.
//   POST { action: "refresh", force? }  (user JWT) → pulls last night's recovery + daytime HR, load status and activity from Polar
//   POST { action: "backfill" }         (user JWT) → 28 days of daily signals (for baselines)
import { admin, handle, HttpError, json, requireUser } from '../_shared/server.ts'
import { refreshToday, syncDailySignals } from '../_shared/ingest.ts'
import { addDays } from '../_shared/core/metrics.ts'
import { localDateTime } from '../_shared/core/weather.ts'

Deno.serve(handle(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
  const userId = await requireUser(req)
  const body = await req.json().catch(() => ({}))
  const { data } = await admin.rpc('srv_get_polar_token', { p_user: userId })
  const t = (data as { access_token: string }[])[0]
  if (!t) return json({ linked: false })
  const today = localDateTime(new Date().toISOString(), 'Europe/Amsterdam').slice(0, 10)
  if (body.action === 'refresh') return json({ linked: true, ...(await refreshToday(userId, t.access_token, today, !!body.force)) })
  if (body.action === 'backfill') return json({ linked: true, ...(await syncDailySignals(userId, t.access_token, addDays(today, -27), today)) })
  throw new HttpError(400, 'onbekende actie')
}))
