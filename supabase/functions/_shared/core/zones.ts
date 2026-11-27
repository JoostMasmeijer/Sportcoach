import type { Series, UserSettings, Zone } from './types.ts'

/** Generic default split (% of HRmax) when no custom zones are set. */
const DEFAULT_PCT = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0]

export function zonesFromHrMax(hrMax: number): Zone[] {
  return [1, 2, 3, 4, 5].map((z) => ({
    zone: z as Zone['zone'],
    min: Math.round(DEFAULT_PCT[z - 1] * hrMax) + (z === 1 ? 0 : 1),
    max: Math.round(DEFAULT_PCT[z] * hrMax),
  }))
}

export function resolveZones(settings: Pick<UserSettings, 'zones' | 'hrMax'>): Zone[] | null {
  if (settings.zones && settings.zones.length === 5) return [...settings.zones].sort((a, b) => a.zone - b.zone)
  if (settings.hrMax) return zonesFromHrMax(settings.hrMax)
  return null
}

/** Zone 1..5 for a heart rate. Below Z1 counts as Z1, above Z5 as Z5. */
export function zoneOf(hr: number, zones: Zone[]): 1 | 2 | 3 | 4 | 5 {
  for (const z of zones) if (hr <= z.max) return z.zone
  return 5
}

/** Seconds spent in Z1..Z5. */
export function timeInZones(series: Series, zones: Zone[]): number[] {
  const out = [0, 0, 0, 0, 0]
  if (!series.hr) return out
  for (const hr of series.hr) {
    if (hr == null || hr <= 0) continue
    out[zoneOf(hr, zones) - 1] += series.intervalS
  }
  return out
}

/** Share of time in Z1–Z2. */
export function lowShare(zoneSeconds: number[]): number | null {
  const total = zoneSeconds.reduce((a, b) => a + b, 0)
  if (!total) return null
  return (zoneSeconds[0] + zoneSeconds[1]) / total
}
