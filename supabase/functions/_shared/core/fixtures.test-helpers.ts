// Fictitious athlete and synthetic sessions for tests. NOT real data.
import type { Series, SessionCore, UserSettings, Zone } from './types.ts'

export const ZONES: Zone[] = [
  { zone: 1, min: 95, max: 138 },
  { zone: 2, min: 139, max: 152 },
  { zone: 3, min: 153, max: 164 },
  { zone: 4, min: 165, max: 177 },
  { zone: 5, min: 178, max: 190 },
]

export const SETTINGS: UserSettings = {
  hrMax: 190, zones: ZONES, easyHrMin: 130, easyHrMax: 142, footballDays: [3, 6], timezone: 'Europe/Amsterdam',
}

/** Build a series from per-second profiles. */
export function makeSeries(durationS: number, speedAt: (t: number) => number, hrAt: (t: number) => number, intervalS = 5): Series {
  const n = Math.floor(durationS / intervalS)
  const tS: number[] = []; const hr: number[] = []; const sp: number[] = []; const d: number[] = []
  let dist = 0
  for (let i = 0; i < n; i++) {
    const t = i * intervalS
    tS.push(t); hr.push(Math.round(hrAt(t))); sp.push(speedAt(t))
    d.push(Math.round(dist * 10) / 10) // cumulative distance at time t
    dist += (speedAt(t) / 3.6) * intervalS
  }
  return { intervalS, tS, hr, speedKmh: sp, distanceM: d, altitudeM: null }
}

export function coreFrom(series: Series, sport: SessionCore['sport'] = 'running', date = '2026-03-10'): SessionCore {
  const hrs = (series.hr ?? []).filter((v): v is number => v != null)
  return {
    sport,
    startTime: `${date}T07:00:00Z`,
    localDate: date,
    durationS: series.tS.length * series.intervalS,
    distanceM: series.distanceM ? series.distanceM[series.distanceM.length - 1] : null,
    hrAvg: hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : null,
    hrMax: hrs.length ? Math.max(...hrs) : null,
  }
}
