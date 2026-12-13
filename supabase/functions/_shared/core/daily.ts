// Daily signals and the day advice. Pure and tested.
import { addDays } from './metrics.ts'
import type { PlannedSession, PlanType } from './types.ts'
import { aqiLabel, pollenSummary, type AirAt } from './weather.ts'

/** Continuous HR (5-min samples) → resting and average HR while awake (08:00–22:00). */
export function daytimeHr(samples: { heart_rate: number; sample_time: string }[] | null | undefined) {
  const pts = (samples ?? [])
    .map((s) => ({ min: Number(s.sample_time.slice(0, 2)) * 60 + Number(s.sample_time.slice(3, 5)), hr: s.heart_rate }))
    .filter((p) => p.hr > 30 && p.hr < 220 && p.min >= 8 * 60 && p.min < 22 * 60)
    .sort((a, b) => a.min - b.min)
  if (pts.length < 12) return null // less than an hour of data
  let rest = Infinity
  for (let i = 0; i + 5 < pts.length; i++) {
    const w = pts.slice(i, i + 6) // ~30 minutes
    if (w[5].min - w[0].min > 40) continue // gap in data
    rest = Math.min(rest, w.reduce((a, p) => a + p.hr, 0) / 6)
  }
  const avg = pts.reduce((a, p) => a + p.hr, 0) / pts.length
  return { rest: isFinite(rest) ? Math.round(rest) : null, avg: Math.round(avg), samples: pts.length }
}

export const LOAD_STATUS_NL: Record<string, string> = {
  DETRAINING: 'minder dan je gewend bent', MAINTAINING: 'op peil', PRODUCTIVE: 'productief',
  PRODUCTIVE_ALMOST_OVERREACHING: 'productief, bijna te veel', OVERREACHING: 'te veel',
  RECOVERY_AFTER_OVERREACHING: 'herstel na te veel', PRODUCTIVE_DROPPED_FROM_OVERREACHING: 'productief, net uit te veel',
}

// ---------------------------------------------------------------------------
// Day advice
// ---------------------------------------------------------------------------
type Tone = 'ok' | 'info' | 'warn' | 'alert'
export interface Reason { tone: Tone; text: string }

export interface DayInput {
  today: string
  planned: (PlannedSession & { plannedTime?: string | null }) | null
  recovery: {
    status: 'green' | 'orange' | 'red' | null; nrStatus: number | null; sleepS: number | null; sleepScore: number | null
    hrv: number | null; nightHr: number | null; breathingRate: number | null
  } | null
  baseline: { hrv: number | null; nightHr: number | null; dayHrRest: number | null; breathingRate: number | null }
  dayHrRestYesterday: number | null
  load: { status: string | null; ratio: number | null } | null
  footballYesterday: boolean
  footballTomorrow: boolean
  recentComplaint: string | null
  weather: { temp_c: number | null; feels_like_c: number | null; humidity_pct: number | null; air?: AirAt | null } | null
  maxRunKm: number | null
  easyHr: [number, number] | null
  heatThresholdC: number
  /** The planned training of today has already been done */
  doneToday?: boolean
  /** Active injury or illness: advice is about recovery, not training */
  pause?: { kind: 'blessure' | 'ziek'; bodyPart: string | null; since: string } | null
}

export interface Suggestion { type: PlanType; distanceM: number | null; durationS: number | null; targetHrMin: number | null; targetHrMax: number | null; note: string }
export interface DayAdvice {
  level: 0 | 1 | 2 // 0 as planned, 1 lighter, 2 rest
  tone: Tone
  headline: string
  summary: string
  reasons: Reason[]
  suggestion: Suggestion | null // only when it differs from the plan
}

const HARD: PlanType[] = ['interval', 'tempo', 'race']
const LABEL: Record<string, string> = {
  easy: 'rustige run', long: 'lange duurloop', interval: 'intervaltraining', tempo: 'tempoloop', race: 'wedstrijd', football: 'voetbal', rest: 'rust', other: 'training',
}
const km = (m: number) => String(Math.round(m / 500) / 2).replace('.', ',')
const roundKm = (m: number) => Math.max(1000, Math.round(m / 500) * 500)

