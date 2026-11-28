// Open-Meteo client (no API key, no personal data: only coordinates and dates).
import { localDateTime, pickAir, pickHour, type AirHourly, type Hourly, type WeatherAt } from './core/weather.ts'

const VARS = 'temperature_2m,apparent_temperature,relative_humidity_2m,dew_point_2m,wind_speed_10m,precipitation'
const AIR_VARS = 'european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,grass_pollen,birch_pollen,alder_pollen,mugwort_pollen,ragweed_pollen'
const airCache = new Map<string, AirHourly | null>()

/** Hourly air quality + pollen (CAMS Europe via Open-Meteo; history from 2013). */
export async function airFor(lat: number, lon: number, date: string): Promise<AirHourly | null> {
  const key = `${lat}:${lon}:${date}`
  if (airCache.has(key)) return airCache.get(key)!
  const u = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=${AIR_VARS}&timezone=Europe%2FAmsterdam&start_date=${date}&end_date=${date}&domains=cams_europe`
  try {
    const res = await fetch(u)
    const h = res.ok ? ((await res.json()).hourly as AirHourly) : null
    airCache.set(key, h)
    return h
  } catch { return null }
}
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
    if (w) {
      w.air = pickAir(await airFor(lat, lon, date), local)
      return w
    }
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
