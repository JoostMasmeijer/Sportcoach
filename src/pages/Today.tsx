import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BottomLine, type Tone } from '../components/BottomLine'
import { RecoveryCard } from '../components/RecoveryCard'
import { WeatherDetails } from '../components/WeatherDetails'
import { getForecast, getWeekPlans, listRecovery, listSessions, type Forecast, type PlannedRow, type RecoveryRow, type SessionRow } from '../lib/queries'
import { discussWithCoach, fmtDay, sessionTone, SPORT_LABEL, todayLocal, TYPE_LABEL } from '../lib/ui'
import { recoveryAdvice } from '../../supabase/functions/_shared/core/recovery'
import { addDays } from '../../supabase/functions/_shared/core/metrics'
import { weekStart } from '../../supabase/functions/_shared/core/weekly'
import { fmtKm } from '../../supabase/functions/_shared/core/format'

const STATUS_NL = { green: 'Goed hersteld', orange: 'Half hersteld', red: 'Niet goed hersteld' } as const


export function Today() {
  const [rec, setRec] = useState<RecoveryRow | null | undefined>(undefined)
  const [recRows, setRecRows] = useState<RecoveryRow[]>([])
  const [planned, setPlanned] = useState<PlannedRow[]>([])
  const [last, setLast] = useState<SessionRow | null>(null)
  const [err, setErr] = useState(false)
  const [wx, setWx] = useState<Forecast | null>(null)
  const today = todayLocal()

  useEffect(() => {
    Promise.all([listRecovery(addDays(today, -28)), getWeekPlans([weekStart(today)]), listSessions({ limit: 1 })])
      .then(([r, w, s]) => {
        setRec(r.find((x) => x.date === today) ?? null)
        setRecRows(r)
        const todays = w.planned.filter((p) => p.date === today)
        setPlanned(todays)
        const t = todays.find((p) => p.planned_time)?.planned_time?.slice(0, 5)
          ?? `${String(Math.min(23, new Date().getHours() + 1)).padStart(2, '0')}:00`
        getForecast(today, t).then(setWx).catch(() => setWx(null))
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
    line = [t, `${STATUS_NL[rec.status]}${main ? ` · vandaag ${TYPE_LABEL[main.type]?.toLowerCase() ?? main.type}` : ' · niets gepland'}.`]
  } else line = ['info', main ? `Vandaag gepland: ${TYPE_LABEL[main.type] ?? main.type}. Nog geen herstelgegevens van vannacht.` : 'Nog geen herstelgegevens van vannacht en niets gepland.']

  return (
    <section>
      <h1>Vandaag</h1>
      <BottomLine tone={line[0]}>{line[1]}</BottomLine>

      {rec !== undefined && <RecoveryCard rows={recRows} today={today} />}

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

      {wx?.available && wx.at && (
        <div className="card">
          <h2>Weer om {wx.at.hour.slice(11, 16)}{main?.planned_time ? ' (je training)' : ''}</h2>
          <WeatherDetails w={wx.at} />
          {wx.advice && <p className="warning" style={{ marginTop: 8, marginBottom: 0 }}>{wx.advice}</p>}
          <p className="muted small" style={{ marginBottom: 0 }}>Bron: Open-Meteo</p>
        </div>
      )}

      {last && !last.session_log && (
        <Link className="card nudge" style={{ textDecoration: 'none', color: 'inherit' }} to={`/sessies/${last.id}#log`}>
          <div><strong>Hoe ging je {SPORT_LABEL[last.sport].toLowerCase()} van {fmtDay(last.local_date, { weekday: 'long' })}?</strong>
            <div className="muted small">Vul ademhaling en pufje in (15 sec). Zo leer je wat je longen beïnvloedt.</div></div>
          <span className="pill info">Invullen</span>
        </Link>
      )}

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