function pauseAdvice(x: DayInput): DayAdvice {
  const raw = x.pause!
  const lower = (t: string | null) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t)
  const p = { ...raw, bodyPart: lower(raw.bodyPart) }
  const days = Math.round((Date.parse(`${x.today}T12:00:00Z`) - Date.parse(`${p.since}T12:00:00Z`)) / 86_400_000)
  const what = p.kind === 'ziek' ? 'ziek' : `blessure${p.bodyPart ? ` (${p.bodyPart})` : ''}`
  const reasons: Reason[] = [{ tone: 'alert', text: `${p.kind === 'ziek' ? 'Ziek' : 'Blessure'} gemeld${days > 0 ? ` sinds ${days} dag${days === 1 ? '' : 'en'}` : ' vandaag'}.` }]
  if (x.recovery?.status) reasons.push({ tone: x.recovery.status === 'green' ? 'ok' : 'warn', text: `Herstel vannacht: ${x.recovery.status === 'green' ? 'goed' : x.recovery.status === 'orange' ? 'half' : 'slecht'}.` })
  if (x.planned && x.planned.type !== 'rest') reasons.push({ tone: 'warn', text: `Er staat nog een ${LABEL[x.planned.type]} gepland: zet die op rust.` })
  return {
    level: 2, tone: 'alert',
    headline: p.kind === 'ziek' ? 'Herstellen: geen training' : `Herstellen van je ${p.bodyPart ?? 'blessure'}`,
    summary: p.kind === 'ziek'
      ? 'Rust tot je koortsvrij bent en je je weer goed voelt; begin daarna rustig.'
      : `Geen training met je ${what}. Volg het advies van je fysio; meld je weer fit zodra je pijnvrij kunt wandelen en traplopen.`,
    reasons,
    suggestion: x.planned && x.planned.type !== 'rest' ? { type: 'rest', distanceM: null, durationS: null, targetHrMin: null, targetHrMax: null, note: `Rust vanwege ${what}.` } : null,
  }
}

