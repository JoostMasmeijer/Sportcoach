import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BottomLine, type Tone } from '../components/BottomLine'
import { Term } from '../components/Term'
import {
  deletePlanned, getWeekPlans, listSessions, saveWeekChange, savePlanned,
  type PlannedRow, type SessionRow, type WeekPlanRow,
} from '../lib/queries'
import { getSettings } from '../lib/data'
import { fmtDay, sessionTone, SPORT_LABEL, todayLocal, TYPE_LABEL } from '../lib/ui'
import { addDays } from '../../supabase/functions/_shared/core/metrics'
import {
  fmtWeekLine, oneVariableGuard, plannedFootballConflicts, summarizeWeek, weekStart, type WeekSessionInput,
} from '../../supabase/functions/_shared/core/weekly'
import { fmtKm } from '../../supabase/functions/_shared/core/format'
import type { PlannedSession, PlanType, Warning } from '../../supabase/functions/_shared/core/types'

const TYPES: PlanType[] = ['easy', 'long', 'interval', 'tempo', 'race', 'football', 'rest', 'other']
const KINDS = [['', '—'], ['distance', 'Afstand'], ['frequency', 'Frequentie'], ['intensity', 'Intensiteit'], ['long_run', 'Lange duurloop'], ['none', 'Niets']] as const

const toCore = (p: PlannedRow): PlannedSession => ({
  date: p.date, type: p.type as PlanType, distanceM: p.distance_m, durationS: p.duration_s, targetHrMin: p.target_hr_min, targetHrMax: p.target_hr_max,
})
const toInput = (s: SessionRow): WeekSessionInput => ({
  localDate: s.local_date, sport: s.sport, durationS: s.duration_s, distanceM: s.distance_m, cardioLoad: s.cardio_load,
  intensityClass: (s.session_metrics?.intensity_class ?? null) as WeekSessionInput['intensityClass'],
  zoneSeconds: s.session_metrics?.zone_seconds ?? null, warnings: s.session_metrics?.warnings ?? [], complaint: s.session_log?.complaint ?? null,
})
const isoWeek = (d: string) => {
  const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7))
  return Math.ceil(((+t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7)
}
const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))

type Draft = { id?: string; date: string; planned_time: string; type: PlanType; km: string; min: string; hrMin: string; hrMax: string; notes: string }
const emptyDraft = (date: string): Draft => ({ date, planned_time: '', type: 'easy', km: '', min: '', hrMin: '', hrMax: '', notes: '' })

