// Morning health check: compares last night / yesterday with the athlete's own
// normal (previous 28 days) and lists notable changes. Pure and tested.

export interface HealthDay {
  date: string
  status: 'green' | 'orange' | 'red' | null
  nrStatus: number | null
  hrv: number | null
  nightHr: number | null
  breathingRate: number | null
  sleepS: number | null
  dayHrRest: number | null
  loadStatus: string | null
}

export interface HealthSignal { key: string; level: 'warn' | 'alert'; text: string }

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null)
  return v.length >= 7 ? v.reduce((a, b) => a + b, 0) / v.length : null
}
const n1 = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',')
const hm = (s: number) => `${Math.floor(s / 3600)}u${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`

/** today = last night's row; yesterday = the day before (for daytime HR); history = earlier days. */
export function healthSignals(today: HealthDay | null, yesterday: HealthDay | null, history: HealthDay[]) {
  const signals: HealthSignal[] = []
  const norm = {
    hrv: avg(history.map((d) => d.hrv)), nightHr: avg(history.map((d) => d.nightHr)),
    breathing: avg(history.map((d) => d.breathingRate)), dayHr: avg(history.map((d) => d.dayHrRest)),
  }
  if (today) {
    if (today.nightHr != null && norm.nightHr != null && today.nightHr - norm.nightHr >= 4) {
      const d = today.nightHr - norm.nightHr
      signals.push({ key: 'night_hr', level: d >= 7 ? 'alert' : 'warn', text: `Hartslag vannacht ${Math.round(d)} slagen hoger dan normaal (${today.nightHr} i.p.v. ${Math.round(norm.nightHr)}).` })
    }
    if (today.hrv != null && norm.hrv != null && today.hrv < norm.hrv * 0.85) {
      const pct = Math.round((1 - today.hrv / norm.hrv) * 100)
      signals.push({ key: 'hrv', level: pct >= 25 ? 'alert' : 'warn', text: `HRV ${pct} % lager dan normaal (${Math.round(today.hrv)} i.p.v. ${Math.round(norm.hrv)} ms).` })
    }
    if (today.breathingRate != null && norm.breathing != null && today.breathingRate - norm.breathing >= 1) {
      signals.push({ key: 'breathing', level: 'warn', text: `Ademfrequentie vannacht hoger dan normaal (${n1(today.breathingRate)} i.p.v. ${n1(norm.breathing)} per minuut).` })
    }
    if (today.sleepS != null && today.sleepS < 6 * 3600) signals.push({ key: 'sleep', level: 'warn', text: `Kort geslapen: ${hm(today.sleepS)}.` })
    if (today.status === 'red') signals.push({ key: 'recharge', level: 'alert', text: `Nightly Recharge ${today.nrStatus ?? ''}/6: slecht hersteld.`.replace(' /6', '') })
    if (today.loadStatus === 'OVERREACHING') signals.push({ key: 'load', level: 'warn', text: 'Trainingsbelasting: te veel (laatste 7 dagen t.o.v. 28).' })
  }
  if (yesterday?.dayHrRest != null && norm.dayHr != null && yesterday.dayHrRest - norm.dayHr >= 5) {
    const d = yesterday.dayHrRest - norm.dayHr
    signals.push({ key: 'day_hr', level: d >= 8 ? 'alert' : 'warn', text: `Rusthartslag overdag gisteren ${Math.round(d)} slagen hoger dan normaal (${yesterday.dayHrRest} i.p.v. ${Math.round(norm.dayHr)}).` })
  }
  signals.sort((a, b) => (a.level === b.level ? 0 : a.level === 'alert' ? -1 : 1))
  // Several heart signals together is a classic early sign of illness or overtraining
  const heart = signals.filter((s) => ['night_hr', 'hrv', 'day_hr', 'breathing'].includes(s.key)).length
  const title = !signals.length ? 'Ochtendcheck: alles normaal'
    : heart >= 2 ? 'Ochtendcheck: je lichaam geeft signalen'
      : signals[0].level === 'alert' ? 'Ochtendcheck: let op' : 'Ochtendcheck: kleine afwijking'
  const advice = heart >= 2 ? 'Meerdere signalen tegelijk kunnen wijzen op vermoeidheid of een beginnende verkoudheid. Houd het vandaag rustig en kijk hoe je je voelt.'
    : signals.length ? 'Houd er vandaag rekening mee; het dagadvies in Coach houdt er al rekening mee.' : 'Je waarden zijn normaal voor jou.'
  return { signals, changed: signals.length > 0, title, advice, hasHistory: norm.nightHr != null || norm.hrv != null }
}