export function dayAdvice(x: DayInput): DayAdvice {
  if (x.pause) return pauseAdvice(x)
  const reasons: Reason[] = []
  let level = 0 as 0 | 1 | 2
  const bump = (l: 1 | 2) => { if (l > level) level = l }
  const p = x.planned
  const hard = !!p && HARD.includes(p.type)
  const r = x.recovery

  // Night recovery
  if (r?.status === 'red') { bump(2); reasons.push({ tone: 'alert', text: `Slecht hersteld vannacht${r.nrStatus ? ` (Nightly Recharge ${r.nrStatus}/6)` : ''}.` }) }
  else if (r?.status === 'orange') { bump(1); reasons.push({ tone: 'warn', text: `Half hersteld vannacht${r.nrStatus ? ` (Nightly Recharge ${r.nrStatus}/6)` : ''}.` }) }
  else if (r?.status === 'green') reasons.push({ tone: 'ok', text: 'Goed hersteld vannacht.' })
  else reasons.push({ tone: 'info', text: 'Nog geen herstelmeting van vannacht.' })
  if (r?.sleepS != null && r.sleepS < 6 * 3600) { bump(1); reasons.push({ tone: 'warn', text: `Kort geslapen: ${Math.floor(r.sleepS / 3600)}u${String(Math.round((r.sleepS % 3600) / 60)).padStart(2, '0')}.` }) }

  // Daytime resting heart rate (yesterday) vs. normal
  if (x.dayHrRestYesterday != null && x.baseline.dayHrRest != null) {
    const d = x.dayHrRestYesterday - x.baseline.dayHrRest
    if (d >= 8) { bump(2); reasons.push({ tone: 'alert', text: `Rusthartslag overdag gisteren ${Math.round(d)} slagen hoger dan normaal (${x.dayHrRestYesterday} i.p.v. ${Math.round(x.baseline.dayHrRest)}): mogelijk moe of iets onder de leden.` }) }
    else if (d >= 5) { bump(1); reasons.push({ tone: 'warn', text: `Rusthartslag overdag gisteren ${Math.round(d)} slagen hoger dan normaal.` }) }
    else reasons.push({ tone: 'ok', text: `Rusthartslag overdag normaal (${x.dayHrRestYesterday}).` })
  }

  // Night breathing rate (lungs)
  if (r?.breathingRate != null && x.baseline.breathingRate != null && r.breathingRate - x.baseline.breathingRate >= 1) {
    bump(1)
    reasons.push({ tone: 'warn', text: `Ademfrequentie vannacht hoger dan normaal (${String(r.breathingRate).replace('.', ',')} i.p.v. ${String(Math.round(x.baseline.breathingRate * 10) / 10).replace('.', ',')} per minuut). Neem je pufje mee.` })
  }

  // Training load (Polar cardio load status)
  const ls = x.load?.status
  if (ls === 'OVERREACHING' || ls === 'RECOVERY_AFTER_OVERREACHING') { bump(1); reasons.push({ tone: 'warn', text: `Je trainingsbelasting is ${LOAD_STATUS_NL[ls]} (laatste 7 dagen t.o.v. 28).` }) }
  else if (ls === 'PRODUCTIVE_ALMOST_OVERREACHING') { if (hard) bump(1); reasons.push({ tone: 'warn', text: 'Je trainingsbelasting is productief, maar bijna te veel.' }) }
  else if (ls && LOAD_STATUS_NL[ls]) reasons.push({ tone: ls === 'DETRAINING' ? 'info' : 'ok', text: `Trainingsbelasting ${LOAD_STATUS_NL[ls]}.` })

  // Football around today
  if (hard && (x.footballYesterday || x.footballTomorrow)) { bump(1); reasons.push({ tone: 'warn', text: `${x.footballYesterday ? 'Gisteren' : 'Morgen'} voetbal: geen tweede harde dag ernaast.` }) }

  // Complaints
  if (x.recentComplaint) { bump(1); reasons.push({ tone: 'warn', text: `Recente klacht: ${x.recentComplaint}. Bij pijn: niet doorlopen.` }) }

  // Weather and air (advice, never a reason to cancel on its own)
  const w = x.weather
  if (w) {
    if (w.temp_c != null && w.temp_c > x.heatThresholdC) reasons.push({ tone: 'info', text: `${Math.round(w.temp_c)} °C: hogere hartslag verwacht, loop op hartslag.` })
    if ((w.feels_like_c ?? w.temp_c ?? 10) < 3) reasons.push({ tone: 'info', text: `Koude lucht (gevoel ${Math.round(w.feels_like_c ?? w.temp_c!)} °C): rustig inlopen, buff voor je mond.` })
    if (w.humidity_pct != null && w.humidity_pct > 85) reasons.push({ tone: 'info', text: `Vochtige lucht (${Math.round(w.humidity_pct)} %).` })
    const aqi = w.air?.european_aqi
    if (aqi != null && aqi > 60) reasons.push({ tone: 'warn', text: `Luchtkwaliteit ${aqiLabel(aqi)}: pufje bij de hand.` })
    const pol = pollenSummary(w.air?.pollen)
    if (pol?.level === 'hoog') reasons.push({ tone: 'warn', text: `Veel ${pol.type}pollen: pufje bij de hand.` })
  }

  const tone: Tone = level === 2 ? 'alert' : level === 1 ? 'warn' : 'ok'
  const hr = x.easyHr
  if (x.doneToday) {
    return {
      level, tone: level ? 'warn' : 'ok', headline: 'Training gedaan: nu herstellen',
      summary: level
        ? 'Je lichaam gaf vanochtend al signalen. Houd de rest van de dag rustig, eet en drink goed en ga op tijd slapen.'
        : 'Goed gedaan. Eet en drink goed en ga op tijd slapen; morgenochtend kijkt het advies opnieuw.',
      reasons, suggestion: null,
    }
  }
  // No plan (or rest planned)
  if (!p || p.type === 'rest') {
    if (level === 0) return { level, tone: 'ok', headline: p ? 'Rustdag gepland' : 'Vrije dag', summary: p ? 'Je bent goed hersteld; geniet van je rustdag.' : `Niets gepland. Zin in iets? Hooguit 30–40 min rustig${hr ? ` (${hr[0]}–${hr[1]} bpm)` : ''}.`, reasons, suggestion: null }
    return { level, tone, headline: p ? 'Rustdag: precies goed' : 'Vandaag liever rust', summary: p ? 'Je lichaam kan de rust goed gebruiken.' : 'Er staat niets gepland, en dat is goed: je lichaam kan de rust gebruiken.', reasons, suggestion: null }
  }
  if (p.type === 'football') {
    return { level, tone, headline: level ? 'Voetbal: doe het rustig aan' : 'Voetbal zoals gepland', summary: level ? 'Je bent niet helemaal fit; speel minder minuten of houd het rustiger.' : 'Je bent er klaar voor.', reasons, suggestion: null }
  }

  // Distance cap
  let dist = p.distanceM
  const capped = x.maxRunKm != null && dist != null && dist > x.maxRunKm * 1000
  if (capped) { dist = x.maxRunKm! * 1000; reasons.push({ tone: 'warn', text: `Gepland ${km(p.distanceM!)} km is boven je limiet van ${km(x.maxRunKm! * 1000)} km.` }) }

  if (level === 2) {
    return {
      level, tone, headline: 'Rust vandaag', summary: `In plaats van je ${LABEL[p.type]}: rust, of hooguit 20 min heel rustig wandelen of joggen.`, reasons,
      suggestion: { type: 'rest', distanceM: null, durationS: null, targetHrMin: null, targetHrMax: null, note: `Aangepast op dagadvies (was ${LABEL[p.type]}).` },
    }
  }
  if (level === 1) {
    const base = dist ?? null
    const newDist = base ? roundKm(base * 0.8) : null
    const newDur = !base && p.durationS ? Math.round((p.durationS * 0.8) / 300) * 300 : null
    const headline = hard
      ? `Rustige run${newDist ? ` ${km(newDist)} km` : ''} in plaats van ${LABEL[p.type]}`
      : `${LABEL[p.type][0].toUpperCase()}${LABEL[p.type].slice(1)} ${newDist ? `${km(newDist)} km, niet ${km(p.distanceM!)}` : newDur ? `${newDur / 60} min` : 'korter'}`
    return {
      level, tone, headline,
      summary: `Korter en rustig${hr ? `, ${hr[0]}–${Math.min(hr[1], (p.targetHrMax ?? hr[1]))} bpm` : ''}. De ${hard ? 'harde training' : 'rest'} schuift op.`, reasons,
      suggestion: { type: hard ? 'easy' : p.type, distanceM: newDist, durationS: newDur ?? (newDist ? null : p.durationS), targetHrMin: hr?.[0] ?? p.targetHrMin, targetHrMax: hr?.[1] ?? p.targetHrMax, note: `Aangepast op dagadvies (was ${LABEL[p.type]}${p.distanceM ? ` ${km(p.distanceM)} km` : ''}).` },
    }
  }
  return {
    level, tone: capped ? 'warn' : 'ok',
    headline: `Zoals gepland: ${LABEL[p.type]}${dist ? ` ${km(dist)} km` : p.durationS ? ` ${Math.round(p.durationS / 60)} min` : ''}`,
    summary: p.targetHrMin || p.targetHrMax ? `Doel ${p.targetHrMin ?? ''}–${p.targetHrMax ?? ''} bpm.` : 'Je bent er klaar voor.',
    reasons,
    suggestion: capped ? { type: p.type, distanceM: dist, durationS: p.durationS, targetHrMin: p.targetHrMin, targetHrMax: p.targetHrMax, note: 'Afstand begrensd op je limiet.' } : null,
  }
}

export { addDays }
