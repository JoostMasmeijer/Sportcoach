import type { Lap, Series } from './types.ts'

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN)

/** Moving average over a window of n samples (centered), ignoring nulls. */
export function smooth(xs: (number | null)[], n: number): (number | null)[] {
  const half = Math.floor(n / 2)
  return xs.map((_, i) => {
    const w = xs.slice(Math.max(0, i - half), i + half + 1).filter((v): v is number => v != null)
    return w.length ? mean(w) : null
  })
}

/** Moving = faster than a slow walk. */
export const MOVING_KMH = 4

/**
 * Laps of fixed distance (default 500 m, like auto-lap) from the cumulative
 * distance series, with linear interpolation of the crossing time.
 */
export function computeLaps(series: Series, lapM = 500): Lap[] {
  const d = series.distanceM
  if (!d) return []
  const laps: Lap[] = []
  let lapStartT = series.tS[0] ?? 0
  let lapStartIdx = 0
  let next = lapM
  let prevD = 0
  let prevT = lapStartT
  const close = (endT: number, endIdx: number, distance: number) => {
    const hrs = (series.hr ?? []).slice(lapStartIdx, endIdx + 1).filter((v): v is number => v != null && v > 0)
    const dur = endT - lapStartT
    laps.push({
      lapIndex: laps.length + 1,
      startOffsetS: Math.round(lapStartT - (series.tS[0] ?? 0)),
      durationS: Math.round(dur),
      distanceM: Math.round(distance),
      hrAvg: hrs.length ? Math.round(mean(hrs)) : null,
      hrMax: hrs.length ? Math.max(...hrs) : null,
      paceSPerKm: distance > 50 && dur > 0 ? Math.round((dur / distance) * 1000) : null,
    })
    lapStartT = endT
    lapStartIdx = endIdx
  }
  for (let i = 0; i < d.length; i++) {
    const di = d[i]
    const ti = series.tS[i]
    if (di == null) continue
    while (di >= next) {
      const frac = di === prevD ? 1 : (next - prevD) / (di - prevD)
      close(prevT + frac * (ti - prevT), i, lapM)
      next += lapM
    }
    prevD = di
    prevT = ti
  }
  // Remaining partial lap (only if meaningful)
  const rest = prevD - (next - lapM)
  if (rest >= 100) close(prevT, d.length - 1, rest)
  return laps
}

/** Indices after warm-up where the athlete is moving and HR is valid. */
function movingIdx(series: Series, skipS: number): number[] {
  const out: number[] = []
  const t0 = series.tS[0] ?? 0
  for (let i = 0; i < series.tS.length; i++) {
    if (series.tS[i] - t0 < skipS) continue
    const hr = series.hr?.[i]
    const sp = series.speedKmh?.[i]
    if (hr == null || hr <= 0 || sp == null || sp < MOVING_KMH) continue
    out.push(i)
  }
  return out
}

/**
 * Aerobic decoupling (Pa:HR) in %: how much the speed/HR ratio drops from the
 * first to the second half. Positive = drift. Needs ≥ 20 min after warm-up.
 */
export function decouplingPct(series: Series, warmupS = 300): number | null {
  if (!series.hr || !series.speedKmh) return null
  const idx = movingIdx(series, warmupS)
  if (idx.length * series.intervalS < 20 * 60) return null
  const half = Math.floor(idx.length / 2)
  const ratio = (part: number[]) =>
    mean(part.map((i) => series.speedKmh![i]!)) / mean(part.map((i) => series.hr![i]!))
  const r1 = ratio(idx.slice(0, half))
  const r2 = ratio(idx.slice(half))
  if (!isFinite(r1) || !isFinite(r2) || r1 <= 0) return null
  return Math.round(((r1 - r2) / r1) * 1000) / 10
}

/** Metres per heartbeat while moving (higher = more efficient). */
export function aerobicEfficiency(series: Series, warmupS = 300): number | null {
  if (!series.hr || !series.speedKmh) return null
  const idx = movingIdx(series, warmupS)
  if (idx.length * series.intervalS < 10 * 60) return null
  let metres = 0
  let beats = 0
  for (const i of idx) {
    metres += (series.speedKmh[i]! / 3.6) * series.intervalS
    beats += (series.hr[i]! / 60) * series.intervalS
  }
  return beats ? Math.round((metres / beats) * 10000) / 10000 : null
}

/** Average moving pace (s/km) and average HR while moving. */
export function movingPaceAndHr(series: Series, warmupS = 0): { paceSPerKm: number | null; hrAvg: number | null } {
  if (!series.speedKmh) return { paceSPerKm: null, hrAvg: null }
  const idx = movingIdx(series, warmupS)
  if (!idx.length) return { paceSPerKm: null, hrAvg: null }
  const v = mean(idx.map((i) => series.speedKmh![i]!))
  return { paceSPerKm: Math.round(3600 / v), hrAvg: Math.round(mean(idx.map((i) => series.hr![i]!))) }
}

export interface Block { startIdx: number; endIdx: number; durationS: number }

/**
 * Split a session into work blocks and recoveries based on speed: work is
 * faster than the midpoint between slow (p20) and fast (p85) running speed.
 * Blocks shorter than 60 s are ignored.
 */
export function workBlocks(series: Series, minBlockS = 60): { work: Block[]; recovery: Block[] } {
  const sp = series.speedKmh
  if (!sp) return { work: [], recovery: [] }
  const s = smooth(sp, Math.max(1, Math.round(20 / series.intervalS)))
  const vals = s.filter((v): v is number => v != null && v >= MOVING_KMH).sort((a, b) => a - b)
  if (vals.length < 10) return { work: [], recovery: [] }
  const p = (q: number) => vals[Math.min(vals.length - 1, Math.floor(q * vals.length))]
  const lo = p(0.2)
  const hi = p(0.85)
  if (hi - lo < 1.5) return { work: [], recovery: [] } // steady run, no blocks
  const thr = (lo + hi) / 2
  const work: Block[] = []
  let start = -1
  for (let i = 0; i <= s.length; i++) {
    const fast = i < s.length && (s[i] ?? 0) >= thr
    if (fast && start < 0) start = i
    if (!fast && start >= 0) {
      const dur = (i - start) * series.intervalS
      if (dur >= minBlockS) work.push({ startIdx: start, endIdx: i - 1, durationS: dur })
      start = -1
    }
  }
  const recovery: Block[] = []
  for (let k = 0; k + 1 < work.length; k++) {
    const a = work[k].endIdx + 1
    const b = work[k + 1].startIdx - 1
    if (b >= a) recovery.push({ startIdx: a, endIdx: b, durationS: (b - a + 1) * series.intervalS })
  }
  return { work, recovery }
}

export function sliceValues(xs: (number | null)[] | null, b: Block): number[] {
  if (!xs) return []
  return xs.slice(b.startIdx, b.endIdx + 1).filter((v): v is number => v != null && v > 0)
}
