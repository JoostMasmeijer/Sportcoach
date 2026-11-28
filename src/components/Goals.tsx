import { useEffect, useState } from 'react'
import { getGoals, saveGoal, type GoalRow, type SessionRow } from '../lib/queries'
import { fmtDay } from '../lib/ui'
import { predictFinish } from '../../supabase/functions/_shared/core/riegel'
import { fmtDuration, fmtKm } from '../../supabase/functions/_shared/core/format'
import type { IntensityClass } from '../../supabase/functions/_shared/core/types'

const DISTANCES = [[5000, '5 km'], [10000, '10 km'], [21097.5, 'Halve marathon'], [42195, 'Marathon']] as const
const QUALITY = { goed: 'op basis van een wedstrijd', indicatief: 'op basis van een tempoloop', grof: 'op basis van een easy run, dus voorzichtig' }

function parseTime(t: string): number | null {
  const p = t.trim().split(':').map(Number)
  if (!p.length || p.some((x) => !Number.isFinite(x))) return null
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : null
}

export function Goals({ recent }: { recent: SessionRow[] }) {
  const [goals, setGoals] = useState<GoalRow[]>([])
  const [form, setForm] = useState<{ distance: number; time: string; event: string; date: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = () => getGoals().then(setGoals).catch(() => {})
  useEffect(() => { load() }, [])

  const efforts = recent.filter((s) => s.sport === 'running' && s.distance_m).map((s) => ({
    id: s.id, localDate: s.local_date, distanceM: s.distance_m!, durationS: s.duration_s,
    intensityClass: (s.session_metrics?.intensity_class ?? null) as IntensityClass | null,
  }))
  const active = goals.filter((g) => g.status === 'active')

  return (
    <div className="card stack">
      <h2>Doelen</h2>
      {!active.length && !form && <p className="muted small" style={{ margin: 0 }}>Nog geen doel. Een doel geeft je een voorspelde eindtijd op basis van je recente trainingen.</p>}
      {active.map((g) => {
        const p = predictFinish(g.distance_m, efforts)
        const gap = p && g.target_time_s ? p.predictedS - g.target_time_s : null
        return (
          <div key={g.id} className="shoe">
            <div className="row-between"><strong>{fmtKm(g.distance_m, g.distance_m % 1000 ? 1 : 0)} km{g.event_name ? ` · ${g.event_name}` : ''}</strong>
              <span className="small muted">{g.event_date ? fmtDay(g.event_date, { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</span></div>
            <div className="weather-row" style={{ marginTop: 4 }}>
              <span>Doel <b>{g.target_time_s ? fmtDuration(g.target_time_s) : '–'}</b></span>
              <span>Voorspeld <b>{p ? fmtDuration(p.predictedS) : '–'}</b></span>
            </div>
            {p ? <p className="small muted" style={{ margin: '4px 0 0' }}>
              Indicatie (Riegel), {QUALITY[p.quality]}: {fmtKm(p.basedOn.distanceM)} km in {fmtDuration(p.basedOn.durationS)} op {fmtDay(p.basedOn.localDate)}.
              {gap != null && (gap <= 0 ? ' Je zit op of onder je doeltijd.' : ` Nog ${fmtDuration(gap)} te winnen.`)}
            </p> : <p className="small muted" style={{ margin: '4px 0 0' }}>Nog geen geschikte training van minstens 3 km in de laatste weken.</p>}
            <div className="seg" style={{ marginTop: 6 }}>
              <button onClick={async () => { await saveGoal({ ...g, status: 'achieved' }); load() }}>Gehaald</button>
              <button onClick={async () => { await saveGoal({ ...g, status: 'dropped' }); load() }}>Laten vallen</button>
            </div>
          </div>
        )
      })}
      {form ? (
        <div className="stack">
          <label className="field"><span>Afstand</span>
            <select value={form.distance} onChange={(e) => setForm({ ...form, distance: Number(e.target.value) })}>
              {DISTANCES.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
            </select>
          </label>
          <label className="field"><span>Doeltijd (u:mm:ss of mm:ss)</span><input value={form.time} placeholder="bijv. 55:00" onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
          <div className="two">
            <label className="field"><span>Evenement (optioneel)</span><input value={form.event} onChange={(e) => setForm({ ...form, event: e.target.value })} /></label>
            <label className="field"><span>Datum</span><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
          </div>
          {err && <p className="error">{err}</p>}
          <button className="btn primary" onClick={async () => {
            const t = form.time ? parseTime(form.time) : null
            if (form.time && !t) return setErr('Schrijf de tijd als 55:00 of 1:55:00.')
            try { await saveGoal({ distance_m: form.distance, target_time_s: t, event_name: form.event || null, event_date: form.date || null, status: 'active', notes: null }); setForm(null); setErr(null); load() }
            catch { setErr('Opslaan lukte niet.') }
          }}>Doel opslaan</button>
          <button className="btn ghost" onClick={() => setForm(null)}>Annuleren</button>
        </div>
      ) : <button className="btn" onClick={() => setForm({ distance: 10000, time: '', event: '', date: '' })}>+ Doel toevoegen</button>}
    </div>
  )
}
