import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BottomLine } from '../components/BottomLine'
import { SessionSeries, ZoneBar } from '../components/Charts'
import { WeatherDetails, type WeatherJson } from '../components/WeatherDetails'
import { LogFields, LogSheet } from '../components/LogSheet'
import { Term } from '../components/Term'
import { getSessionDetail, getShoes, saveLog, setIntensityOverride, setSessionShoe, type LapRow, type LogRow, type SamplesRow, type SessionRow, type ShoeRow } from '../lib/queries'
import { getSettings } from '../lib/data'
import { discussWithCoach, fmtDay, fmtTime, sessionTone, SPORT_LABEL, TYPE_LABEL } from '../lib/ui'
import { fmtDuration, fmtKm, fmtNum, fmtPace } from '../../supabase/functions/_shared/core/format'
import { resolveZones } from '../../supabase/functions/_shared/core/zones'
import { adherenceLabel } from '../../supabase/functions/_shared/core/adherence'
import type { Zone } from '../../supabase/functions/_shared/core/types'

const EMPTY_LOG: LogRow = { feeling: null, breathing: null, inhaler_before: null, complaint: null, complaint_location: null, note: null }
const ZONE_NAME = ['heel rustig', 'rustig', 'matig', 'zwaar', 'maximaal']
const DATA_LABEL: Record<string, string> = {
  hrAvg: 'gem. bpm', limitAvg: 'grens gem.', shareAbove: 'tijd boven plafond', ceiling: 'plafond', tempC: '°C',
  blocks: 'blokken', blocksOver: 'te hard', peak: 'piek', recoveries: 'herstelstukken', tooLow: 'te laag', lowest: 'laagste',
  minHr: 'ondergrens', distanceKm: 'km', limitKm: 'limiet km', distanceDiffPct: 'afstand % t.o.v. plan',
  durationDiffPct: 'duur % t.o.v. plan', limitPct: 'grens %', decouplingPct: 'hartslagstijging %', footballDates: 'voetbal', location: 'plek',
}
const fmtData = (k: string, v: number | string | boolean) =>
  `${DATA_LABEL[k] ?? k}: ${typeof v === 'number' ? (k === 'shareAbove' ? `${Math.round(v * 100)} %` : fmtNum(v, Number.isInteger(v) ? 0 : 1)) : String(v)}`

type Tab = 'overzicht' | 'grafieken' | 'laps' | 'log'

