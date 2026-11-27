import type { IntensityClass } from './types.ts'

/** Riegel: t2 = t1 · (d2/d1)^1.06 — an indication, not a promise. */
export function riegel(t1S: number, d1M: number, d2M: number, exponent = 1.06): number {
  return t1S * Math.pow(d2M / d1M, exponent)
}

export interface EffortCandidate { id: string; localDate: string; distanceM: number; durationS: number; intensityClass: IntensityClass | null }

export interface Prediction { predictedS: number; basedOn: EffortCandidate; quality: 'goed' | 'indicatief' | 'grof' }

/**
 * Pick the effort to base a prediction on: a recent race beats a tempo run,
 * which beats an easy run (then the prediction is very conservative).
 * Within a class the fastest prediction wins. Only continuous efforts ≥ 3 km.
 */
export function predictFinish(targetM: number, efforts: EffortCandidate[]): Prediction | null {
  const usable = efforts.filter((e) => e.distanceM >= 3000 && e.durationS > 0 && e.intensityClass !== 'interval' && e.intensityClass !== 'football')
  for (const [cls, quality] of [['race', 'goed'], ['tempo', 'indicatief'], ['easy', 'grof']] as const) {
    const c = usable.filter((e) => e.intensityClass === cls)
    if (!c.length) continue
    const best = c
      .map((e) => ({ e, t: riegel(e.durationS, e.distanceM, targetM) }))
      .sort((a, b) => a.t - b.t)[0]
    return { predictedS: Math.round(best.t), basedOn: best.e, quality }
  }
  return null
}
