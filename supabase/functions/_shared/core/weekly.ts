import { fmtKm, fmtNum, fmtPct } from './format.ts'
import { addDays } from './metrics.ts'
import type { IntensityClass, PlannedSession, Warning } from './types.ts'

/** Monday (YYYY-MM-DD) of the ISO week containing `date`. */
export function weekStart(date: string): string {
  const d = new Date(`${date}T12:00:00Z`)
  const dow = d.getUTCDay() || 7
  return addDays(date, 1 - dow)
}

export interface WeekSessionInput {
  localDate: string
  sport: 'running' | 'football' | 'other'
  durationS: number
  distanceM: number | null
  cardioLoad: number | null
  intensityClass: IntensityClass | null
  zoneSeconds: number[] | null
  warnings: Warning[]
  complaint: string | null
}

export interface WeekSummary {
  weekStart: string
  runCount: number
  runKm: number
  runDurationS: number
  longestRunKm: number
  footballCount: number
  footballDurationS: number
  footballLoad: number | null
  hardSessions: number
  lowShare: number | null
  warningCount: number
  complaints: string[]
}

/** Football without HR data counts fully as "high" (it is intermittent, hard work). */
function lowHighSeconds(s: WeekSessionInput): [number, number] {
  if (s.zoneSeconds && s.zoneSeconds.some((x) => x > 0)) {
    const z = s.zoneSeconds
    return [z[0] + z[1], z[2] + z[3] + z[4]]
  }
  if (s.sport === 'football' || ['interval', 'tempo', 'race'].includes(s.intensityClass ?? '')) return [0, s.durationS]
  return [s.durationS, 0]
}

export function summarizeWeek(start: string, sessions: WeekSessionInput[]): WeekSummary {
  const inWeek = sessions.filter((s) => s.localDate >= start && s.localDate <= addDays(start, 6))
  const runs = inWeek.filter((s) => s.sport === 'running')
  const fb = inWeek.filter((s) => s.sport === 'football')
  const [low, high] = inWeek.reduce(([l, h], s) => { const [a, b] = lowHighSeconds(s); return [l + a, h + b] }, [0, 0])
  const loads = fb.map((s) => s.cardioLoad).filter((x): x is number => x != null)
  return {
    weekStart: start,
    runCount: runs.length,
    runKm: Math.round(runs.reduce((a, s) => a + (s.distanceM ?? 0), 0) / 100) / 10,
    runDurationS: runs.reduce((a, s) => a + s.durationS, 0),
    longestRunKm: Math.round(Math.max(0, ...runs.map((s) => s.distanceM ?? 0)) / 100) / 10,
    footballCount: fb.length,
    footballDurationS: fb.reduce((a, s) => a + s.durationS, 0),
    footballLoad: loads.length ? Math.round(loads.reduce((a, b) => a + b, 0)) : null,
    hardSessions: inWeek.filter((s) => s.sport === 'football' || ['interval', 'tempo', 'race'].includes(s.intensityClass ?? '')).length,
    lowShare: low + high ? low / (low + high) : null,
    warningCount: inWeek.reduce((a, s) => a + s.warnings.filter((w) => w.level !== 'info').length, 0),
    complaints: inWeek.filter((s) => s.complaint?.trim()).map((s) => `${s.localDate}: ${s.complaint!.trim()}`),
  }
}

/** 80/20 signal over the 4 weeks ending with the week of `start`. */
export function lowShareSignal(sessions: WeekSessionInput[], start: string, minShare: number): Warning | null {
  const from = addDays(start, -21)
  const to = addDays(start, 6)
  const sel = sessions.filter((s) => s.localDate >= from && s.localDate <= to)
  let low = 0
  let high = 0
  for (const s of sel) { const [a, b] = lowHighSeconds(s); low += a; high += b }
  if (!(low + high)) return null
  const share = low / (low + high)
  if (share >= minShare) return null
  return {
    code: 'low_share', level: 'warn', short: '80/20 uit balans',
    message: `Over 4 weken was ${fmtPct(share)} van je trainingstijd laag (Z1–Z2), onder de ${fmtPct(minShare)}; voetbal telt mee als hoog.`,
    data: { lowShare: Math.round(share * 1000) / 1000, minShare, lowMin: Math.round(low / 60), highMin: Math.round(high / 60) },
  }
}

// ---------------------------------------------------------------------------
// One-variable guard
// ---------------------------------------------------------------------------

