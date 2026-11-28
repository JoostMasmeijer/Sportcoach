// Parser for training-session files from the Polar Flow account export
// (training-session_<date>_<id>.json). Pure TypeScript: runs in the browser
// (import screen) and in tests. Personal fields (physical info, GPS route,
// start coordinates) are dropped here and never leave the device.
import type { MappedExercise } from './polar.ts'
import { polarStart } from './polar.ts'
import type { Lap, Series, Sport } from './types.ts'

// deno-lint-ignore no-explicit-any
type Json = any

export const EXPORT_FILE_RE = /(^|\/)training-session[^/]*\.json$/i

/** Default mapping of Polar Flow sport ids; the import screen lets the user confirm/override. */
// Polar Flow sport ids (generic, same for every account).
export const DEFAULT_EXPORT_SPORTS: Record<string, Sport | 'skip'> = { '1': 'running', '2': 'cycling', '3': 'walking', '39': 'football' }

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : (v as number)
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

export interface ExportSummary { sportId: string; startLocal: string; distanceM: number | null; durationS: number }

/** Cheap summary for the preview table. */
export function summarizeExport(j: Json): ExportSummary | null {
  const ex = j?.exercises?.[0]
  if (!j?.startTime || !ex) return null
  return {
    sportId: String(ex.sport?.id ?? j.sport?.id ?? '?'),
    startLocal: String(j.startTime),
    distanceM: num(ex.distanceMeters ?? j.distanceMeters),
    durationS: Math.round((num(ex.durationMillis ?? j.durationMillis) ?? 0) / 1000),
  }
}

const SERIES_KEYS: Record<string, keyof Omit<Series, 'intervalS' | 'tS'>> = {
  HEART_RATE: 'hr', SPEED: 'speedKmh', DISTANCE: 'distanceM', ALTITUDE: 'altitudeM',
}

/** Per-second export samples → evenly spaced series (default 5 s). */
export function exportSeries(samples: Json[] | undefined, durationS: number, targetS = 5): Series | null {
  if (!samples?.length) return null
  const n = Math.max(1, Math.ceil(durationS / targetS))
  const out: Series = { intervalS: targetS, tS: Array.from({ length: n }, (_, i) => i * targetS), hr: null, speedKmh: null, distanceM: null, altitudeM: null }
  let any = false
  for (const s of samples) {
    const key = SERIES_KEYS[s?.type]
    if (!key || !Array.isArray(s.values)) continue
    const stepS = (num(s.intervalMillis) ?? 1000) / 1000
    const sums = new Array<number>(n).fill(0)
    const counts = new Array<number>(n).fill(0)
    const last = new Array<number | null>(n).fill(null)
    s.values.forEach((raw: unknown, i: number) => {
      const v = num(raw)
      if (v == null || (key === 'hr' && v <= 0)) return
      const b = Math.min(n - 1, Math.floor((i * stepS) / targetS))
      sums[b] += v; counts[b]++; last[b] = v
    })
    if (!counts.some((c) => c > 0)) continue
    const arr = key === 'distanceM' ? last : sums.map((sum, i) => (counts[i] ? Math.round((sum / counts[i]) * 10) / 10 : null))
    out[key] = key === 'hr' ? arr.map((v) => (v == null ? null : Math.round(v))) : arr
    any = true
  }
  if (out.distanceM) {
    let prev = 0
    out.distanceM = out.distanceM.map((v) => (v == null ? prev : (prev = Math.max(prev, v))))
  }
  return any ? out : null
}

