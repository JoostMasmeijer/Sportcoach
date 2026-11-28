import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BottomLine, type Tone } from '../components/BottomLine'
import { getWeekPlans, listRecovery, listSessions, type PlannedRow, type RecoveryRow, type SessionRow } from '../lib/queries'
import { discussWithCoach, fmtDay, sessionTone, SPORT_LABEL, todayLocal, TYPE_LABEL } from '../lib/ui'
import { recoveryAdvice } from '../../supabase/functions/_shared/core/recovery'
import { addDays } from '../../supabase/functions/_shared/core/metrics'
import { weekStart } from '../../supabase/functions/_shared/core/weekly'
import { fmtKm } from '../../supabase/functions/_shared/core/format'

const STATUS_NL = { green: 'groen', orange: 'oranje', red: 'rood' } as const

function hours(s: number | null) { return s == null ? '–' : `${Math.floor(s / 3600)}:${String(Math.round((s % 3600) / 60)).padStart(2, '0')} u` }

export function Today() {
  const [rec, setRec] = useState<RecoveryRow | null | undefined>(undefined)
  const [planned, setPlanned] = useState<PlannedRow[]>([])
  const [last, setLast] = useState<SessionRow | null>(null)
  const [err, setErr] = useState(false)
  const today = todayLocal()

  useEffect(() => {
    Promise.all([listRecovery(addDays(today, -2)), getWeekPlans([weekStart(today)]), listSessions({ limit: 1 })])
      .then(([r, w, s]) => {
        setRec(r.find((x) => x.date === today) ?? null)
        setPlanned(w.planned.filter((p) => p.date === today))
        setLast(s[0] ?? null)
      })
      .catch(() => setErr(true))
  }, [today])

  const main = planned.find((p) => p.type !== 'rest') ?? planned[0] ?? null
  const advice = recoveryAdvice(rec?.status ?? null, main?.type ?? null)
  let line: [Tone, string]
  if (err) line = ['alert', 'Gegevens laden lukte niet. Controleer je verbinding.']
  else if (rec === undefined) line = ['info', 'Laden…']
  else if (advice) line = ['alert', advice]
  else if (rec?.status) {
    const t: Tone = rec.status === 'green' ? 'ok' : rec.status === 'orange' ? 'warn' : 'alert'
    line = [t, `Herstel ${STATUS_NL[rec.status]}${main ? `, vandaag: ${TYPE_LABEL[main.type] ?? main.type}` : ', niets gepland'}.`]
  } else line = ['info', main ? `Vandaag gepland: ${TYPE_LABEL[main.type] ?? main.type}. Nog geen herstelgegevens van vannacht.` : 'Nog geen herstelgegevens van vannacht en niets gepland.']

  return (
    <section>
      <h1>Vandaag</h1>
      <BottomLine tone={line[0]}>{line[1]}</BottomLine>

      <div className="card">
        <h2>Ochtendcheck</h2>
        {rec ? (
          <div className="stack">
            <div className="row-between" style={{ justifyContent: 'flex-start' }}>
              <span className={`light-dot ${rec.status ?? ''}`} aria-hidden="true" />
              <strong>{rec.status ? `Herstel ${STATUS_NL[rec.status]}` : 'Geen oordeel'}</strong>
            </div>
            {rec.status_reason && <p className="muted" style={{ margin: 0 }}>{rec.status_reason}</p>}
            <div className="stats">
              <div className="stat"><b>{rec.hrv_avg_ms ?? '–'}</b><span>HRV (ms)</span></div>
              <div className="stat"><b>{rec.resting_hr ?? '–'}</b><span>hartslag nacht</span></div>
              <div className="stat"><b>{hours(rec.sleep_duration_s)}</b><span>slaap{rec.sleep_score ? ` · score ${rec.sleep_score}` : ''}</span></div>
            </div>
          </div>
        ) : <p className="muted">{rec === null ? 'Nog geen Nightly Recharge van vannacht. Sync je horloge met de Polar Flow-app.' : 'Laden…'}</p>}
      </div>

      <div className="card">
        <h2>Gepland</h2>
        {planned.length ? planned.map((p) => (
          <div key={p.id} className="stack" style={{ gap: 4 }}>
            <strong>{TYPE_LABEL[p.type] ?? p.type}{p.planned_time ? ` · ${p.planned_time.slice(0, 5)}` : ''}</strong>
            <span className="muted">
              {[p.distance_m ? `${fmtKm(p.distance_m)} km` : null, p.duration_s ? `${Math.round(p.duration_s / 60)} min` : null,
                p.target_hr_min || p.target_hr_max ? `doel ${p.target_hr_min ?? ''}–${p.target_hr_max ?? ''} bpm` : null].filter(Boolean).join(' · ')}
            </span>
            {p.notes && <span className="small">{p.notes}</span>}
          </div>
        )) : <p className="muted">Niets gepland. <Link to="/week">Plan je week</Link>.</p>}
      </div>

      {last && (
        <div className="card">
          <h2>Laatste training</h2>
          <Link className="row-link" to={`/sessies/${last.id}`}>
            <div className="main">
              <div className="title">{SPORT_LABEL[last.sport]} · {fmtDay(last.local_date)}</div>
              <div className="sub">{last.session_metrics?.bottom_line ?? ''}</div>
            </div>
            <span className={`pill ${sessionTone(last)}`}>{sessionTone(last) === 'ok' ? 'oké' : 'let op'}</span>
          </Link>
          <button className="btn" onClick={() => discussWithCoach(last)}>Bespreek met coach</button>
          <p className="muted small">De vraag staat dan op je klembord: plak hem in Claude.</p>
        </div>
      )}
    </section>
  )
}
