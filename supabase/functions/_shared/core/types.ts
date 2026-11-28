// Shared domain types. Plain TypeScript only (no Deno/browser APIs) so the
// same code runs in the app, in Edge Functions and in unit tests.

export type Sport = 'running' | 'football' | 'cycling' | 'walking' | 'other'
export type IntensityClass = 'easy' | 'interval' | 'tempo' | 'race' | 'football' | 'other'
export type PlanType = 'easy' | 'long' | 'interval' | 'tempo' | 'race' | 'football' | 'rest' | 'other'
export type Level = 'info' | 'warn' | 'alert'

export interface Zone { zone: 1 | 2 | 3 | 4 | 5; min: number; max: number }

export interface UserSettings {
  hrMax: number | null
  zones: Zone[] | null
  easyHrMin: number | null
  easyHrMax: number | null
  footballDays: number[] // ISO weekday 1..7
  timezone: string
}

/** Evenly spaced series; all arrays have the same length as tS. */
export interface Series {
  intervalS: number
  tS: number[]
  hr: (number | null)[] | null
  speedKmh: (number | null)[] | null
  distanceM: (number | null)[] | null
  altitudeM: (number | null)[] | null
}

export interface SessionCore {
  sport: Sport
  startTime: string // ISO with offset or Z
  localDate: string // YYYY-MM-DD
  durationS: number
  distanceM: number | null
  hrAvg: number | null
  hrMax: number | null
}

export interface PlannedSession {
  date: string
  type: PlanType
  distanceM: number | null
  durationS: number | null
  targetHrMin: number | null
  targetHrMax: number | null
}

export interface Weather {
  tempC: number | null
  feelsLikeC: number | null
  humidityPct: number | null
  windKmh: number | null
}

export interface Warning {
  code: string
  level: Level
  /** One-sentence bottom line in Dutch. */
  message: string
  /** A few words for the session bottom line, e.g. "te hard". */
  short: string
  /** The numbers behind the warning. */
  data: Record<string, number | string | boolean | null>
}

export interface Lap {
  lapIndex: number
  startOffsetS: number
  durationS: number
  distanceM: number
  hrAvg: number | null
  hrMax: number | null
  paceSPerKm: number | null
}

export interface SessionLogEntry {
  feeling: number | null
  breathing: number | null
  inhalerBefore: boolean | null
  complaint: string | null
  complaintLocation: string | null
  note: string | null
}
