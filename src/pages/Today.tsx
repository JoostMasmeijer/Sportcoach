import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { RecoveryCard } from '../components/RecoveryCard'
import { WeatherDetails } from '../components/WeatherDetails'
import { LogSheet } from '../components/LogSheet'
import { PauseSheet } from '../components/PauseSheet'
import { SessionSummaryCard } from '../components/SessionSummaryCard'
import {
  applySuggestion, endHealthEvent, getForecast, getHealthEvents, getWeekPlans, listRecovery, listSessions, refreshToday, restPlanned,
  type Forecast, type HealthEvent, type PlannedRow, type RecoveryRow, type SessionRow,
} from '../lib/queries'
import { getRules, getSettings, type SettingsRow } from '../lib/data'
import { discussWithCoach, fmtDay, sessionTone, SPORT_LABEL, todayLocal } from '../lib/ui'
import { addDays } from '../../supabase/functions/_shared/core/metrics'
import { weekStart } from '../../supabase/functions/_shared/core/weekly'
import { dayAdvice, LOAD_STATUS_NL, type DayAdvice } from '../../supabase/functions/_shared/core/daily'
import { DEFAULT_RULES, type RulesConfig } from '../../supabase/functions/_shared/core/rules'
import type { PlanType } from '../../supabase/functions/_shared/core/types'

const avg = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => x != null)
  return v.length >= 5 ? v.reduce((a, b) => a + b, 0) / v.length : null
}
const isoDow = (d: string) => new Date(`${d}T12:00:00`).getDay() || 7

