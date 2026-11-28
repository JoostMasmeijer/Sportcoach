import type { UserSettings, Zone } from './types.ts'
import { resolveZones } from './zones.ts'

/**
 * Warning thresholds. `null` means "derive from the user's zones/settings".
 * Personal values (e.g. a temporary distance cap) are set in the app, never here.
 */
export interface RulesConfig {
  /** Easy run: average HR above this is too hard. null → settings.easyHrMax */
  easyAvgHrMax: number | null
  /** Easy run: ceiling HR; null → top of Z2 */
  easyCeilingHr: number | null
  /** Easy run: max share of time above the ceiling */
  easyCeilingMaxShare: number
  /** Interval blocks: HR ceiling; null → top of Z2 */
  intervalCeilingHr: number | null
  /** Interval recovery: warn when HR drops below this; null → 88 % of top of Z1 */
  intervalRecoveryMinHr: number | null
  /** Max distance per run in km; null = no cap */
  maxRunDistanceKm: number | null
  /** The cap applies from this date (YYYY-MM-DD); earlier runs are not judged by it */
  maxRunDistanceSince: string | null
  /** Warn when distance or duration exceeds the plan by more than this % */
  overPlanPct: number
  /** Minimum low-intensity (Z1–Z2) share over 4 weeks */
  lowShareMin: number
  /** Signal hard sessions the day before/after football */
  footballProximity: boolean
  /** Flag easy runs with decoupling above this % */
  decouplingMaxPct: number
  /** Above this temperature (°C) a higher HR at the same pace is expected */
  heatThresholdC: number
  /** Shoe warnings at these percentages of max km */
  shoeWarnPct: [number, number]
}

export const DEFAULT_RULES: RulesConfig = {
  easyAvgHrMax: null,
  easyCeilingHr: null,
  easyCeilingMaxShare: 0.1,
  intervalCeilingHr: null,
  intervalRecoveryMinHr: null,
  maxRunDistanceKm: null,
  maxRunDistanceSince: null,
  overPlanPct: 10,
  lowShareMin: 0.75,
  footballProximity: true,
  decouplingMaxPct: 5,
  heatThresholdC: 18,
  shoeWarnPct: [80, 100],
}

export function mergeRules(stored: Partial<RulesConfig> | null | undefined): RulesConfig {
  return { ...DEFAULT_RULES, ...(stored ?? {}) }
}

/** Concrete thresholds after filling in the zone-derived defaults. */
export interface ResolvedRules extends RulesConfig {
  zones: Zone[] | null
  easyAvgHrMaxR: number | null
  easyCeilingHrR: number | null
  intervalCeilingHrR: number | null
  intervalRecoveryMinHrR: number | null
}

export function resolveRules(rules: RulesConfig, settings: UserSettings): ResolvedRules {
  const zones = resolveZones(settings)
  const z1Top = zones?.[0]?.max ?? null
  const z2Top = zones?.[1]?.max ?? null
  return {
    ...rules,
    zones,
    easyAvgHrMaxR: rules.easyAvgHrMax ?? settings.easyHrMax ?? null,
    easyCeilingHrR: rules.easyCeilingHr ?? z2Top,
    intervalCeilingHrR: rules.intervalCeilingHr ?? z2Top,
    intervalRecoveryMinHrR: rules.intervalRecoveryMinHr ?? (z1Top ? Math.round(z1Top * 0.88) : null),
  }
}
