// Dutch number/time formatting used in bottom lines and the UI.

export function fmtNum(n: number, decimals = 1): string {
  return n.toFixed(decimals).replace('.', ',')
}

export function fmtKm(m: number | null | undefined, decimals = 1): string {
  return m == null ? '–' : fmtNum(m / 1000, decimals)
}

/** 342 → "5:42" */
export function fmtPace(sPerKm: number | null | undefined): string {
  if (sPerKm == null || !isFinite(sPerKm) || sPerKm <= 0) return '–'
  const s = Math.round(sPerKm)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** 3725 → "1:02:05", 1500 → "25:00" */
export function fmtDuration(totalS: number | null | undefined): string {
  if (totalS == null) return '–'
  const s = Math.round(totalS)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}

export function fmtPct(fraction: number | null | undefined, decimals = 0): string {
  return fraction == null ? '–' : `${fmtNum(fraction * 100, decimals)} %`
}

export const INTENSITY_LABEL: Record<string, string> = {
  easy: 'Rustige run',
  long: 'Lange duurloop',
  interval: 'Intervaltraining',
  tempo: 'Tempoloop',
  race: 'Wedstrijd/test',
  football: 'Voetbal',
  rest: 'Rust',
  other: 'Training',
}
