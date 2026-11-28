import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BottomLine } from '../components/BottomLine'
import { SessionSeries, ZoneBar } from '../components/Charts'
import { WeatherDetails, type WeatherJson } from '../components/WeatherDetails'
import { getSessionDetail, getShoes, saveLog, setSessionShoe, type ShoeRow, type LapRow, type LogRow, type SamplesRow, type SessionRow } from '../lib/queries'
import { getSettings } from '../lib/data'
import { discussWithCoach, fmtDay, fmtTime, sessionTone, SPORT_LABEL, TYPE_LABEL } from '../lib/ui'
import { fmtDuration, fmtKm, fmtNum, fmtPace } from '../../supabase/functions/_shared/core/format'

const DATA_LABEL: Record<string, string> = {
  hrAvg: 'gem. bpm', limitAvg: 'grens gem.', shareAbove: 'tijd boven plafond', ceiling: 'plafond', tempC: '°C',
  blocks: 'blokken', blocksOver: 'te hard', peak: 'piek', recoveries: 'herstelstukken', tooLow: 'te laag', lowest: 'laagste',
  minHr: 'ondergrens', distanceKm: 'km', limitKm: 'limiet km', distanceDiffPct: 'afstand % t.o.v. plan',
  durationDiffPct: 'duur % t.o.v. plan', limitPct: 'grens %', decouplingPct: 'drift %', footballDates: 'voetbal', location: 'plek',
}
const fmtData = (k: string, v: number | string | boolean) =>
  `${DATA_LABEL[k] ?? k}: ${typeof v === 'number' ? (k === 'shareAbove' ? `${Math.round(v * 100)} %` : fmtNum(v, Number.isInteger(v) ? 0 : 1)) : String(v)}`

const EMPTY_LOG: LogRow = { feeling: null, breathing: null, inhaler_before: null, complaint: null, complaint_location: null, note: null }

function Scale({ label, value, onChange, low, high }: { label: string; value: number | null; onChange: (v: number) => void; low: string; high: string }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="scale">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={value === n ? 'on' : ''} aria-pressed={value === n} onClick={() => onChange(n)}>{n}</button>)}
      </div>
      <span className="muted small row-between"><span>{low}</span><span>{high}</span></span>
    </div>
  )
}

function LogForm({ session, onSaved }: { session: SessionRow; onSaved: () => void }) {
  const [log, setLog] = useState<LogRow>(session.session_log ?? EMPTY_LOG)
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle')
  const set = (p: Partial<LogRow>) => { setLog({ ...log, ...p }); setState('idle') }
  return (
    <div className="card stack" id="log">
      <h2>Sessielog</h2>
      <Scale label="Gevoel" value={log.feeling} onChange={(v) => set({ feeling: v })} low="zwaar" high="top" />
      <Scale label="Ademhaling" value={log.breathing} onChange={(v) => set({ breathing: v })} low="benauwd" high="vrij" />
      <div className="field">
        <span>Pufje vooraf?</span>
        <div className="seg">
          {[[true, 'Ja'], [false, 'Nee']].map(([v, l]) => (
            <button key={String(v)} type="button" className={log.inhaler_before === v ? 'on' : ''} onClick={() => set({ inhaler_before: v as boolean })}>{l as string}</button>
          ))}
        </div>
      </div>
      <label className="field"><span>Klachten of pijn</span>
        <input value={log.complaint ?? ''} placeholder="leeg = geen" onChange={(e) => set({ complaint: e.target.value || null })} />
      </label>
      {log.complaint && <label className="field"><span>Waar?</span>
        <input value={log.complaint_location ?? ''} placeholder="bijv. kuit links" onChange={(e) => set({ complaint_location: e.target.value || null })} />
      </label>}
      <label className="field"><span>Notitie</span>
        <textarea rows={2} value={log.note ?? ''} onChange={(e) => set({ note: e.target.value || null })} />
      </label>
      <button className="btn primary" disabled={state === 'busy'} onClick={async () => {
        setState('busy')
        try { await saveLog(session.id, log); setState('saved'); onSaved() } catch { setState('error') }
      }}>{state === 'busy' ? 'Opslaan…' : state === 'saved' ? 'Opgeslagen ✓' : 'Opslaan'}</button>
      {state === 'error' && <p className="error">Opslaan lukte niet. Probeer het opnieuw.</p>}
    </div>
  )
}

