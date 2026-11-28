import { fmtKm, fmtNum, fmtPct, INTENSITY_LABEL } from './format.ts'
import { resolveRules, type RulesConfig } from './rules.ts'
import {
  aerobicEfficiency, decouplingPct, movingPaceAndHr, sliceValues, smooth, workBlocks,
} from './series.ts'
import type {
  IntensityClass, PlannedSession, Series, SessionCore, SessionLogEntry, UserSettings, Warning, Weather,
} from './types.ts'
import { lowShare, timeInZones } from './zones.ts'

export const METRICS_VERSION = 1

export interface AnalysisInput {
  session: SessionCore
  series: Series | null
  settings: UserSettings
  rules: RulesConfig
  planned: PlannedSession | null
  weather: Weather | null
  /** Local dates (YYYY-MM-DD) with football, played or planned, around this session. */
  footballDates: string[]
  log: SessionLogEntry | null
  /** The athlete's own correction of the session type. */
  intensityOverride?: IntensityClass | null
}

export interface PlanMatch {
  plannedType: string
  plannedDistanceM: number | null
  plannedDurationS: number | null
  distanceDiffPct: number | null
  durationDiffPct: number | null
  verdict: 'binnen plan' | 'meer dan gepland' | 'minder dan gepland' | 'ander type'
}

export interface SessionAnalysis {
  zoneSeconds: number[]
  lowShare: number | null
  aerobicEfficiency: number | null
  /** Moving pace (s/km) — only for easy runs whose average HR lies in the easy band. */
  paceAtEasyHr: number | null
  decouplingPct: number | null
  intensityClass: IntensityClass
  heatFlag: boolean
  planMatch: PlanMatch | null
  warnings: Warning[]
  bottomLine: string
  metricsVersion: number
}

const HARD: IntensityClass[] = ['interval', 'tempo', 'race']

