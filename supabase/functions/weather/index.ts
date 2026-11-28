// Weather for the app (Open-Meteo, only coordinates are sent).
//   POST { action: "forecast", date, time? }  → hourly forecast + the hour of the planned session + advice
//   POST { action: "backfill" }               → fill weather for older sessions (20 per call)
import { admin, handle, HttpError, json, requireUser } from '../_shared/server.ts'
import { backfillWeather, loadSettings } from '../_shared/ingest.ts'
import { airFor, forecastDay } from '../_shared/weather.ts'
import { pickAir, pickHour, weatherAdvice } from '../_shared/core/weather.ts'
import '../_shared/hooks.ts'

Deno.serve(handle(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
  const userId = await requireUser(req)
  const body = await req.json().catch(() => ({}))
  if (body.action === 'forecast') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date ?? '')) throw new HttpError(400, 'Ongeldige datum.')
    const s = await loadSettings(userId)
    if (s.latitude == null || s.longitude == null) return json({ available: false, reason: 'Geen locatie ingesteld.' })
    const h = await forecastDay(s.latitude, s.longitude, body.date)
    if (!h) return json({ available: false, reason: 'Geen voorspelling beschikbaar.' })
    const time = /^\d{2}:\d{2}/.test(body.time ?? '') ? body.time.slice(0, 5) : null
    const at = time ? pickHour(h, `${body.date}T${time}`, 'forecast') : null
    if (at) at.air = pickAir(await airFor(s.latitude, s.longitude, body.date), `${body.date}T${time}`)
    const { data: r } = await admin.from('rules').select('config').eq('user_id', userId).maybeSingle()
    const heat = Number(r?.config?.heatThresholdC ?? 18)
    return json({ available: true, hourly: h, at, advice: at ? weatherAdvice(at, heat) : null })
  }
  if (body.action === 'backfill') return json(await backfillWeather(userId, 20))
  throw new HttpError(400, 'onbekende actie')
}))