export function SessionDetail() {
  const { id } = useParams()
  const [data, setData] = useState<{ session: SessionRow; laps: LapRow[]; samples: SamplesRow | null } | null>(null)
  const [ceiling, setCeiling] = useState<number | null>(null)
  const [shoes, setShoes] = useState<ShoeRow[]>([])
  const [err, setErr] = useState(false)
  const load = () => getSessionDetail(id!).then(setData).catch(() => setErr(true))
  useEffect(() => { load(); getShoes().then(setShoes).catch(() => {}); getSettings().then((s) => setCeiling(s.zones?.[1]?.max ?? null)).catch(() => {}) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (data && window.location.hash === '#log') setTimeout(() => document.getElementById('log')?.scrollIntoView({ behavior: 'smooth' }), 100)
  }, [data])

  if (err) return <section><Link className="back" to="/sessies">‹ Sessies</Link><BottomLine tone="alert">Deze training kon niet geladen worden.</BottomLine></section>
  if (!data) return <section><Link className="back" to="/sessies">‹ Sessies</Link><p className="muted">Laden…</p></section>
  const { session: s, laps, samples } = data
  const m = s.session_metrics
  const isRun = s.sport === 'running'
  // below ~6 km/h (stops, walking) pace is meaningless and would flatten the chart
  const paceSeries = samples?.speed_kmh?.map((v) => (v && v >= 6 ? 3600 / v : null)) ?? []

  return (
    <section>
      <Link className="back" to="/sessies">‹ Sessies</Link>
      <h1>{SPORT_LABEL[s.sport]} · {fmtDay(s.local_date, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
      <BottomLine tone={sessionTone(s)}>{m?.bottom_line ?? 'Nog niet geanalyseerd.'}</BottomLine>

      <div className="card">
        <div className="stats">
          {s.distance_m ? <div className="stat"><b>{fmtKm(s.distance_m, 2)}</b><span>km</span></div> : null}
          <div className="stat"><b>{fmtDuration(s.duration_s)}</b><span>tijd · start {fmtTime(s.start_time)}</span></div>
          {isRun && s.pace_s_per_km ? <div className="stat"><b>{fmtPace(s.pace_s_per_km)}</b><span>min/km</span></div> : null}
          <div className="stat"><b>{s.hr_avg ?? '–'}</b><span>gem. bpm</span></div>
          <div className="stat"><b>{s.hr_max ?? '–'}</b><span>max bpm</span></div>
          {m?.decoupling_pct != null && <div className="stat"><b>{fmtNum(m.decoupling_pct, 1)} %</b><span>drift</span></div>}
          {s.cardio_load != null && <div className="stat"><b>{Math.round(s.cardio_load)}</b><span>Cardio Load</span></div>}
          {m?.intensity_class && <div className="stat"><b style={{ fontSize: '1rem' }}>{TYPE_LABEL[m.intensity_class] ?? m.intensity_class}</b><span>soort</span></div>}
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>Hartslag via {s.hr_source === 'chest' ? 'borstband' : s.hr_source === 'wrist' ? 'pols' : 'onbekend'}{s.device ? ` · ${s.device}` : ''}{s.source === 'polar_import' ? ' · uit import' : ''}</p>
      </div>

      {isRun && shoes.length > 0 && (
        <div className="card">
          <label className="field"><span>Schoen</span>
            <select value={s.shoe_id ?? ''} onChange={async (e) => { await setSessionShoe(s.id, e.target.value || null); load() }}>
              <option value="">— geen —</option>
              {shoes.filter((x) => x.active || x.id === s.shoe_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        </div>
      )}

      {m?.warnings?.length ? (
        <div className="card">
          <h2>Signalen</h2>
          {m.warnings.map((wn) => (
            <div key={wn.code} className={`warning ${wn.level}`}>
              <div>{wn.message}</div>
              <div className="nums">{Object.entries(wn.data).filter(([, v]) => v != null && v !== '').map(([k, v]) => fmtData(k, v as number | string | boolean)).join(' · ')}</div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="card"><h2>Omstandigheden</h2><WeatherDetails w={s.weather as WeatherJson | null} /></div>

      {m?.plan_match && (
        <div className="card">
          <h2>Plan vs. werkelijkheid</h2>
          <p style={{ margin: 0 }}><strong>{m.plan_match.verdict}</strong> · gepland {TYPE_LABEL[m.plan_match.plannedType] ?? m.plan_match.plannedType}
            {m.plan_match.plannedDistanceM ? `, ${fmtKm(m.plan_match.plannedDistanceM)} km` : ''}
            {m.plan_match.distanceDiffPct != null ? ` (${m.plan_match.distanceDiffPct > 0 ? '+' : ''}${fmtNum(m.plan_match.distanceDiffPct, 0)} %)` : ''}</p>
        </div>
      )}

      {m && <div className="card"><h2>Tijd per zone</h2><ZoneBar seconds={m.zone_seconds} /></div>}

      {samples && (
        <div className="card stack">
          <h2>Hartslag</h2>
          <SessionSeries t={samples.t_s} values={samples.hr ?? []} yFmt={(v) => `${Math.round(v)}`} label="Tik op de grafiek voor waarden"
            refLines={ceiling ? [{ value: ceiling, label: `plafond ${ceiling}` }] : []} />
          {isRun && <>
            <h2>Tempo</h2>
            <SessionSeries t={samples.t_s} values={paceSeries} yFmt={(v) => fmtPace(v)} invert label="Sneller is hoger" />
          </>}
        </div>
      )}

      {laps.length > 0 && (
        <div className="card">
          <h2>Laps</h2>
          <table className="laps">
            <thead><tr><th>#</th><th>km</th><th>tijd</th><th>tempo</th><th>gem.</th><th>max</th></tr></thead>
            <tbody>
              {laps.map((l) => (
                <tr key={l.lap_index}>
                  <td>{l.lap_index}</td><td>{fmtKm(l.distance_m, 2)}</td><td>{fmtDuration(l.duration_s)}</td>
                  <td>{fmtPace(l.pace_s_per_km)}</td><td>{l.hr_avg ?? '–'}</td><td>{l.hr_max ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <LogForm session={s} onSaved={load} />

      <button className="btn wide" onClick={() => discussWithCoach(s)}>Bespreek met coach</button>
      <p className="muted small">De vraag wordt naar je klembord gekopieerd; plak hem in Claude.</p>
    </section>
  )
}
