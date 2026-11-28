// Breathing vs. conditions: groups the athlete's breathing score (session log,
// 1 = benauwd … 5 = vrij) by weather, air quality, pollen, inhaler use and
// intensity. Descriptive only (correlation, not causation).

export interface BreathingRow {
  date: string
  breathing: number | null
  inhalerBefore: boolean | null
  complaint: string | null
  hard: boolean // interval/tempo/race/football
  tempC: number | null
  humidityPct: number | null
  dewPointC: number | null
  aqi: number | null
  pollenLevel: 'geen' | 'laag' | 'matig' | 'hoog' | null
}

export interface Group { label: string; n: number; avg: number | null }
export interface Factor { key: string; title: string; groups: Group[]; effect: number | null; worst: string | null }

const MIN_N = 3
export const MIN_LOGS = 8

function groupBy(rows: BreathingRow[], key: string, title: string, bands: [string, (r: BreathingRow) => boolean][]): Factor {
  const groups = bands.map(([label, f]) => {
    const xs = rows.filter(f).map((r) => r.breathing!)
    return { label, n: xs.length, avg: xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null }
  })
  const valid = groups.filter((g) => g.n >= MIN_N && g.avg != null)
  if (valid.length < 2) return { key, title, groups, effect: null, worst: null }
  const best = valid.reduce((a, b) => (b.avg! > a.avg! ? b : a))
  const worst = valid.reduce((a, b) => (b.avg! < a.avg! ? b : a))
  return { key, title, groups, effect: Math.round((best.avg! - worst.avg!) * 10) / 10, worst: worst.label }
}

export function analyzeBreathing(all: BreathingRow[]) {
  const rows = all.filter((r) => r.breathing != null)
  const factors: Factor[] = [
    groupBy(rows, 'humidity', 'Luchtvochtigheid', [
      ['< 65 %', (r) => r.humidityPct != null && r.humidityPct < 65],
      ['65–85 %', (r) => r.humidityPct != null && r.humidityPct >= 65 && r.humidityPct <= 85],
      ['> 85 %', (r) => r.humidityPct != null && r.humidityPct > 85],
    ]),
    groupBy(rows, 'temp', 'Temperatuur', [
      ['< 5 °C', (r) => r.tempC != null && r.tempC < 5],
      ['5–15 °C', (r) => r.tempC != null && r.tempC >= 5 && r.tempC <= 15],
      ['> 15 °C', (r) => r.tempC != null && r.tempC > 15],
    ]),
    groupBy(rows, 'air', 'Luchtkwaliteit', [
      ['goed/redelijk', (r) => r.aqi != null && r.aqi <= 40],
      ['matig of slechter', (r) => r.aqi != null && r.aqi > 40],
    ]),
    groupBy(rows, 'pollen', 'Pollen', [
      ['geen/laag', (r) => r.pollenLevel === 'geen' || r.pollenLevel === 'laag'],
      ['matig/hoog', (r) => r.pollenLevel === 'matig' || r.pollenLevel === 'hoog'],
    ]),
    groupBy(rows, 'inhaler', 'Pufje vooraf', [
      ['ja', (r) => r.inhalerBefore === true],
      ['nee', (r) => r.inhalerBefore === false],
    ]),
    groupBy(rows, 'intensity', 'Soort training', [
      ['rustig', (r) => !r.hard],
      ['hard (incl. voetbal)', (r) => r.hard],
    ]),
  ]
  const inhalerKnown = rows.filter((r) => r.inhalerBefore != null)
  const strongest = factors.filter((f) => f.effect != null && f.effect >= 0.5).sort((a, b) => b.effect! - a.effect!)[0] ?? null
  const fmt = (n: number) => String(n).replace('.', ',')
  let headline: string
  if (rows.length < MIN_LOGS) {
    headline = `Nog ${MIN_LOGS - rows.length} ingevulde sessielogs nodig voor een eerste patroon (nu ${rows.length}). Vul na elke training je ademhaling en pufje in.`
  } else if (strongest) {
    const g = strongest.groups.find((x) => x.label === strongest.worst)!
    headline = `Je ademhaling scoort het laagst bij ${strongest.title.toLowerCase()} ${strongest.worst} (gem. ${fmt(g.avg!)} van 5, ${g.n}×), ${fmt(strongest.effect!)} punt lager dan je beste groep.`
  } else {
    headline = `Geen duidelijk verschil in je ademhaling tussen weer, luchtkwaliteit, pollen of pufje (${rows.length} logs).`
  }
  return {
    logged: rows.length,
    avgBreathing: rows.length ? Math.round((rows.reduce((a, r) => a + r.breathing!, 0) / rows.length) * 10) / 10 : null,
    inhalerShare: inhalerKnown.length ? Math.round((inhalerKnown.filter((r) => r.inhalerBefore).length / inhalerKnown.length) * 100) / 100 : null,
    complaints: rows.filter((r) => r.complaint).length,
    factors, strongest: strongest?.key ?? null, headline,
    caveat: 'Dit zijn samenhangen, geen oorzaken. Bespreek patronen met je longarts.',
  }
}

// deno-lint-ignore no-explicit-any
type Json = any

/** Build a row from a session record (as stored: weather JSON, metrics, log). */
export function breathingRowFrom(s: Json): BreathingRow {
  const one = (v: Json) => (Array.isArray(v) ? v[0] ?? null : v ?? null)
  const m = one(s.session_metrics)
  const log = one(s.session_log)
  const w = s.weather && !s.weather.unavailable ? s.weather : null
  const p = w?.air?.pollen
  let pollenLevel: BreathingRow['pollenLevel'] = null
  if (p) {
    const HIGH: Record<string, number> = { grass: 50, birch: 100, alder: 100, mugwort: 30, ragweed: 20 }
    const r = Math.max(...Object.entries(p).filter(([, v]) => v != null).map(([k, v]) => (v as number) / HIGH[k]), -1)
    const max = Math.max(...Object.values(p).filter((v) => v != null) as number[], -1)
    pollenLevel = r < 0 ? null : max < 1 ? 'geen' : r < 0.2 ? 'laag' : r < 1 ? 'matig' : 'hoog'
  }
  return {
    date: s.local_date, breathing: log?.breathing ?? null, inhalerBefore: log?.inhaler_before ?? null, complaint: log?.complaint ?? null,
    hard: s.sport === 'football' || ['interval', 'tempo', 'race'].includes(m?.intensity_class ?? ''),
    tempC: w?.temp_c ?? null, humidityPct: w?.humidity_pct ?? null, dewPointC: w?.dew_point_c ?? null,
    aqi: w?.air?.european_aqi ?? null, pollenLevel,
  }
}
