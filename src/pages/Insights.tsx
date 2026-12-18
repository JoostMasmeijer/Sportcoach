import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { BarChart, LineChart, ShareBars } from '../components/Charts'
import { Goals } from '../components/Goals'
import { GoalBanner } from '../components/GoalBanner'
import { BreathingCard } from '../components/BreathingCard'
import { listRecovery, listSessions, type RecoveryRow, type SessionRow } from '../lib/queries'
import { getRules, getSettings } from '../lib/data'
import { fmtDay, todayLocal } from '../lib/ui'
import { addDays } from '../../supabase/functions/_shared/core/metrics'
import { lowShareSignal, summarizeWeek, weekStart, type WeekSessionInput } from '../../supabase/functions/_shared/core/weekly'
import { analyzeBreathing, breathingRowFrom, MIN_LOGS } from '../../supabase/functions/_shared/core/breathing'
import { LOAD_STATUS_NL } from '../../supabase/functions/_shared/core/daily'
import { adherenceMeter } from '../../supabase/functions/_shared/core/adherence'
import { toAdherence } from '../components/PlanKeeping'
import { fmtNum, fmtPace } from '../../supabase/functions/_shared/core/format'
import { DEFAULT_RULES, type RulesConfig } from '../../supabase/functions/_shared/core/rules'

type Tone = 'ok' | 'warn' | 'alert' | 'info'
const PERIODS = [[13, '3 mnd'], [26, '6 mnd'], [52, '12 mnd']] as const
const dayNum = (d: string) => Date.parse(`${d}T12:00:00Z`) / 86_400_000
const numDay = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10)
const short = (d: string) => fmtDay(d, { day: 'numeric', month: 'short' })
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const PILL: Record<Tone, string> = { ok: 'goed', warn: 'let op', alert: 'let op', info: 'info' }

