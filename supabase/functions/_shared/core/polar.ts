// Mapping of Polar AccessLink v3 exercise JSON to our model. Pure functions.
import type { Lap, Series, Sport } from './types.ts'

// deno-lint-ignore no-explicit-any
type Json = any

/** Polar mixes "a-b" and "a_b" keys between endpoints; read either. */
export function pick(o: Json, key: string): Json {
  if (!o) return undefined
  return o[key] ?? o[key.replace(/_/g, '-')] ?? o[key.replace(/-/g, '_')]
}

/** ISO-8601 duration (e.g. "PT1H2M3.5S") → seconds */
export function parseIsoDuration(d: string | null | undefined): number {
  if (!d) return 0
  const m = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(d)
  if (!m) return 0
  const [, D, H, M, S] = m.map((x) => (x ? parseFloat(x) : 0))
  return Math.round(D * 86400 + H * 3600 + M * 60 + S)
}

const RUNNING = new Set([
  'RUNNING', 'ROAD_RUNNING', 'TRAIL_RUNNING', 'TREADMILL_RUNNING', 'TRACK_AND_FIELD_RUNNING',
  'JOGGING', 'CROSS_COUNTRY_RUNNING', 'ULTRARUNNING_RUNNING',
])
const FOOTBALL = new Set(['SOCCER', 'FUTSAL'])
const CYCLING = new Set(['CYCLING', 'ROAD_BIKING', 'MOUNTAIN_BIKING', 'INDOOR_CYCLING', 'GRAVEL_BIKING', 'E_BIKE', 'BIKING'])
const WALKING = new Set(['WALKING', 'NORDIC_WALKING', 'HIKING'])

export function mapSport(sport: string | null | undefined, detailed: string | null | undefined): Sport {
  const d = (detailed ?? '').toUpperCase()
  const s = (sport ?? '').toUpperCase()
  if (FOOTBALL.has(d) || FOOTBALL.has(s)) return 'football'
  if (RUNNING.has(d) || RUNNING.has(s)) return 'running'
  if (CYCLING.has(d) || CYCLING.has(s)) return 'cycling'
  if (WALKING.has(d) || WALKING.has(s)) return 'walking'
  return 'other'
}

/** Polar gives local wall-clock time + offset in minutes → UTC ISO + local date. */
export function polarStart(startLocal: string, offsetMin: number | null | undefined): { utcIso: string; localDate: string } {
  const local = startLocal.replace(/Z$/, '').slice(0, 19)
  const asUtc = Date.parse(`${local}Z`)
  const utc = new Date(asUtc - (offsetMin ?? 0) * 60_000)
  return { utcIso: utc.toISOString(), localDate: local.slice(0, 10) }
}

const SAMPLE_KEYS: Record<string, keyof Omit<Series, 'intervalS' | 'tS'>> = {
  '0': 'hr', '1': 'speedKmh', '10': 'distanceM', '3': 'altitudeM',
}

/**
 * Polar samples → evenly spaced series at `targetS` seconds.
 * HR/speed/altitude are averaged per bucket; distance takes the last value.
 */
export function parseSamples(samples: Json[] | null | undefined, durationS: number, targetS = 5): Series | null {
  if (!samples?.length) return null
  const n = Math.max(1, Math.ceil(durationS / targetS))
  const out: Series = { intervalS: targetS, tS: Array.from({ length: n }, (_, i) => i * targetS), hr: null, speedKmh: null, distanceM: null, altitudeM: null }
  let any = false
  for (const s of samples) {
    const key = SAMPLE_KEYS[String(pick(s, 'sample-type'))]
    if (!key) continue
    const rate = Number(pick(s, 'recording-rate')) || 1
    const values = String(s.data ?? '').split(',').map((v) => (v === '' || v.toUpperCase() === 'NULL' ? null : Number(v)))
    const sums = new Array<number>(n).fill(0)
    const counts = new Array<number>(n).fill(0)
    const last = new Array<number | null>(n).fill(null)
    values.forEach((v, i) => {
      if (v == null || !isFinite(v)) return
      const b = Math.min(n - 1, Math.floor((i * rate) / targetS))
      sums[b] += v; counts[b]++; last[b] = v
    })
    const arr = key === 'distanceM'
      ? last
      : sums.map((sum, i) => (counts[i] ? Math.round((sum / counts[i]) * 10) / 10 : null))
    // HR of 0 means "no reading"
    out[key] = key === 'hr' ? arr.map((v) => (v ? Math.round(v) : null)) : arr
    any = true
  }
  if (out.distanceM) {
    // carry distance forward so it is monotonic
    let prev = 0
    out.distanceM = out.distanceM.map((v) => (v == null ? prev : (prev = Math.max(prev, v))))
  }
  return any ? out : null
}