function PlanForm({ week, draft, onDone }: { week: string; draft: Draft; onDone: (changed: boolean) => void }) {
  const [d, setD] = useState(draft)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = (p: Partial<Draft>) => setD({ ...d, ...p })
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i))
  return (
    <div className="card stack">
      <h2>{d.id ? 'Sessie wijzigen' : 'Sessie plannen'}</h2>
      <div className="two">
        <label className="field"><span>Dag</span>
          <select value={d.date} onChange={(e) => set({ date: e.target.value })}>{days.map((x) => <option key={x} value={x}>{fmtDay(x)}</option>)}</select>
        </label>
        <label className="field"><span>Tijd (optioneel)</span><input type="time" value={d.planned_time} onChange={(e) => set({ planned_time: e.target.value })} /></label>
      </div>
      <label className="field"><span>Soort</span>
        <select value={d.type} onChange={(e) => set({ type: e.target.value as PlanType })}>{TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select>
      </label>
      {d.type !== 'rest' && <>
        <div className="two">
          <label className="field"><span>Afstand (km)</span><input inputMode="decimal" value={d.km} onChange={(e) => set({ km: e.target.value })} /></label>
          <label className="field"><span>Duur (min)</span><input inputMode="numeric" value={d.min} onChange={(e) => set({ min: e.target.value })} /></label>
        </div>
        <div className="two">
          <label className="field"><span>Doel-hartslag van</span><input inputMode="numeric" value={d.hrMin} onChange={(e) => set({ hrMin: e.target.value })} /></label>
          <label className="field"><span>tot</span><input inputMode="numeric" value={d.hrMax} onChange={(e) => set({ hrMax: e.target.value })} /></label>
        </div>
      </>}
      <label className="field"><span>Notitie</span><input value={d.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="bijv. 3×8 min, herstel joggen" /></label>
      {err && <p className="error">{err}</p>}
      <button className="btn primary" disabled={busy} onClick={async () => {
        const km = num(d.km), min = num(d.min), lo = num(d.hrMin), hi = num(d.hrMax)
        if ([km, min, lo, hi].some((v) => v != null && (!Number.isFinite(v) || v < 0))) return setErr('Controleer de getallen.')
        if (lo != null && hi != null && lo >= hi) return setErr('Doel-hartslag "van" moet lager zijn dan "tot".')
        setBusy(true)
        try {
          await savePlanned(week, {
            id: d.id, date: d.date, planned_time: d.planned_time || null, type: d.type,
            distance_m: km != null ? Math.round(km * 1000) : null, duration_s: min != null ? Math.round(min * 60) : null,
            target_hr_min: lo, target_hr_max: hi, notes: d.notes || null,
          })
          onDone(true)
        } catch { setErr('Opslaan lukte niet.'); setBusy(false) }
      }}>{busy ? 'Opslaan…' : 'Opslaan'}</button>
      <button className="btn ghost" onClick={() => onDone(false)}>Annuleren</button>
    </div>
  )
}

export function Week({ embedded = false }: { embedded?: boolean } = {}) {
  const [week, setWeek] = useState(weekStart(todayLocal()))
  const [plan, setPlan] = useState<WeekPlanRow | null>(null)
  const [planned, setPlanned] = useState<PlannedRow[]>([])
  const [prevPlanned, setPrevPlanned] = useState<PlannedRow[]>([])
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [fbDays, setFbDays] = useState<number[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [change, setChange] = useState({ text: '', kind: '' })
  const [saved, setSaved] = useState(false)

  const load = useCallback(async () => {
    const prev = addDays(week, -7)
    const [w, s] = await Promise.all([getWeekPlans([week, prev]), listSessions({ from: addDays(week, -21), to: addDays(week, 6) })])
    const cur = w.plans.find((p) => p.week_start === week) ?? null
    setPlan(cur)
    setChange({ text: cur?.week_change ?? '', kind: cur?.week_change_kind ?? '' })
    setPlanned(w.planned.filter((p) => p.week_plan_id === cur?.id))
    const prevPlan = w.plans.find((p) => p.week_start === prev)
    setPrevPlanned(w.planned.filter((p) => p.week_plan_id === prevPlan?.id))
    setSessions(s)
  }, [week])
  useEffect(() => { load().catch(() => {}) }, [load])
  useEffect(() => { getSettings().then((s) => setFbDays(s.football_days)).catch(() => {}) }, [])

  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i))
  const weekSessions = sessions.filter((s) => s.local_date >= week && s.local_date <= days[6])
  const summary = summarizeWeek(week, sessions.map(toInput))
  const fbDates = days.filter((_d, i) => fbDays.includes(i + 1))
  const warnings: Warning[] = [
    ...[oneVariableGuard(prevPlanned.map(toCore), planned.map(toCore), plan?.week_change ?? null)].filter((x): x is Warning => !!x),
    ...plannedFootballConflicts(planned.map(toCore), [...fbDates, ...weekSessions.filter((s) => s.sport === 'football').map((s) => s.local_date)]),
  ]
  const plannedRunKm = planned.filter((p) => !['football', 'rest'].includes(p.type)).reduce((a, p) => a + (p.distance_m ?? 0), 0)
  const line: [Tone, string] = warnings.length ? ['warn', warnings[0].message]
    : planned.length ? ['ok', `Gepland ${fmtKm(plannedRunKm)} km, gedaan ${fmtKm(summary.runKm * 1000)} km${plan?.week_change ? ` · verandering: ${plan.week_change}` : ''}.`]
      : ['info', `Nog geen plan voor deze week. Gedaan: ${fmtWeekLine(summary)}.`]

  return (
    <section>
      {embedded ? <h2 style={{ fontSize: '1.2rem' }}>Week {isoWeek(week)}</h2> : <h1>Week {isoWeek(week)}</h1>}
      <BottomLine tone={line[0]}>{line[1]}</BottomLine>
      <div className="row-between" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={() => setWeek(addDays(week, -7))} aria-label="Vorige week">‹</button>
        <span className="muted">{fmtDay(week, { day: 'numeric', month: 'short' })} – {fmtDay(days[6], { day: 'numeric', month: 'short' })}</span>
        <button className="btn" onClick={() => setWeek(addDays(week, 7))} aria-label="Volgende week">›</button>
      </div>

      {warnings.slice(1).map((w) => <div key={w.code + w.message} className="warning">{w.message}</div>)}

      <div className="card stack">
        <h2><Term term="één-variabele-regel">Wat verandert er deze week?</Term></h2>
        <div className="two">
          <label className="field"><span>Wat verandert er?</span><input value={change.text} placeholder="bijv. lange duurloop +1 km" onChange={(e) => { setChange({ ...change, text: e.target.value }); setSaved(false) }} /></label>
          <label className="field"><span>Soort</span>
            <select value={change.kind} onChange={(e) => { setChange({ ...change, kind: e.target.value }); setSaved(false) }}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
        </div>
        <button className="btn" onClick={async () => { await saveWeekChange(week, change.text || null, change.kind || null); setSaved(true); load() }}>{saved ? 'Opgeslagen ✓' : 'Opslaan'}</button>
      </div>

      {draft ? <PlanForm key={draft.id ?? draft.date} week={week} draft={draft} onDone={(c) => { setDraft(null); if (c) load() }} /> : (
        <button className="btn primary wide" onClick={() => setDraft(emptyDraft(days.find((x) => x >= todayLocal()) ?? week))}>+ Sessie plannen</button>
      )}

      <div className="card">
        {days.map((d, i) => {
          const pl = planned.filter((p) => p.date === d)
          const done = weekSessions.filter((s) => s.local_date === d)
          return (
            <div key={d} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--border)' : undefined }}>
              <div className="row-between"><strong>{fmtDay(d)}</strong>{fbDays.includes(i + 1) && <span className="muted small">voetbaldag</span>}</div>
              {pl.map((p) => (
                <div key={p.id} className="row-between small">
                  <button className="btn ghost" style={{ padding: 0, minHeight: 40, textAlign: 'left' }} onClick={() => setDraft({
                    id: p.id, date: p.date, planned_time: p.planned_time?.slice(0, 5) ?? '', type: p.type as PlanType,
                    km: p.distance_m ? String(p.distance_m / 1000).replace('.', ',') : '', min: p.duration_s ? String(Math.round(p.duration_s / 60)) : '',
                    hrMin: p.target_hr_min ? String(p.target_hr_min) : '', hrMax: p.target_hr_max ? String(p.target_hr_max) : '', notes: p.notes ?? '',
                  })}>
                    Plan: {TYPE_LABEL[p.type]}{p.distance_m ? ` ${fmtKm(p.distance_m)} km` : ''}{p.duration_s ? ` ${Math.round(p.duration_s / 60)} min` : ''}
                    {p.target_hr_min || p.target_hr_max ? ` · ${p.target_hr_min ?? ''}–${p.target_hr_max ?? ''} bpm` : ''}
                  </button>
                  <button className="btn ghost" aria-label="Verwijderen" onClick={async () => { if (confirm('Deze geplande sessie verwijderen?')) { await deletePlanned(p.id); load() } }}>✕</button>
                </div>
              ))}
              {done.map((s) => (
                <Link key={s.id} className="row-link" style={{ minHeight: 40, padding: '4px 0' }} to={`/sessies/${s.id}`}>
                  <div className="main"><div className="sub">Gedaan: {s.session_metrics?.bottom_line ?? SPORT_LABEL[s.sport]}</div></div>
                  <span className={`pill ${sessionTone(s)}`}>{sessionTone(s) === 'ok' ? 'oké' : 'let op'}</span>
                </Link>
              ))}
              {!pl.length && !done.length && <div className="muted small">—</div>}
            </div>
          )
        })}
      </div>

      <div className="card">
        <h2>Samenvatting</h2>
        <p style={{ margin: 0 }}>{fmtWeekLine(summary)}</p>
        {summary.complaints.length > 0 && <div className="warning alert" style={{ marginTop: 8 }}>Klachten: {summary.complaints.join('; ')}</div>}
      </div>
    </section>
  )
}