export function Today() {
  const today = todayLocal()
  const [rec, setRec] = useState<RecoveryRow[] | null>(null)
  const [planned, setPlanned] = useState<PlannedRow[]>([])
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [settings, setSettings] = useState<SettingsRow | null>(null)
  const [rules, setRules] = useState<RulesConfig>(DEFAULT_RULES)
  const [wx, setWx] = useState<Forecast | null>(null)
  const [showWhy, setShowWhy] = useState(false)
  const [sheet, setSheet] = useState<SessionRow | null>(null)
  const [applied, setApplied] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const [err, setErr] = useState(false)
  const [pause, setPause] = useState<HealthEvent | null>(null)
  const [pauseSheet, setPauseSheet] = useState(false)
  const [restDone, setRestDone] = useState<number | null>(null)

  const load = useCallback(async () => {
    getHealthEvents().then((ev) => setPause(ev.find((e) => !e.ended_on || e.ended_on > today) ?? null)).catch(() => {})
    const [r, w, s, st, ru] = await Promise.all([
      listRecovery(addDays(today, -28)),
      getWeekPlans([weekStart(today), weekStart(addDays(today, 1))]),
      listSessions({ from: addDays(today, -3) }),
      getSettings(), getRules(),
    ])
    setRec(r); setSessions(s); setSettings(st); setRules(ru)
    setPlanned(w.planned.filter((p) => p.date >= today && p.date <= addDays(today, 1)))
    const t = w.planned.find((p) => p.date === today && p.planned_time)?.planned_time?.slice(0, 5)
      ?? `${String(Math.min(23, new Date().getHours() + 1)).padStart(2, '0')}:00`
    getForecast(today, t).then(setWx).catch(() => setWx(null))
  }, [today])

  useEffect(() => {
    load().catch(() => setErr(true))
    // pull fresh data from Polar (throttled server-side), then reload
    refreshToday().then((r) => { if (r?.linked && !r.skipped) load().catch(() => {}) }).catch(() => {})
  }, [load])

  const todays = planned.filter((p) => p.date === today)
  const main = todays.find((p) => p.type !== 'rest') ?? todays[0] ?? null
  const last = sessions[0] ?? null

  const advice: DayAdvice | null = useMemo(() => {
    if (!rec || !settings) return null
    const todayRec = rec.find((r) => r.date === today) ?? null
    const hist = rec.filter((r) => r.date < today)
    const yesterday = rec.find((r) => r.date === addDays(today, -1))
    const fb = (d: string) => sessions.some((s) => s.sport === 'football' && s.local_date === d)
      || planned.some((p) => p.type === 'football' && p.date === d) || (d > today && settings.football_days.includes(isoDow(d)))
    const complaint = sessions.find((s) => s.session_log?.complaint)?.session_log?.complaint ?? null
    return dayAdvice({
      today,
      planned: main ? { date: main.date, type: main.type as PlanType, distanceM: main.distance_m, durationS: main.duration_s, targetHrMin: main.target_hr_min, targetHrMax: main.target_hr_max, plannedTime: main.planned_time } : null,
      recovery: todayRec ? { status: todayRec.status, nrStatus: todayRec.nightly_recharge_status, sleepS: todayRec.sleep_duration_s, sleepScore: todayRec.sleep_score, hrv: todayRec.hrv_avg_ms, nightHr: todayRec.resting_hr, breathingRate: todayRec.breathing_rate } : null,
      baseline: { hrv: avg(hist.map((r) => r.hrv_avg_ms)), nightHr: avg(hist.map((r) => r.resting_hr)), dayHrRest: avg(hist.filter((r) => r.date < addDays(today, -1)).map((r) => r.day_hr_rest)), breathingRate: avg(hist.map((r) => r.breathing_rate)) },
      dayHrRestYesterday: yesterday?.day_hr_rest ?? null,
      load: todayRec?.load_status || yesterday?.load_status ? { status: todayRec?.load_status ?? yesterday?.load_status ?? null, ratio: todayRec?.load_ratio ?? yesterday?.load_ratio ?? null } : null,
      footballYesterday: fb(addDays(today, -1)), footballTomorrow: fb(addDays(today, 1)),
      recentComplaint: complaint,
      weather: wx?.at ? { temp_c: wx.at.temp_c ?? null, feels_like_c: wx.at.feels_like_c ?? null, humidity_pct: wx.at.humidity_pct ?? null, air: wx.at.air ?? null } : null,
      maxRunKm: rules.maxRunDistanceKm,
      easyHr: settings.easy_hr_min != null && settings.easy_hr_max != null ? [settings.easy_hr_min, settings.easy_hr_max] : null,
      heatThresholdC: rules.heatThresholdC,
      pause: pause ? { kind: pause.kind, bodyPart: pause.body_part, since: pause.started_on } : null,
      doneToday: !!main && main.type !== 'rest' && sessions.some((x) => x.local_date === today && (main.type === 'football' ? x.sport === 'football' : x.sport === 'running')),
    })
  }, [rec, settings, sessions, planned, main, wx, rules, today, pause])

  const todayRec = rec?.find((r) => r.date === today)
  const loadNow = todayRec?.load_status ?? rec?.find((r) => r.load_status)?.load_status

  const recent = last && (last.local_date === today || last.local_date === addDays(today, -1)) ? last : null

  if (err) return <section><h1>Vandaag</h1><p className="error">Gegevens laden lukte niet. Controleer je verbinding.</p></section>

  return (
    <section>
      <h1>Vandaag</h1>

      {recent && <SessionSummaryCard s={recent} when={recent.local_date === today ? 'vandaag' : 'gisteren'} onLog={() => setSheet(recent)} />}

      {advice ? (
        <div className={`advice-card ${advice.tone}`}>
          <div className="advice-kicker">Advies voor vandaag</div>
          <div className="advice-head">{advice.headline}</div>
          <div className="advice-sum">{advice.summary}</div>
          {advice.suggestion && main && !pause && advice.headline !== 'Training gedaan: nu herstellen' && (
            <button className="btn primary wide" style={{ marginTop: 12, marginBottom: 0 }} disabled={applied === 'busy' || applied === 'done'} onClick={async () => {
              setApplied('busy')
              try { await applySuggestion(main.id, main.notes, advice.suggestion!); setApplied('done'); load() } catch { setApplied('error') }
            }}>{applied === 'done' ? 'Plan aangepast ✓' : applied === 'busy' ? 'Bezig…' : 'Pas mijn plan aan'}</button>
          )}
          {applied === 'error' && <p className="error">Aanpassen lukte niet.</p>}
          {pause && (
            <div className="stack" style={{ marginTop: 12 }}>
              {restDone == null
                ? <button className="btn" onClick={async () => { setRestDone(await restPlanned(today, addDays(weekStart(today), 6), `Rust vanwege ${pause.kind === 'ziek' ? 'ziekte' : `blessure${pause.body_part ? ` ${pause.body_part}` : ''}`}`)); load() }}>Trainingen van deze week op rust zetten</button>
                : <p className="small" style={{ margin: 0 }}>{restDone} geplande training{restDone === 1 ? '' : 'en'} op rust gezet.</p>}
              <button className="btn primary" onClick={async () => { await endHealthEvent(pause.id, today); setPause(null) }}>Ik ben weer fit</button>
            </div>
          )}
          <button className="btn ghost" style={{ paddingLeft: 0, marginTop: 4 }} onClick={() => setShowWhy(!showWhy)} aria-expanded={showWhy}>
            {showWhy ? 'Verberg waarom' : `Waarom? (${advice.reasons.length})`}
          </button>
          {showWhy && (
            <ul className="reasons">
              {advice.reasons.map((r, i) => <li key={i}><span className={`rdot ${r.tone}`} aria-hidden="true" />{r.text}</li>)}
            </ul>
          )}
        </div>
      ) : <div className="card muted">Advies wordt berekend…</div>}

      {!pause && (
        <button className="pause-card" onClick={() => setPauseSheet(true)}>
          <span className="pause-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="8" rx="4" transform="rotate(-45 12 12)" /><path d="M10 10l4 4M12 9.5v.01M9.5 12v.01M14.5 12v.01M12 14.5v.01" /></svg>
          </span>
          <span className="pause-text"><strong>Blessure of ziek?</strong><span>Meld het, dan past Coach je advies en plan aan.</span></span>
          <span className="pause-chevron" aria-hidden="true">›</span>
        </button>
      )}

      {last && !recent && !last.session_log && !pause && (
        <button className="card nudge" style={{ width: '100%', textAlign: 'left', font: 'inherit', cursor: 'pointer' }} onClick={() => setSheet(last)}>
          <div><strong>Hoe ging je {SPORT_LABEL[last.sport].toLowerCase()} van {fmtDay(last.local_date, { weekday: 'long' })}?</strong>
            <div className="muted small">Ademhaling, pufje en klachten: 3 tikken.</div></div>
          <span className="pill info">Invullen</span>
        </button>
      )}

      <div className="tiles">
        <Link className="tile-card" to="/inzichten">
          <div className="k">Rusthartslag overdag</div>
          <div className="v">{rec?.find((r) => r.date === addDays(today, -1))?.day_hr_rest ?? '–'} <small className="muted">bpm</small></div>
          <div className="s">gisteren · normaal {Math.round(avg((rec ?? []).filter((r) => r.date < addDays(today, -1)).map((r) => r.day_hr_rest)) ?? 0) || '–'}</div>
        </Link>
        <Link className="tile-card" to="/inzichten">
          <div className="k">Trainingsbelasting</div>
          <div className="v" style={{ fontSize: '1rem' }}>{loadNow ? LOAD_STATUS_NL[loadNow] ?? '–' : '–'}</div>
          <div className="s">7 dagen t.o.v. 28 dagen</div>
        </Link>
      </div>

      {wx?.available && wx.at && (
        <div className="card">
          <h2>Weer om {wx.at.hour.slice(11, 16)}{main?.planned_time ? ' (je training)' : ''}</h2>
          <WeatherDetails w={wx.at} />
          {wx.advice && <p className="warning" style={{ marginTop: 8, marginBottom: 0 }}>{wx.advice}</p>}
        </div>
      )}

      {rec && <details className="card"><summary style={{ fontWeight: 700, cursor: 'pointer' }}>Herstel vannacht in detail</summary><div style={{ marginTop: 10 }}><RecoveryCard rows={rec} today={today} /></div></details>}

      {last && !recent && (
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
        </div>
      )}

      {pauseSheet && <PauseSheet onClose={() => setPauseSheet(false)} onSaved={() => load()} />}
      {sheet && <LogSheet session={sheet} onClose={() => setSheet(null)} onSaved={() => load()} />}
    </section>
  )
}
