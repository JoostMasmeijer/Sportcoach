// Weather helpers (pure). Data comes from Open-Meteo; only coordinates are sent.

export interface WeatherAt {
  temp_c: number | null
  feels_like_c: number | null
  humidity_pct: number | null
  wind_kmh: number | null
  precip_mm: number | null
  hour: string // local "YYYY-MM-DDTHH:00"
  source: 'forecast' | 'archive'
}

export interface Hourly {
  time: string[]
  temperature_2m: (number | null)[]
  apparent_temperature: (number | null)[]
  relative_humidity_2m: (number | null)[]
  wind_speed_10m: (number | null)[]
  precipitation?: (number | null)[]
}

/** Pick the hour closest to a local time "YYYY-MM-DDTHH:mm". */
export function pickHour(h: Hourly, localDateTime: string, source: WeatherAt['source']): WeatherAt | null {
  if (!h?.time?.length) return null
  const target = Date.parse(`${localDateTime.slice(0, 16)}:00Z`)
  let best = -1, bestD = Infinity
  h.time.forEach((t, i) => {
    const d = Math.abs(Date.parse(`${t}:00Z`) - target)
    if (d < bestD && h.temperature_2m[i] != null) { bestD = d; best = i }
  })
  if (best < 0 || bestD > 3 * 3600_000) return null
  const r = (v: number | null | undefined) => (v == null ? null : Math.round(v * 10) / 10)
  return {
    temp_c: r(h.temperature_2m[best]), feels_like_c: r(h.apparent_temperature[best]),
    humidity_pct: r(h.relative_humidity_2m[best]), wind_kmh: r(h.wind_speed_10m[best]),
    precip_mm: r(h.precipitation?.[best]), hour: h.time[best], source,
  }
}

/** Short Dutch advice for running in this weather (null when unremarkable). */
export function weatherAdvice(w: Pick<WeatherAt, 'temp_c' | 'feels_like_c' | 'humidity_pct' | 'wind_kmh'>, heatThresholdC: number): string | null {
  const t = w.temp_c, f = w.feels_like_c ?? w.temp_c
  const parts: string[] = []
  if (t != null && t > 25) parts.push(`Heet (${Math.round(t)} °C): je hartslag ligt bij hetzelfde tempo duidelijk hoger. Loop op hartslag, niet op tempo, kies de koelste tijd en neem water mee.`)
  else if (t != null && t > heatThresholdC) parts.push(`Warm (${Math.round(t)} °C${w.humidity_pct != null && w.humidity_pct > 70 ? `, ${Math.round(w.humidity_pct)} % vocht` : ''}): verwacht een hogere hartslag bij hetzelfde tempo; loop op hartslag.`)
  else if (f != null && f < 3) parts.push(`Koud (gevoel ${Math.round(f)} °C): koude lucht kan je ademhaling prikkelen; warm rustig in en adem door een buff of sjaal.`)
  if (w.wind_kmh != null && w.wind_kmh >= 30) parts.push(`Veel wind (${Math.round(w.wind_kmh)} km/u): tempo zegt minder, let op je hartslag.`)
  return parts.length ? parts.join(' ') : null
}

/** Local wall-clock time of a UTC instant in a time zone, as "YYYY-MM-DDTHH:mm". */
export function localDateTime(utcIso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(utcIso))
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`
}