function LogTab({ session, onSaved }: { session: SessionRow; onSaved: () => void }) {
  const [log, setLog] = useState<LogRow>(session.session_log ?? EMPTY_LOG)
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle')
  return (
    <div className="card stack">
      <LogFields log={log} set={(p) => { setLog({ ...log, ...p }); setState('idle') }} />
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
  const [zones, setZones] = useState<Zone[] | null>(null)
  const [shoes, setShoes] = useState<ShoeRow[]>([])
  const [err, setErr] = useState(false)
  const [tab, setTab] = useState<Tab>('overzicht')
  const [sheet, setSheet] = useState(false)
  const load = () => getSessionDetail(id!).then(setData).catch(() => setErr(true))
  useEffect(() => {
    load()
    getShoes().then(setShoes).catch(() => {})
    getSettings().then((s) => setZones(resolveZones({ zones: s.zones, hrMax: s.hr_max }))).catch(() => {})
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  // Opened from the push notification: show the quick log
  useEffect(() => { if (data && window.location.hash === '#log') { setSheet(!data.session.session_log); if (data.session.session_log) setTab('log') } }, [data])

  if (err) return <section><Link className="back" to="/training?tab=sessies">‹ Training</Link><BottomLine tone="alert">Deze training kon niet geladen worden.</BottomLine></section>
  if (!data) return <section><Link className="back" to="/training?tab=sessies">‹ Training</Link><p className="muted">Laden…</p></section>
  const { session: s, laps, samples } = data
  const m = s.session_metrics
  const isRun = s.sport === 'running'
  const paceSeries = samples?.speed_kmh?.map((v) => (v && v >= 6 ? 3600 / v : null)) ?? []
  const bands = (zones ?? []).map((z, i) => ({ from: z.min, to: z.max, color: `var(--z${i + 1})`, label: `Z${i + 1}` }))
  const tabs: [Tab, string][] = [['overzicht', 'Overzicht'], ['grafieken', 'Grafieken'], ...(laps.length ? [['laps', 'Laps'] as [Tab, string]] : []), ['log', s.session_log ? 'Log ✓' : 'Log']]

  return (
    <section>
      <Link className="back" to="/training?tab=sessies">‹ Training</Link>
      <h1>{SPORT_LABEL[s.sport]} · {fmtDay(s.local_date, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
      <BottomLine tone={sessionTone(s)}>{m?.bottom_line ?? 'Nog niet geanalyseerd.'}</BottomLine>
      <div className="segtabs" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === 'overzicht' && <>
        <div className="card">
          <div className="stats">
            {s.distance_m ? <div className="stat"><b>{fmtKm(s.distance_m, 2)}</b><span>km</span></div> : null}
            <div className="stat"><b>{fmtDuration(s.duration_s)}</b><span>tijd · start {fmtTime(s.start_time)}</span></div>
            {isRun && s.pace_s_per_km ? <div className="stat"><b>{fmtPace(s.pace_s_per_km)}</b><span>min/km</span></div> : null}
            <div className="stat"><b>{s.hr_avg ?? '–'}</b><span>gem. hartslag</span></div>
            <div className="stat"><b>{s.hr_max ?? '–'}</b><span>max hartslag</span></div>
            {m?.decoupling_pct != null && <div className="stat"><b>{fmtNum(m.decoupling_pct, 1)} %</b><span><Term term="drift">hartslagstijging</Term></span></div>}
            {s.cardio_load != null && <div className="stat"><b>{Math.round(s.cardio_load)}</b><span><Term term="Cardio Load">belasting</Term></span></div>}
            {m?.intensity_class && <div className="stat"><b style={{ fontSize: '1rem' }}>{TYPE_LABEL[m.intensity_class] ?? m.intensity_class}</b><span>soort</span></div>}
          </div>
          <p className="muted small" style={{ marginBottom: 0 }}>Hartslag via {s.hr_source === 'chest' ? 'borstband' : s.hr_source === 'wrist' ? 'pols' : 'onbekend'}{s.device ? ` · ${s.device}` : ''}{s.source === 'polar_import' ? ' · uit import' : ''}</p>
        </div>

        {m?.warnings?.length ? (
          <div className="card">
            <h2>Wat viel op</h2>
            {m.warnings.map((wn) => (
              <div key={wn.code} className={`warning ${wn.level}`}>
                <div>{wn.message}</div>
                <div className="nums">{Object.entries(wn.data).filter(([, v]) => v != null && v !== '').map(([k, v]) => fmtData(k, v as number | string | boolean)).join(' · ')}</div>
              </div>
            ))}
          </div>
        ) : null}

        {m?.plan_match && (
          <div className="card">
            <div className="row-between"><h2>Plan en werkelijkheid</h2>{(() => { const a = adherenceLabel(m.plan_match); return a ? <span className={`pill ${a.ok ? 'ok' : 'warn'}`}>{a.text}</span> : null })()}</div>
            <p style={{ margin: 0 }}><strong>{m.plan_match.verdict}</strong> · gepland {TYPE_LABEL[m.plan_match.plannedType] ?? m.plan_match.plannedType}
              {m.plan_match.plannedDistanceM ? `, ${fmtKm(m.plan_match.plannedDistanceM)} km` : ''}
              {m.plan_match.distanceDiffPct != null ? ` (${m.plan_match.distanceDiffPct > 0 ? '+' : ''}${fmtNum(m.plan_match.distanceDiffPct, 0)} %)` : ''}</p>
          </div>
        )}

        <div className="card"><h2>Omstandigheden</h2><WeatherDetails w={s.weather as WeatherJson | null} /></div>

        {isRun && (
          <div className="card">
            <label className="field"><span>Soort training</span>
              <select value={s.intensity_override ?? ''} onChange={async (e) => { await setIntensityOverride(s.id, e.target.value || null); load() }}>
                <option value="">Automatisch ({TYPE_LABEL[(m?.intensity_class && !s.intensity_override ? m.intensity_class : 'other')] ?? 'herkend'})</option>
                {['easy', 'interval', 'tempo', 'race'].map((k) => <option key={k} value={k}>{TYPE_LABEL[k]}</option>)}
              </select>
              <span className="muted small">Klopt de herkende soort niet, bijvoorbeeld bij een wedstrijd? Kies hem hier; de analyse rekent dan opnieuw.</span>
            </label>
          </div>
        )}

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

        <button className="btn wide" onClick={() => discussWithCoach(s)}>Bespreek met coach</button>
        <p className="muted small">De vraag wordt naar je klembord gekopieerd; plak hem in Claude.</p>
      </>}

      {tab === 'grafieken' && <>
        {m && <div className="card"><h2><Term term="zones op basis van je HRmax">Tijd per zone</Term></h2><ZoneBar seconds={m.zone_seconds} names={ZONE_NAME} /></div>}
        {samples ? (
          <div className="card stack">
            <h2>Hartslag</h2>
            <SessionSeries t={samples.t_s} values={samples.hr ?? []} yFmt={(v) => `${Math.round(v)}`} label="Tik op de grafiek voor waarden" bands={bands} />
            {isRun && <>
              <h2>Tempo</h2>
              <SessionSeries t={samples.t_s} values={paceSeries} yFmt={(v) => fmtPace(v)} invert label="Sneller is hoger" />
            </>}
          </div>
        ) : <p className="muted">Geen meetdata voor deze training.</p>}
      </>}

      {tab === 'laps' && (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="laps">
            <thead><tr><th>#</th><th>km</th><th>tijd</th><th>tempo</th><th>gem.</th><th>max</th></tr></thead>
            <tbody>
              {laps.map((l) => {
                const zi = l.hr_avg && zones ? zones.findIndex((z) => l.hr_avg! <= z.max) : -1
                return (
                  <tr key={l.lap_index}>
                    <td>{l.lap_index}</td><td>{fmtKm(l.distance_m, 2)}</td><td>{fmtDuration(l.duration_s)}</td>
                    <td>{fmtPace(l.pace_s_per_km)}</td>
                    <td><span className="lap-hr">{zi >= 0 && <i className={`swatch z${zi + 1}`} />}{l.hr_avg ?? '–'}</span></td><td>{l.hr_max ?? '–'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'log' && <LogTab session={s} onSaved={load} />}

      {sheet && <LogSheet session={s} onClose={() => setSheet(false)} onSaved={load} />}
    </section>
  )
}
