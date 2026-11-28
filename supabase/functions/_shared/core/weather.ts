// Weather helpers (pure). Data comes from Open-Meteo; only coordinates are sent.

export interface AirAt {
  european_aqi: number | null // 0–20 good, 20–40 fair, 40–60 moderate, 60–80 poor, 80–100 very poor, >100 extremely poor
  pm2_5: number | null // µg/m³
  pm10: number | null
  no2: number | null
  o3: number | null
  pollen: { grass: number | null; birch: number | null; alder: number | null; mugwort: number | null; ragweed: number | null } // grains/m³
}

export interface WeatherAt {
  v?: number // data version (2 = with dew point + air quality)
  temp_c: number | null
  feels_like_c: number | null
  humidity_pct: number | null
  dew_point_c?: number | null
  wind_kmh: number | null
  precip_mm: number | null
  hour: string // local "YYYY-MM-DDTHH:00"
  source: 'forecast' | 'archive'
  air?: AirAt | null
}

export interface AirHourly {
  time: string[]
  european_aqi?: (number | null)[]; pm2_5?: (number | null)[]; pm10?: (number | null)[]
  nitrogen_dioxide?: (number | null)[]; ozone?: (number | null)[]
  grass_pollen?: (number | null)[]; birch_pollen?: (number | null)[]; alder_pollen?: (number | null)[]
  mugwort_pollen?: (number | null)[]; ragweed_pollen?: (number | null)[]
}

export function pickAir(h: AirHourly | null, localDateTime: string): AirAt | null {
  if (!h?.time?.length) return null
  const target = Date.parse(`${localDateTime.slice(0, 16)}:00Z`)
  let best = -1, bestD = Infinity
  h.time.forEach((t, i) => { const d = Math.abs(Date.parse(`${t}:00Z`) - target); if (d < bestD) { bestD = d; best = i } })
  if (best < 0 || bestD > 3 * 3600_000) return null
  const g = (a?: (number | null)[]) => (a?.[best] == null ? null : Math.round(a[best]! * 10) / 10)
  const air: AirAt = {
    european_aqi: g(h.european_aqi), pm2_5: g(h.pm2_5), pm10: g(h.pm10), no2: g(h.nitrogen_dioxide), o3: g(h.ozone),
    pollen: { grass: g(h.grass_pollen), birch: g(h.birch_pollen), alder: g(h.alder_pollen), mugwort: g(h.mugwort_pollen), ragweed: g(h.ragweed_pollen) },
  }
  return air.european_aqi == null && air.pm2_5 == null ? null : air
}

/** Plain-language air quality label (EEA bands). */
export function aqiLabel(aqi: number | null | undefined): string | null {
  if (aqi == null) return null
  return aqi <= 20 ? 'goed' : aqi <= 40 ? 'redelijk' : aqi <= 60 ? 'matig' : aqi <= 80 ? 'slecht' : aqi <= 100 ? 'zeer slecht' : 'extreem slecht'
}

/** Highest pollen type and a rough level (grains/m³; thresholds differ per type, these are indicative). */
export function pollenSummary(p: AirAt['pollen'] | null | undefined): { type: string; value: number; level: 'geen' | 'laag' | 'matig' | 'hoog' } | null {
  if (!p) return null
  const NL: Record<string, string> = { grass: 'gras', birch: 'berk', alder: 'els', mugwort: 'bijvoet', ragweed: 'ambrosia' }
  const HIGH: Record<string, number> = { grass: 50, birch: 100, alder: 100, mugwort: 30, ragweed: 20 }
  const top = Object.entries(p).filter(([, v]) => v != null).sort((a, b) => (b[1]! / HIGH[b[0]]) - (a[1]! / HIGH[a[0]]))[0]
  if (!top) return null
  const [k, v] = top as [string, number]
  const r = v / HIGH[k]
  return { type: NL[k], value: Math.round(v), level: v < 1 ? 'geen' : r < 0.2 ? 'laag' : r < 1 ? 'matig' : 'hoog' }
}

export interface Hourly {
  time: string[]
  temperature_2m: (number | null)[]
  apparent_temperature: (number | null)[]
  dew_point_2m?: (number | null)[]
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
    v: 2, temp_c: r(h.temperature_2m[best]), feels_like_c: r(h.apparent_temperature[best]),
    humidity_pct: r(h.relative_humidity_2m[best]), dew_point_c: r(h.dew_point_2m?.[best]), wind_kmh: r(h.wind_speed_10m[best]),
    precip_mm: r(h.precipitation?.[best]), hour: h.time[best], source,
  }
}

/** Short Dutch advice for running in this weather (null when unremarkable). */
export function weatherAdvice(w: Pick<WeatherAt, 'temp_c' | 'feels_like_c' | 'humidity_pct' | 'wind_kmh'> & { air?: AirAt | null }, heatThresholdC: number): string | null {
  const t = w.temp_c, f = w.feels_like_c ?? w.temp_c
  const parts: string[] = []
  if (t != null && t > 25) parts.push(`Heet (${Math.round(t)} °C): je hartslag ligt bij hetzelfde tempo duidelijk hoger. Loop op hartslag, niet op tempo, kies de koelste tijd en neem water mee.`)
  else if (t != null && t > heatThresholdC) parts.push(`Warm (${Math.round(t)} °C${w.humidity_pct != null && w.humidity_pct > 70 ? `, ${Math.round(w.humidity_pct)} % vocht` : ''}): verwacht een hogere hartslag bij hetzelfde tempo; loop op hartslag.`)
  else if (f != null && f < 3) parts.push(`Koud (gevoel ${Math.round(f)} °C): koude lucht kan je ademhaling prikkelen; warm rustig in en adem door een buff of sjaal.`)
  if (w.wind_kmh != null && w.wind_kmh >= 30) parts.push(`Veel wind (${Math.round(w.wind_kmh)} km/u): tempo zegt minder, let op je hartslag.`)
  const aqi = w.air?.european_aqi
  if (aqi != null && aqi > 60) parts.push(`Luchtkwaliteit ${aqiLabel(aqi)} (index ${Math.round(aqi)}): houd het rustig en je pufje bij de hand.`)
  const pol = pollenSummary(w.air?.pollen)
  if (pol?.level === 'hoog') parts.push(`Veel ${pol.type}pollen in de lucht: houd je pufje bij de hand.`)
  return parts.length ? parts.join(' ') : null
}

/** Local wall-clock time of a UTC instant in a time zone, as "YYYY-MM-DDTHH:mm". */
export function localDateTime(utcIso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(utcIso))
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`
}