export type ChangeKind = 'distance' | 'frequency' | 'intensity' | 'long_run'

export interface PlanShape { totalKm: number; runCount: number; hardCount: number; longRunKm: number; longRunMin: number }

export function planShape(planned: PlannedSession[]): PlanShape {
  const runs = planned.filter((p) => ['easy', 'long', 'interval', 'tempo', 'race'].includes(p.type))
  const long = runs.filter((p) => p.type === 'long')
  return {
    totalKm: runs.reduce((a, p) => a + (p.distanceM ?? 0), 0) / 1000,
    runCount: runs.length,
    hardCount: runs.filter((p) => ['interval', 'tempo', 'race'].includes(p.type)).length,
    longRunKm: Math.max(0, ...long.map((p) => (p.distanceM ?? 0) / 1000)),
    longRunMin: Math.max(0, ...long.map((p) => (p.durationS ?? 0) / 60)),
  }
}

const changed = (a: number, b: number, tolPct: number) => {
  if (a === b) return false
  if (!a || !b) return true
  return Math.abs(b - a) / a > tolPct / 100
}

/** Which dimensions differ between last week and this week (10 % tolerance on amounts). */
export function changedDimensions(prev: PlanShape, next: PlanShape): ChangeKind[] {
  const out: ChangeKind[] = []
  if (next.runCount !== prev.runCount) out.push('frequency')
  if (next.hardCount !== prev.hardCount) out.push('intensity')
  if (changed(prev.longRunKm, next.longRunKm, 10) || changed(prev.longRunMin, next.longRunMin, 10)) out.push('long_run')
  // Total distance only counts as its own change when frequency and long run stay the same.
  if (!out.includes('frequency') && !out.includes('long_run') && changed(prev.totalKm, next.totalKm, 10)) out.push('distance')
  return out
}

const KIND_NL: Record<ChangeKind, string> = {
  distance: 'afstand', frequency: 'frequentie', intensity: 'intensiteit', long_run: 'lange duurloop',
}

export function oneVariableGuard(prev: PlannedSession[], next: PlannedSession[], declared: string | null): Warning | null {
  if (!prev.length || !next.length) return null
  const a = planShape(prev)
  const b = planShape(next)
  const dims = changedDimensions(a, b)
  if (dims.length <= 1) return null
  return {
    code: 'one_variable', level: 'warn', short: 'meer dan één verandering',
    message: `Deze week veranderen ${dims.length} dingen tegelijk (${dims.map((d) => KIND_NL[d]).join(', ')}); houd het bij één${declared ? ` (gekozen: ${declared})` : ''}.`,
    data: {
      changes: dims.join(','),
      prevKm: Math.round(a.totalKm * 10) / 10, nextKm: Math.round(b.totalKm * 10) / 10,
      prevRuns: a.runCount, nextRuns: b.runCount, prevHard: a.hardCount, nextHard: b.hardCount,
      prevLongKm: a.longRunKm, nextLongKm: b.longRunKm,
    },
  }
}

/** Planned hard sessions on the day before/after (planned) football. */
export function plannedFootballConflicts(planned: PlannedSession[], footballDates: string[]): Warning[] {
  const fb = new Set([...footballDates, ...planned.filter((p) => p.type === 'football').map((p) => p.date)])
  return planned
    .filter((p) => ['interval', 'tempo', 'race'].includes(p.type))
    .filter((p) => fb.has(addDays(p.date, -1)) || fb.has(addDays(p.date, 1)))
    .map((p) => ({
      code: 'football_proximity_plan', level: 'warn' as const, short: 'hard naast voetbal',
      message: `Geplande ${p.type === 'interval' ? 'intervaltraining' : p.type === 'tempo' ? 'tempoloop' : 'wedstrijd'} op ${p.date} ligt naast een voetbaldag.`,
      data: { date: p.date, type: p.type },
    }))
}

export function fmtWeekLine(s: WeekSummary): string {
  const bits = [`${s.runCount}× hardlopen, ${fmtKm(s.runKm * 1000)} km`]
  if (s.footballCount) bits.push(`${s.footballCount}× voetbal`)
  if (s.lowShare != null) bits.push(`${fmtPct(s.lowShare)} laag`)
  return bits.join(' · ') + (s.warningCount ? ` · ${s.warningCount} waarschuwing${s.warningCount > 1 ? 'en' : ''}` : '')
}

export { fmtNum }
