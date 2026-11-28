// Open-Meteo client (no API key, no personal data: only coordinates and dates).
import { localDateTime, pickHour, type Hourly, type WeatherAt } from './core/weather.ts'

const VARS = 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,precipitation'
const cache = new Map<string, Hourly | null>()

async function hourlyFor(lat: number, lon: number, date: string, kind: 'forecast' | 'archive'): Promise<Hourly | null> {
  const key = `${kind}:${lat}:${lon}:${date}`
  if (cache.has(key)) return cache.get(key)!
  const base = kind === 'forecast' ? 'https://api.open-meteo.com/v1/forecast' : 'https://archive-api.open-meteo.com/v1/archive'
  const u = `${base}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=${VARS}&timezone=Europe%2FAmsterdam&start_date=${date}&end_date=${date}&wind_speed_unit=kmh`
  try {
    const res = await fetch(u)
    const h = res.ok ? ((await res.json()).hourly as Hourly) : null
    cache.set(key, h)
    return h
  } catch {
    return null
  }
}

/** Weather at a local date-time ("YYYY-MM-DDTHH:mm"). Recent/future → forecast API; older → archive. */
export async function weatherAtLocal(lat: number, lon: number, local: string): Promise<WeatherAt | null> {
  const date = local.slice(0, 10)
  const ageDays = (Date.now() - Date.parse(`${date}T12:00:00Z`)) / 86_400_000
  const order: ('forecast' | 'archive')[] = ageDays > 60 ? ['archive', 'forecast'] : ['forecast', 'archive']
  for (const kind of order) {
    const h = await hourlyFor(lat, lon, date, kind)
    const w = h ? pickHour(h, local, kind) : null
    if (w) return w
  }
  return null
}

/** Weather at the middle of a session. */
export function weatherForSession(lat: number, lon: number, startIso: string, durationS: number, tz = 'Europe/Amsterdam') {
  const mid = new Date(Date.parse(startIso) + (durationS * 1000) / 2).toISOString()
  return weatherAtLocal(lat, lon, localDateTime(mid, tz))
}

/** Hourly forecast for one day (for the Today screen). */
export function forecastDay(lat: number, lon: number, date: string): Promise<Hourly | null> {
  return hourlyFor(lat, lon, date, 'forecast')
}
