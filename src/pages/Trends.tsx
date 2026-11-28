import { useEffect, useMemo, useState } from 'react'
import { BottomLine, type Tone } from '../components/BottomLine'
import { BarChart, LineChart, ShareBars } from '../components/Charts'
import { Goals } from '../components/Goals'
import { BreathingCard } from '../components/BreathingCard'
import { listSessions, type SessionRow } from '../lib/queries'
import { getRules, getSettings } from '../lib/data'
import { fmtDay, todayLocal } from '../lib/ui'
import { addDays } from '../../supabase/functions/_shared/core/metrics'
import { lowShareSignal, summarizeWeek, weekStart, type WeekSessionInput } from '../../supabase/functions/_shared/core/weekly'
import { fmtNum, fmtPace } from '../../supabase/functions/_shared/core/format'
import { DEFAULT_RULES, type RulesConfig } from '../../supabase/functions/_shared/core/rules'

const PERIODS = [[13, '3 mnd'], [26, '6 mnd'], [52, '12 mnd']] as const
const dayNum = (d: string) => Date.parse(`${d}T12:00:00Z`) / 86_400_000
const numDay = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10)
const short = (d: string) => fmtDay(d, { day: 'numeric', month: 'short' })

function toWeekInput(s: SessionRow): WeekSessionInput {
  return {
    localDate: s.local_date, sport: s.sport, durationS: s.duration_s, distanceM: s.distance_m, cardioLoad: s.cardio_load,
    intensityClass: (s.session_metrics?.intensity_class ?? null) as WeekSessionInput['intensityClass'],
    zoneSeconds: s.session_metrics?.zone_seconds ?? null, warnings: s.session_metrics?.warnings ?? [],
    complaint: s.session_log?.complaint ?? null,
  }
}