function Spark({ values, invert }: { values: number[]; invert?: boolean }) {
  if (values.length < 2) return null
  const lo = Math.min(...values), hi = Math.max(...values), r = hi - lo || 1
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${invert ? 4 + ((v - lo) / r) * 28 : 32 - ((v - lo) / r) * 28}`).join(' ')
  return <svg className="ispark" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} fill="none" stroke="var(--series-1)" strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></svg>
}

/** One insight: a conclusion in plain words (technical term small), a sparkline, details on tap. */
function Insight({ title, term, sub, tone, spark, invert, children }: {
  title: string; term?: string; sub: string; tone: Tone; spark?: number[]; invert?: boolean; children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="insight">
      <button className="ihead" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="ititle">{title}{term && <span className="term">{term}</span>}</span>
        <span className={`pill ${tone}`} style={{ alignSelf: 'start' }}>{PILL[tone]}</span>
        <span className="isub">{sub}</span>
        {spark && !open && <Spark values={spark} invert={invert} />}
        <span className="more">{open ? 'Minder' : 'Meer'}</span>
      </button>
      {open && <div className="ibody">{children}</div>}
    </div>
  )
}

const toWeekInput = (s: SessionRow): WeekSessionInput => ({
  localDate: s.local_date, sport: s.sport, durationS: s.duration_s, distanceM: s.distance_m, cardioLoad: s.cardio_load,
  intensityClass: (s.session_metrics?.intensity_class ?? null) as WeekSessionInput['intensityClass'],
  zoneSeconds: s.session_metrics?.zone_seconds ?? null, warnings: s.session_metrics?.warnings ?? [], complaint: s.session_log?.complaint ?? null,
})

export function Insights() {
  const [weeks, setWeeks] = useState<number>(26)
  const [rows, setRows] = useState<SessionRow[] | null>(null)
  const [rec, setRec] = useState<RecoveryRow[]>([])
  const [band, setBand] = useState<[number | null, number | null]>([null, null])
  const [rules, setRules] = useState<RulesConfig>(DEFAULT_RULES)
  const today = todayLocal()
  useEffect(() => {
    getSettings().then((s) => setBand([s.easy_hr_min, s.easy_hr_max])).catch(() => {})
    getRules().then(setRules).catch(() => {})
    listRecovery(addDays(today, -90)).then((r) => setRec([...r].reverse())).catch(() => {})
  }, [today])
  useEffect(() => {
    listSessions({ from: addDays(weekStart(today), -7 * (weeks - 1)) }).then((r) => setRows(r.reverse())).catch(() => setRows([]))
  }, [weeks, today])

  const d = useMemo(() => {
    const all = rows ?? []
    // Fitness: pace at easy heart rate
    const eff = all.filter((s) => s.session_metrics?.pace_at_easy_hr != null).map((s) => ({
      x: dayNum(s.local_date), y: Number(s.session_metrics!.pace_at_easy_hr), hollow: s.session_metrics!.heat_flag,
      label: `${short(s.local_date)} · ${fmtPace(Number(s.session_metrics!.pace_at_easy_hr))}/km bij ${s.hr_avg} bpm${s.session_metrics!.heat_flag ? ' · warm' : ''}`,
    }))
    const cool = eff.filter((p) => !p.hollow)
    const base = cool.length >= 6 ? cool : eff
    let fit: { title: string; sub: string; tone: Tone } = { title: 'Fitheid: nog te weinig data', sub: 'Minstens 6 rustige runs in je hartslagband nodig.', tone: 'info' }
    if (base.length >= 6) {
      const k = Math.max(2, Math.floor(base.length / 3))
      const a = mean(base.slice(0, k).map((p) => p.y))!, b = mean(base.slice(-k).map((p) => p.y))!
      const diff = a - b
      const note = base === eff && eff.some((p) => p.hollow) ? ' (incl. warme dagen)' : ''
      fit = Math.abs(diff) < 4 ? { title: 'Fitheid stabiel', sub: `Rond ${fmtPace(b)}/km bij rustige hartslag${note}.`, tone: 'info' }
        : diff > 0 ? { title: 'Je wordt fitter', sub: `${Math.round(diff)} sec/km sneller bij dezelfde hartslag: ${fmtPace(a)} → ${fmtPace(b)}${note}.`, tone: 'ok' }
          : { title: 'Fitheid loopt terug', sub: `${Math.round(-diff)} sec/km trager bij dezelfde hartslag: ${fmtPace(a)} → ${fmtPace(b)}${note}.`, tone: 'warn' }
    }
    // Running index
    const ri = all.filter((s) => s.running_index).map((s) => ({ x: dayNum(s.local_date), y: s.running_index!, label: `${short(s.local_date)} · Running Index ${s.running_index}` }))
    const riA = mean(ri.slice(0, 4).map((p) => p.y)), riB = mean(ri.slice(-4).map((p) => p.y))
    // Drift
    const drift = all.filter((s) => s.sport === 'running' && s.session_metrics?.intensity_class === 'easy' && s.session_metrics.decoupling_pct != null)
      .map((s) => ({ x: dayNum(s.local_date), y: Number(s.session_metrics!.decoupling_pct), hollow: s.session_metrics!.heat_flag, label: `${short(s.local_date)} · hartslag +${fmtNum(Number(s.session_metrics!.decoupling_pct), 1)} %` }))
    const driftOver = drift.slice(-6).filter((p) => p.y > rules.decouplingMaxPct).length
    // Weeks
    const starts = Array.from({ length: weeks }, (_, i) => addDays(weekStart(today), -7 * (weeks - 1 - i)))
    const inputs = all.map(toWeekInput)
    const summaries = starts.map((w) => summarizeWeek(w, inputs))
    const signal = lowShareSignal(inputs, weekStart(today), rules.lowShareMin)
    const last4 = summaries.slice(-4)
    const low4 = (() => { let l = 0, h = 0; for (const w of last4) if (w.lowShare != null) { const tot = 1; l += w.lowShare * tot; h += (1 - w.lowShare) * tot } return l + h ? l / (l + h) : null })()
    const kmThis = summaries[summaries.length - 1]?.runKm ?? 0
    const kmAvg = mean(summaries.slice(-5, -1).map((w) => w.runKm)) ?? 0
    // Breathing
    const breathing = analyzeBreathing(all.map(breathingRowFrom))
    // Recovery-based
    const dayHr = rec.filter((r) => r.day_hr_rest != null)
    const dh7 = mean(dayHr.slice(-7).map((r) => r.day_hr_rest!)), dh28 = mean(dayHr.slice(-28).map((r) => r.day_hr_rest!))
    const br = rec.filter((r) => r.breathing_rate != null)
    const br7 = mean(br.slice(-7).map((r) => r.breathing_rate!)), br28 = mean(br.slice(-28).map((r) => r.breathing_rate!))
    const loadRows = rec.filter((r) => r.load_ratio != null)
    const loadNow = [...rec].reverse().find((r) => r.load_status)
    return { eff, fit, ri, riA, riB, drift, driftOver, summaries, signal, low4, kmThis, kmAvg, breathing, dayHr, dh7, dh28, br, br7, br28, loadRows, loadNow }
  }, [rows, rec, weeks, today, rules])

  const loadTone: Tone = d.loadNow?.load_status === 'OVERREACHING' ? 'alert' : d.loadNow?.load_status?.includes('ALMOST') || d.loadNow?.load_status === 'RECOVERY_AFTER_OVERREACHING' ? 'warn' : d.loadNow ? 'ok' : 'info'

  return (
    <section>
      <h1>Inzichten</h1>
      <GoalBanner />
      <div className="seg" role="group" aria-label="Periode" style={{ marginBottom: 12 }}>
        {PERIODS.map(([w, l]) => <button key={w} className={weeks === w ? 'on' : ''} onClick={() => setWeeks(w)}>{l}</button>)}
      </div>
      {!rows ? <p className="muted">Laden…</p> : <>
        {(() => {
          const adh = (rows ?? []).map(toAdherence)
          const m = adherenceMeter(adh, 8)
          const planned = adh.filter((x) => x.sport === 'running' && x.planMatch).slice(-8)
          return (
            <Insight title={m.text} term="afspraken nakomen · afstand en duur binnen 10 % van het plan" sub={m.hint ?? 'Je houdt je goed aan wat je met je coach hebt afgesproken.'}
              tone={m.tone === 'info' ? 'info' : m.tone} spark={planned.map((x) => x.planMatch!.distanceDiffPct ?? 0)}>
              <ul className="list">{planned.slice().reverse().map((x, i) => (
                <li key={i} className="row-between" style={{ padding: '6px 0' }}><span>{short(x.localDate)} · {x.distanceM ? `${fmtNum(x.distanceM / 1000, 1)} km` : ''}</span>
                  <span className={`adh ${x.planMatch!.verdict === 'binnen plan' ? 'ok' : 'no'}`}>{x.planMatch!.verdict === 'binnen plan' ? 'binnen plan ✓' : `${x.planMatch!.distanceDiffPct != null ? `${x.planMatch!.distanceDiffPct > 0 ? '+' : ''}${Math.round(x.planMatch!.distanceDiffPct)} %` : x.planMatch!.verdict} ✗`}</span></li>
              ))}</ul>
            </Insight>
          )
        })()}

        <Insight title={d.fit.title} term="aerobe efficiëntie · tempo bij je rustige hartslag" sub={d.fit.sub} tone={d.fit.tone} spark={d.eff.map((p) => p.y)} invert>
          <p className="muted small" style={{ margin: 0 }}>Tempo van rustige runs met een gemiddelde hartslag tussen {band[0] ?? '…'} en {band[1] ?? '…'} bpm. Hoger in de grafiek is sneller.</p>
          <div className="legend"><span><i className="swatch s1" style={{ borderRadius: '50%' }} />rustige run</span><span><i className="swatch hollow" />warm (&gt; {rules.heatThresholdC} °C)</span></div>
          <LineChart points={d.eff} yFmt={fmtPace} invert trend xFmt={(x) => short(numDay(x))} emptyText="Nog geen rustige runs in je hartslagband." />
        </Insight>

        <Insight title={d.breathing.logged >= MIN_LOGS && d.breathing.strongest ? 'Ademhaling: patroon gevonden' : 'Ademhaling en omstandigheden'} term="sessielog × weer, luchtkwaliteit, pollen, pufje"
          sub={d.breathing.headline} tone={d.breathing.strongest ? 'warn' : 'info'}>
          <BreathingCard rows={rows} bare />
        </Insight>

        <Insight title={d.dh7 == null ? 'Rusthartslag overdag' : d.dh28 && d.dh7 - d.dh28 >= 3 ? 'Rusthartslag overdag hoger dan normaal' : 'Rusthartslag overdag normaal'}
          term="laagste 30 min overdag, uit je 24/7-hartslag"
          sub={d.dh7 == null ? 'Nog geen gegevens.' : `Afgelopen week ${Math.round(d.dh7)} bpm, normaal ${Math.round(d.dh28 ?? d.dh7)} bpm. Lager is beter.`}
          tone={d.dh7 != null && d.dh28 != null && d.dh7 - d.dh28 >= 3 ? 'warn' : 'ok'} spark={d.dayHr.slice(-28).map((r) => r.day_hr_rest!)}>
          <LineChart points={d.dayHr.map((r) => ({ x: dayNum(r.date), y: r.day_hr_rest!, label: `${short(r.date)} · ${r.day_hr_rest} bpm${r.steps ? ` · ${r.steps.toLocaleString('nl-NL')} stappen` : ''}` }))}
            yFmt={(v) => `${Math.round(v)}`} xFmt={(x) => short(numDay(x))} emptyText="Nog geen gegevens." />
        </Insight>

        <Insight title={d.br7 != null && d.br28 != null && d.br7 - d.br28 >= 0.7 ? 'Ademfrequentie ’s nachts hoger' : 'Ademfrequentie ’s nachts'} term="Nightly Recharge · ademhalingen per minuut tijdens je slaap"
          sub={d.br7 == null ? 'Nog geen gegevens.' : `Afgelopen week ${fmtNum(d.br7, 1)} per minuut, normaal ${fmtNum(d.br28 ?? d.br7, 1)}. Een stijging kan op je longen of een verkoudheid wijzen.`}
          tone={d.br7 != null && d.br28 != null && d.br7 - d.br28 >= 0.7 ? 'warn' : 'ok'} spark={d.br.slice(-28).map((r) => r.breathing_rate!)}>
          <LineChart points={d.br.map((r) => ({ x: dayNum(r.date), y: r.breathing_rate!, label: `${short(r.date)} · ${fmtNum(r.breathing_rate!, 1)} per minuut` }))}
            yFmt={(v) => fmtNum(v, 1)} xFmt={(x) => short(numDay(x))} emptyText="Nog geen gegevens." />
        </Insight>

        <Insight title={d.loadNow ? `Trainingsbelasting: ${LOAD_STATUS_NL[d.loadNow.load_status!] ?? 'onbekend'}` : 'Trainingsbelasting'} term="Cardio Load-status van Polar · 7 dagen t.o.v. 28 dagen"
          sub={d.loadNow?.strain != null ? `Belasting laatste 7 dagen ${fmtNum(d.loadNow.strain, 0)}, wat je gewend bent ${fmtNum(d.loadNow.tolerance ?? 0, 0)}.` : 'Nog geen gegevens.'}
          tone={loadTone} spark={d.loadRows.slice(-28).map((r) => r.load_ratio!)}>
          <p className="muted small" style={{ margin: 0 }}>Verhouding tussen recente belasting en wat je gewend bent. Rond 1 is in balans; ruim boven 1 is opbouwen of te veel.</p>
          <LineChart points={d.loadRows.map((r) => ({ x: dayNum(r.date), y: r.load_ratio!, label: `${short(r.date)} · verhouding ${fmtNum(r.load_ratio!, 2)}${r.load_status ? ` · ${LOAD_STATUS_NL[r.load_status] ?? ''}` : ''}` }))}
            yFmt={(v) => fmtNum(v, 1)} xFmt={(x) => short(numDay(x))} emptyText="Nog geen gegevens." />
        </Insight>

        <Insight title={d.signal ? 'Te weinig rustig getraind' : 'Genoeg rustig getraind'} term="80/20 · tijd in Z1–Z2 t.o.v. Z3–Z5"
          sub={d.low4 != null ? `${Math.round(d.low4 * 100)} % rustig over 4 weken (doel ${Math.round(rules.lowShareMin * 100)} %). Voetbal telt als hard.` : 'Nog geen hartslagdata.'}
          tone={d.signal ? 'warn' : 'ok'} spark={d.summaries.map((w) => w.lowShare ?? 0)}>
          <ShareBars minShare={rules.lowShareMin} weeks={d.summaries.map((w) => ({ key: w.weekStart, label: short(w.weekStart), low: w.lowShare,
            readout: w.lowShare == null ? `Week ${short(w.weekStart)}: geen data` : `Week ${short(w.weekStart)}: ${Math.round(w.lowShare * 100)} % rustig` }))} />
        </Insight>

        <Insight title={`${fmtNum(d.kmThis, 1)} km hardgelopen deze week`} term="weekvolume"
          sub={`Gemiddeld ${fmtNum(d.kmAvg, 1)} km per week de 4 weken ervoor.`} tone="info" spark={d.summaries.map((w) => w.runKm)}>
          <BarChart emptyText="Geen kilometers in deze periode." yFmt={(v) => `${fmtNum(v, 0)}`}
            bars={d.summaries.map((w) => ({ key: w.weekStart, label: short(w.weekStart), value: w.runKm, readout: `Week ${short(w.weekStart)}: ${fmtNum(w.runKm, 1)} km in ${w.runCount} runs` }))} />
          <h2 style={{ marginTop: 8 }}>Voetbal per week</h2>
          <BarChart emptyText="Geen voetbal in deze periode." yFmt={(v) => `${Math.round(v)}′`}
            bars={d.summaries.map((w) => ({ key: w.weekStart, label: short(w.weekStart), value: Math.round(w.footballDurationS / 60), tone: 's2' as const, readout: `Week ${short(w.weekStart)}: ${w.footballCount}× voetbal, ${Math.round(w.footballDurationS / 60)} min` }))} />
        </Insight>

        {d.ri.length > 0 && (
          <Insight title={`Running Index ${d.riB != null ? Math.round(d.riB) : '–'}`} term="Polars schatting van je VO2max per run"
            sub={d.riA != null && d.riB != null ? `Eerste runs in deze periode gem. ${Math.round(d.riA)}, laatste gem. ${Math.round(d.riB)}. Hoger is fitter.` : ''}
            tone={d.riA != null && d.riB != null && d.riB < d.riA - 1 ? 'warn' : 'ok'} spark={d.ri.map((p) => p.y)}>
            <LineChart points={d.ri} yFmt={(v) => `${Math.round(v)}`} trend xFmt={(x) => short(numDay(x))} emptyText="Geen Running Index." />
          </Insight>
        )}

        <Insight title={d.driftOver ? `Hartslag liep ${d.driftOver}× te veel op` : 'Hartslag bleef stabiel'} term="drift · decoupling bij rustige runs"
          sub={`In je laatste ${Math.min(6, d.drift.length)} rustige runs ${d.driftOver ? `${d.driftOver}× boven ${rules.decouplingMaxPct} %` : `steeds onder ${rules.decouplingMaxPct} %`}.`}
          tone={d.driftOver ? 'warn' : 'ok'} spark={d.drift.map((p) => p.y)}>
          <LineChart points={d.drift} yFmt={(v) => `${fmtNum(v, 0)} %`} xFmt={(x) => short(numDay(x))} emptyText="Nog geen rustige runs met genoeg data." />
        </Insight>

        <div id="doelen"><Goals recent={(rows ?? []).filter((r) => r.local_date >= addDays(today, -56))} /></div>
      </>}
    </section>
  )
}