/** 3.4 → "+3 %", -0.3 → "0 %", -2.6 → "-3 %" */
export function signedPct(v: number): string {
  const r = Math.round(v) || 0
  return `${r > 0 ? '+' : ''}${r} %`
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function shareAbove(series: Series | null, hr: number | null): number | null {
  if (!series?.hr || hr == null) return null
  const valid = series.hr.filter((v): v is number => v != null && v > 0)
  if (!valid.length) return null
  return valid.filter((v) => v > hr).length / valid.length
}

const RACE_DISTANCES = [5000, 10000, 15000, 21097.5, 42195]
/** Within 3 % of a standard race distance. */
export function nearRaceDistance(m: number | null): boolean {
  return m != null && RACE_DISTANCES.some((d) => Math.abs(m - d) / d <= 0.03)
}

export function classifyIntensity(
  session: SessionCore, series: Series | null, zoneSeconds: number[], planned: PlannedSession | null, override?: IntensityClass | null,
): IntensityClass {
  if (override) return override
  if (session.sport === 'football') return 'football'
  if (session.sport !== 'running') return 'other' // cycling, walking, other
  const total = zoneSeconds.reduce((a, b) => a + b, 0)
  const plannedClass: IntensityClass | null = planned
    ? (planned.type === 'long' ? 'easy' : (['easy', 'interval', 'tempo', 'race'] as string[]).includes(planned.type) ? planned.type as IntensityClass : null)
    : null
  if (!total) return plannedClass ?? 'easy'
  const high = (zoneSeconds[2] + zoneSeconds[3] + zoneSeconds[4]) / total
  const veryHigh = (zoneSeconds[3] + zoneSeconds[4]) / total
  // Interval only when the fast blocks are also clearly harder (HR ≥ 8 bpm above the recoveries)
  let blocks = 0
  if (series) {
    const { work, recovery } = workBlocks(series)
    const avgHr = (bs: typeof work) => {
      const v = bs.flatMap((b) => sliceValues(series.hr, b))
      return v.length ? v.reduce((a, c) => a + c, 0) / v.length : null
    }
    const wh = avgHr(work), rh = avgHr(recovery)
    blocks = wh != null && rh != null && wh - rh >= 8 ? work.length : 0
  }
  if (blocks >= 3 || (plannedClass === 'interval' && blocks >= 2)) return 'interval'
  if (high < 0.25) return plannedClass === 'race' ? 'race' : 'easy'
  if (plannedClass === 'race' || (veryHigh > 0.5 && (session.durationS <= 75 * 60 || nearRaceDistance(session.distanceM)))) return 'race'
  return 'tempo'
}

function diffPct(actual: number | null, plan: number | null): number | null {
  if (actual == null || !plan) return null
  return Math.round(((actual - plan) / plan) * 1000) / 10
}

export function matchPlan(session: SessionCore, cls: IntensityClass, planned: PlannedSession | null, overPct: number): PlanMatch | null {
  if (!planned) return null
  const dd = diffPct(session.distanceM, planned.distanceM)
  const td = diffPct(session.durationS, planned.durationS)
  const plannedCls = planned.type === 'long' ? 'easy' : planned.type
  let verdict: PlanMatch['verdict'] = 'binnen plan'
  if ((dd ?? 0) > overPct || (td ?? 0) > overPct) verdict = 'meer dan gepland'
  else if ((dd ?? 0) < -20 || (td ?? 0) < -20) verdict = 'minder dan gepland'
  else if (plannedCls !== cls && !(plannedCls === 'race' && cls === 'tempo')) verdict = 'ander type'
  return {
    plannedType: planned.type,
    plannedDistanceM: planned.distanceM,
    plannedDurationS: planned.durationS,
    distanceDiffPct: dd,
    durationDiffPct: td,
    verdict,
  }
}

export function analyzeSession(input: AnalysisInput): SessionAnalysis {
  const { session, series, settings, planned, weather, log } = input
  const r = resolveRules(input.rules, settings)
  const zoneSeconds = r.zones && series ? timeInZones(series, r.zones) : [0, 0, 0, 0, 0]
  const cls = classifyIntensity(session, series, zoneSeconds, planned, input.intensityOverride)
  const isRun = session.sport === 'running'
  const isEasy = isRun && (cls === 'easy' || planned?.type === 'easy' || planned?.type === 'long')
  const temp = weather?.tempC ?? null
  const heatFlag = temp != null && temp > r.heatThresholdC

  const ae = isRun && series ? aerobicEfficiency(series) : null
  const dec = isRun && series ? decouplingPct(series) : null
  let paceAtEasyHr: number | null = null
  if (isEasy && cls === 'easy' && series && settings.easyHrMin != null && settings.easyHrMax != null) {
    const m = movingPaceAndHr(series, 300)
    if (m.hrAvg != null && m.hrAvg >= settings.easyHrMin && m.hrAvg <= settings.easyHrMax) paceAtEasyHr = m.paceSPerKm
  }

  const planMatch = isRun || planned ? matchPlan(session, cls, planned, r.overPlanPct) : null
  const warnings: Warning[] = []

  // Easy run too hard
  if (isEasy) {
    const above = shareAbove(series, r.easyCeilingHrR)
    const avgTooHigh = r.easyAvgHrMaxR != null && session.hrAvg != null && session.hrAvg > r.easyAvgHrMaxR
    const ceilingTooOften = above != null && above > r.easyCeilingMaxShare
    if (avgTooHigh || ceilingTooOften) {
      const parts: string[] = []
      if (avgTooHigh) parts.push(`gem. ${session.hrAvg} bpm (grens ${r.easyAvgHrMaxR})`)
      if (ceilingTooOften) parts.push(`${fmtPct(above)} van de tijd boven ${r.easyCeilingHrR} bpm (max ${fmtPct(r.easyCeilingMaxShare)})`)
      warnings.push({
        code: 'easy_too_hard', level: 'warn', short: 'te hard voor rustig',
        message: `Te hard voor een rustige run: ${parts.join(' en ')}.${heatFlag ? ` Het was warm (${fmtNum(temp!, 0)} °C), dat verklaart een deel.` : ''}`,
        data: { hrAvg: session.hrAvg, limitAvg: r.easyAvgHrMaxR, shareAbove: above, ceiling: r.easyCeilingHrR, tempC: temp },
      })
    }
  }

  // Interval blocks and recoveries
  if (cls === 'interval' && series?.hr) {
    const { work, recovery } = workBlocks(series)
    const hrS = smooth(series.hr, Math.max(1, Math.round(30 / series.intervalS)))
    if (r.intervalCeilingHrR != null && work.length) {
      const over = work.filter((b) => Math.max(...sliceValues(hrS, b), 0) > r.intervalCeilingHrR!)
      if (over.length) {
        const peak = Math.round(Math.max(...over.map((b) => Math.max(...sliceValues(hrS, b)))))
        warnings.push({
          code: 'interval_ceiling', level: 'warn', short: 'blokken boven plafond',
          message: `In ${over.length} van ${work.length} blokken kwam je boven het plafond van ${r.intervalCeilingHrR} bpm (piek ${peak} bpm).`,
          data: { blocks: work.length, blocksOver: over.length, ceiling: r.intervalCeilingHrR, peak },
        })
      }
    }
    if (r.intervalRecoveryMinHrR != null && recovery.length) {
      const mins = recovery.map((b) => Math.min(...sliceValues(hrS, b)))
      const low = mins.filter((m) => m < r.intervalRecoveryMinHrR!)
      if (low.length) {
        const lowest = Math.round(Math.min(...low))
        const jogHr = r.zones ? r.zones[0].max : null
        warnings.push({
          code: 'interval_recovery_low', level: 'info', short: 'herstel te rustig',
          message: `Herstel tussen de blokken zakte tot ${lowest} bpm: blijf joggen${jogHr ? ` rond ${jogHr} bpm` : ''}, niet wandelen.`,
          data: { recoveries: recovery.length, tooLow: low.length, lowest, minHr: r.intervalRecoveryMinHrR },
        })
      }
    }
  }

  // Distance cap
  const capActive = !r.maxRunDistanceSince || session.localDate >= r.maxRunDistanceSince
  if (isRun && capActive && r.maxRunDistanceKm != null && session.distanceM != null && session.distanceM / 1000 > r.maxRunDistanceKm) {
    warnings.push({
      code: 'distance_cap', level: 'alert', short: 'boven afstandslimiet',
      message: `${fmtKm(session.distanceM)} km gelopen, boven je huidige limiet van ${fmtNum(r.maxRunDistanceKm, 1)} km per run.`,
      data: { distanceKm: session.distanceM / 1000, limitKm: r.maxRunDistanceKm },
    })
  }

  // More than planned
  if (planMatch?.verdict === 'meer dan gepland') {
    const what = (planMatch.distanceDiffPct ?? 0) > r.overPlanPct && planned?.distanceM
      ? `${fmtKm(session.distanceM)} km i.p.v. ${fmtKm(planned.distanceM)} km (+${fmtNum(planMatch.distanceDiffPct!, 0)} %)`
      : `${Math.round(session.durationS / 60)} min i.p.v. ${Math.round((planned?.durationS ?? 0) / 60)} min (+${fmtNum(planMatch.durationDiffPct ?? 0, 0)} %)`
    warnings.push({
      code: 'over_plan', level: 'warn', short: 'meer dan gepland',
      message: `Meer dan gepland: ${what}.`,
      data: { distanceDiffPct: planMatch.distanceDiffPct, durationDiffPct: planMatch.durationDiffPct, limitPct: r.overPlanPct },
    })
  }

  // Drift on easy runs
  if (isEasy && dec != null && dec > r.decouplingMaxPct) {
    warnings.push({
      code: 'drift', level: 'info', short: `hartslag ${signedPct(dec)}`,
      message: `Je hartslag liep ${fmtNum(dec, 1)} % op bij gelijk tempo (hartslagstijging, grens ${r.decouplingMaxPct} %).${heatFlag ? ` Warm weer (${fmtNum(temp!, 0)} °C) kan meespelen.` : ''}`,
      data: { decouplingPct: dec, limitPct: r.decouplingMaxPct, tempC: temp },
    })
  }

  // Hard session next to football
  if (r.footballProximity && HARD.includes(cls)) {
    const near = input.footballDates.filter((d) => d === addDays(session.localDate, -1) || d === addDays(session.localDate, 1))
    if (near.length) {
      warnings.push({
        code: 'football_proximity', level: 'warn', short: 'hard naast voetbal',
        message: `Harde sessie op de dag ${near.includes(addDays(session.localDate, -1)) ? 'na' : 'vóór'} voetbal: weinig herstel ertussen.`,
        data: { footballDates: near.join(',') },
      })
    }
  }

  // Complaints from the session log
  if (log?.complaint?.trim()) {
    warnings.push({
      code: 'complaint', level: 'alert', short: 'klacht gemeld',
      message: `Klacht gemeld${log.complaintLocation ? ` (${log.complaintLocation})` : ''}: ${log.complaint.trim()}`,
      data: { location: log.complaintLocation ?? null },
    })
  }

  const order = { alert: 0, warn: 1, info: 2 }
  warnings.sort((a, b) => order[a.level] - order[b.level])

  return {
    zoneSeconds,
    lowShare: lowShare(zoneSeconds),
    aerobicEfficiency: ae,
    paceAtEasyHr,
    decouplingPct: dec,
    intensityClass: cls,
    heatFlag,
    planMatch,
    warnings,
    bottomLine: sessionBottomLine(session, cls, dec, isEasy, planMatch, warnings),
    metricsVersion: METRICS_VERSION,
  }
}

export function sessionBottomLine(
  session: SessionCore, cls: IntensityClass, dec: number | null, isEasy: boolean, plan: PlanMatch | null, warnings: Warning[],
): string {
  const sportLabel: Record<string, string> = { cycling: 'Fietsen', walking: 'Wandelen' }
  const label = sportLabel[session.sport] ?? INTENSITY_LABEL[plan?.plannedType === 'long' ? 'long' : cls] ?? 'Training'
  const parts: string[] = []
  if (session.sport === 'running' && session.distanceM) parts.push(`${label} ${fmtKm(session.distanceM)} km`)
  else parts.push(`${label} ${Math.round(session.durationS / 60)} min`)
  if (session.hrAvg) parts.push(`gem. ${session.hrAvg} bpm`)
  if (isEasy && dec != null) parts.push(`hartslag ${signedPct(dec)}`)
  const serious = warnings.filter((w) => w.level !== 'info' || w.code === 'drift')
  const verdict = serious.length
    ? serious.slice(0, 2).map((w) => w.short).join(', ')
    : plan ? plan.verdict : session.sport === 'running' ? 'geen plan voor vandaag' : 'genoteerd'
  return `${parts.join(', ')} – ${verdict}`
}