export function Trends() {
  const [weeks, setWeeks] = useState<number>(26)
  const [rows, setRows] = useState<SessionRow[] | null>(null)
  const [band, setBand] = useState<[number | null, number | null]>([null, null])
  const [rules, setRules] = useState<RulesConfig>(DEFAULT_RULES)
  const today = todayLocal()
  useEffect(() => {
    getSettings().then((s) => setBand([s.easy_hr_min, s.easy_hr_max])).catch(() => {})
    getRules().then(setRules).catch(() => {})
  }, [])
  useEffect(() => {
    listSessions({ from: addDays(weekStart(today), -7 * (weeks - 1)) }).then((r) => setRows(r.reverse())).catch(() => setRows([]))
  }, [weeks, today])

  const d = useMemo(() => {
    const all = rows ?? []
    const easy = all.filter((s) => s.session_metrics?.pace_at_easy_hr != null)
    const eff = easy.map((s) => ({
      x: dayNum(s.local_date), y: Number(s.session_metrics!.pace_at_easy_hr), hollow: s.session_metrics!.heat_flag,
      label: `${short(s.local_date)} · ${fmtPace(Number(s.session_metrics!.pace_at_easy_hr))}/km bij ${s.hr_avg} bpm${s.session_metrics!.heat_flag ? ' · warm' : ''}`,
    }))
    const drift = all.filter((s) => s.sport === 'running' && s.session_metrics?.intensity_class === 'easy' && s.session_metrics.decoupling_pct != null)
      .map((s) => ({ x: dayNum(s.local_date), y: Number(s.session_metrics!.decoupling_pct), hollow: s.session_metrics!.heat_flag,
        label: `${short(s.local_date)} · drift ${fmtNum(Number(s.session_metrics!.decoupling_pct), 1)} %${s.session_metrics!.heat_flag ? ' · warm' : ''}` }))
    const starts = Array.from({ length: weeks }, (_, i) => addDays(weekStart(today), -7 * (weeks - 1 - i)))
    const inputs = all.map(toWeekInput)
    const summaries = starts.map((w) => summarizeWeek(w, inputs))
    // trend verdict: first vs last third of the cool easy runs; if too few cool runs, use all (with caveat)
    const cool = eff.filter((p) => !p.hollow)
    const base = cool.length >= 6 ? cool : eff
    const caveat = base === eff && eff.some((p) => p.hollow) ? ' (inclusief warme dagen, dus voorzichtig)' : ''
    let verdict: [Tone, string] = ['info', 'Nog te weinig rustige runs in je hartslagband voor een trend (minstens 6 nodig).']
    if (base.length >= 6) {
      const k = Math.max(2, Math.floor(base.length / 3))
      const a = base.slice(0, k).reduce((s, p) => s + p.y, 0) / k
      const b = base.slice(-k).reduce((s, p) => s + p.y, 0) / k
      const diff = a - b // positive = faster now
      verdict = Math.abs(diff) < 4
        ? ['info', `Fitheid stabiel: rond ${fmtPace(b)}/km bij je rustige hartslag${caveat}.`]
        : diff > 0 ? ['ok', `Je wordt fitter: van ${fmtPace(a)} naar ${fmtPace(b)}/km bij dezelfde hartslag${caveat}.`]
          : ['warn', `Fitheid loopt terug: van ${fmtPace(a)} naar ${fmtPace(b)}/km bij dezelfde hartslag${caveat}.`]
    }
    const signal = lowShareSignal(inputs, weekStart(today), rules.lowShareMin)
    return { eff, drift, summaries, verdict, signal }
  }, [rows, weeks, today, rules.lowShareMin])

  return (
    <section>
      <h1>Trends</h1>
      <BottomLine tone={rows ? d.verdict[0] : 'info'}>{rows ? d.verdict[1] : 'Laden…'}</BottomLine>
      <div className="seg" role="group" aria-label="Periode" style={{ marginBottom: 12 }}>
        {PERIODS.map(([w, l]) => <button key={w} className={weeks === w ? 'on' : ''} onClick={() => setWeeks(w)}>{l}</button>)}
      </div>

      <Goals recent={(rows ?? []).filter((r) => r.local_date >= addDays(today, -56))} />

      <div className="card stack">
        <h2>Aerobe efficiëntie</h2>
        <p className="muted small" style={{ margin: 0 }}>Tempo van easy runs met een gemiddelde hartslag tussen {band[0] ?? '…'} en {band[1] ?? '…'} bpm. Hoger is sneller. De stippellijn is de trend.</p>
        <div className="legend"><span><i className="swatch s1" style={{ borderRadius: '50%' }} />rustige run</span><span><i className="swatch hollow" />warm (&gt; {rules.heatThresholdC} °C), telt alleen mee als er te weinig koele runs zijn</span></div>
        <LineChart points={d.eff} yFmt={fmtPace} invert trend xFmt={(x) => short(numDay(x))} emptyText="Nog geen easy runs binnen je easy-band in deze periode." />
      </div>

      <BreathingCard rows={rows ?? []} />

      <div className="card stack">
        <h2>Drift per easy run</h2>
        <p className="muted small" style={{ margin: 0 }}>Hoeveel je hartslag oploopt bij gelijk tempo. Boven {rules.decouplingMaxPct} % wordt gemarkeerd.</p>
        <LineChart points={d.drift} yFmt={(v) => `${fmtNum(v, 0)} %`} xFmt={(x) => short(numDay(x))} emptyText="Nog geen easy runs met genoeg data." />
      </div>

      <div className="card stack">
        <h2>Weekvolume hardlopen</h2>
        <BarChart emptyText="Geen hardloopkilometers in deze periode."
          bars={d.summaries.map((w) => ({ key: w.weekStart, label: short(w.weekStart), value: w.runKm, readout: `Week ${short(w.weekStart)}: ${fmtNum(w.runKm, 1)} km in ${w.runCount} runs (langste ${fmtNum(w.longestRunKm, 1)} km)` }))}
          yFmt={(v) => `${fmtNum(v, 0)}`} />
      </div>

      <div className="card stack">
        <h2>Voetbal per week</h2>
        <BarChart emptyText="Geen voetbal in deze periode."
          bars={d.summaries.map((w) => ({ key: w.weekStart, label: short(w.weekStart), value: Math.round(w.footballDurationS / 60), tone: 's2' as const,
            readout: `Week ${short(w.weekStart)}: ${w.footballCount}× voetbal, ${Math.round(w.footballDurationS / 60)} min${w.footballLoad ? `, Cardio Load ${w.footballLoad}` : ''}` }))}
          yFmt={(v) => `${Math.round(v)}′`} />
      </div>

      <div className="card stack">
        <h2>80/20 per week</h2>
        {d.signal ? <div className="warning">{d.signal.message}</div>
          : <p className="muted small" style={{ margin: 0 }}>Over de laatste 4 weken zit je boven de {Math.round(rules.lowShareMin * 100)} % laag. De stippellijn is die grens.</p>}
        <ShareBars minShare={rules.lowShareMin} weeks={d.summaries.map((w) => ({
          key: w.weekStart, label: short(w.weekStart), low: w.lowShare,
          readout: w.lowShare == null ? `Week ${short(w.weekStart)}: geen data` : `Week ${short(w.weekStart)}: ${Math.round(w.lowShare * 100)} % laag, ${Math.round((1 - w.lowShare) * 100)} % hoog`,
        }))} />
      </div>
    </section>
  )
}