/** Chest strap (H6/H7/H9/H10) delivers RR intervals; wrist HR does not. */
export function hrSource(samples: Json[] | null | undefined, hasHr: boolean): 'chest' | 'wrist' | 'unknown' {
  if (!hasHr) return 'unknown'
  const rr = samples?.find((s: Json) => String(pick(s, 'sample-type')) === '11')
  if (rr && String(rr.data ?? '').split(',').some((v: string) => v && v.toUpperCase() !== 'NULL')) return 'chest'
  return 'wrist'
}

export interface MappedExercise {
  polarId: string
  sport: Sport
  polarSport: string | null
  detailedSport: string | null
  startTime: string
  utcOffsetMin: number | null
  localDate: string
  durationS: number
  distanceM: number | null
  hrAvg: number | null
  hrMax: number | null
  paceSPerKm: number | null
  ascentM: number | null
  descentM: number | null
  calories: number | null
  cardioLoad: number | null
  trainingLoad: Json
  hrSource: 'chest' | 'wrist' | 'unknown'
  device: string | null
  series: Series | null
  /** Laps recorded by the watch (export only); otherwise laps are computed from distance. */
  laps?: Lap[]
  raw: Json
}

export function mapExercise(ex: Json): MappedExercise {
  const durationS = parseIsoDuration(pick(ex, 'duration'))
  const offset = pick(ex, 'start_time_utc_offset') ?? null
  const { utcIso, localDate } = polarStart(String(pick(ex, 'start_time')), offset)
  const hr = pick(ex, 'heart_rate') ?? {}
  const distanceM = pick(ex, 'distance') ?? null
  const samples = pick(ex, 'samples') ?? null
  const series = parseSamples(samples, durationS)
  const tlp = pick(ex, 'training_load_pro')
  const cardio = tlp ? pick(tlp, 'cardio-load') : null
  const raw = { ...ex }
  delete raw.samples
  delete raw.route
  return {
    polarId: String(ex.id),
    sport: mapSport(pick(ex, 'sport'), pick(ex, 'detailed_sport_info')),
    polarSport: pick(ex, 'sport') ?? null,
    detailedSport: pick(ex, 'detailed_sport_info') ?? null,
    startTime: utcIso,
    utcOffsetMin: offset,
    localDate,
    durationS,
    distanceM,
    hrAvg: pick(hr, 'average') ?? null,
    hrMax: pick(hr, 'maximum') ?? null,
    paceSPerKm: distanceM && durationS ? Math.round((durationS / distanceM) * 10000) / 10 : null,
    ascentM: pick(ex, 'ascent') ?? null,
    descentM: pick(ex, 'descent') ?? null,
    calories: pick(ex, 'calories') ?? null,
    cardioLoad: typeof cardio === 'number' && cardio > 0 ? cardio : (pick(ex, 'training_load') ?? null),
    trainingLoad: tlp ?? null,
    hrSource: hrSource(samples, Boolean(pick(hr, 'average'))),
    device: pick(ex, 'device') ?? null,
    series,
    raw,
  }
}

/** Downsample a series further for storage/charts (e.g. 5 s → 10 s). */
export function downsample(series: Series, factor: number): Series {
  if (factor <= 1) return series
  const n = Math.ceil(series.tS.length / factor)
  const agg = (xs: (number | null)[] | null, last = false) => {
    if (!xs) return null
    return Array.from({ length: n }, (_, b) => {
      const w = xs.slice(b * factor, (b + 1) * factor).filter((v): v is number => v != null)
      if (!w.length) return null
      return last ? w[w.length - 1] : Math.round((w.reduce((a, c) => a + c, 0) / w.length) * 10) / 10
    })
  }
  return {
    intervalS: series.intervalS * factor,
    tS: Array.from({ length: n }, (_, i) => i * series.intervalS * factor),
    hr: agg(series.hr)?.map((v) => (v == null ? null : Math.round(v))) ?? null,
    speedKmh: agg(series.speedKmh),
    distanceM: agg(series.distanceM, true),
    altitudeM: agg(series.altitudeM),
  }
}