/** Watch laps (auto-lap or manual) with HR and pace. */
export function exportLaps(ex: Json): Lap[] {
  const list: Json[] = ex?.laps?.autoLaps?.length ? ex.laps.autoLaps : (ex?.laps?.laps ?? [])
  let offset = 0
  return list.map((l, i) => {
    const dur = (num(l.durationMillis) ?? 0) / 1000
    const dist = num(l.distanceMeters) ?? 0
    const hr = (l.statistics?.statistics ?? []).find((s: Json) => s.type === 'STATISTICS_TYPE_HEART_RATE')
    const lap: Lap = {
      lapIndex: i + 1,
      startOffsetS: Math.round(offset),
      durationS: Math.round(dur),
      distanceM: Math.round(dist),
      hrAvg: num(hr?.avg) != null ? Math.round(num(hr.avg)!) : null,
      hrMax: num(hr?.max) != null ? Math.round(num(hr.max)!) : null,
      paceSPerKm: dist > 50 && dur > 0 ? Math.round((dur / dist) * 1000) : null,
    }
    offset += dur
    return lap
  }).filter((l) => l.durationS > 0)
}

/** Full mapping of one training-session file. Returns null for unusable files. */
export function mapExportSession(j: Json, sport: Sport): MappedExercise | null {
  const ex = j?.exercises?.[0]
  if (!j?.startTime || !ex) return null
  const durationS = Math.round((num(ex.durationMillis ?? j.durationMillis) ?? 0) / 1000)
  if (!durationS) return null
  const offset = num(ex.timezoneOffsetMinutes ?? j.timezoneOffsetMinutes)
  const { utcIso, localDate } = polarStart(String(ex.startTime ?? j.startTime), offset)
  const distanceM = num(ex.distanceMeters ?? j.distanceMeters)
  const hrStat = (ex.statistics?.statistics ?? []).find((s: Json) => s.type === 'STATISTICS_TYPE_HEART_RATE')
  const hrAvg = num(j.hrAvg) ?? num(hrStat?.avg)
  const hrMax = num(j.hrMax) ?? num(hrStat?.max)
  const tl = ex.trainingLoadReport ?? j.trainingLoadReport ?? null
  const series = exportSeries(ex.samples?.samples, durationS)
  const hasRr = Array.isArray(ex.samples?.rrSamples) && ex.samples.rrSamples.length > 0
  const id = String(j.identifier?.id ?? ex.identifier?.id ?? utcIso)
  return {
    polarId: `export:${id}`,
    sport,
    polarSport: `FLOW_SPORT_${String(ex.sport?.id ?? j.sport?.id ?? '?')}`,
    detailedSport: null,
    startTime: utcIso,
    utcOffsetMin: offset,
    localDate,
    durationS,
    distanceM: distanceM && distanceM > 0 ? Math.round(distanceM * 10) / 10 : null,
    hrAvg: hrAvg ? Math.round(hrAvg) : null,
    hrMax: hrMax ? Math.round(hrMax) : null,
    paceSPerKm: distanceM && distanceM > 0 ? Math.round((durationS / distanceM) * 10000) / 10 : null,
    ascentM: num(ex.ascentMeters),
    descentM: num(ex.descentMeters),
    calories: num(ex.calories ?? j.calories),
    cardioLoad: num(tl?.cardioLoad),
    trainingLoad: tl ? {
      'cardio-load': num(tl.cardioLoad), 'muscle-load': num(tl.muscleLoad),
      'cardio-load-interpretation': tl.cardioLoadInterpretation ?? null, 'perceived-load': num(tl.perceivedLoad),
    } : null,
    hrSource: hrAvg ? (hasRr ? 'chest' : 'wrist') : 'unknown',
    device: j.product?.modelName ?? null,
    series,
    laps: exportLaps(ex),
    // Deliberately minimal: no physical information, route or coordinates.
    raw: {
      source: 'polar_flow_export', id, sportId: String(ex.sport?.id ?? j.sport?.id ?? ''),
      runningIndex: num(ex.runningIndex), recoveryTimeMs: num(ex.recoveryTimeMillis ?? j.recoveryTimeMillis),
      trainingBenefit: j.trainingBenefit ?? null, feeling: num(j.feeling), note: j.note || null,
    },
  }
}
