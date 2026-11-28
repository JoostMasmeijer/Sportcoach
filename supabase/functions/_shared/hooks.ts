// Wires optional features into ingest without import cycles.
import { hooks, loadSettings } from './ingest.ts'
import { weatherForSession } from './weather.ts'
import { notifySession } from './push.ts'

hooks.weatherFor = async (userId, startIso, durationS) => {
  const s = await loadSettings(userId)
  if (s.latitude == null || s.longitude == null) return null
  return await weatherForSession(s.latitude, s.longitude, startIso, durationS, s.timezone)
}

hooks.notifySession = notifySession
