import { Link } from 'react-router-dom'
import type { SessionRow } from '../lib/queries'
import { discussWithCoach, sessionTone, SPORT_LABEL, TYPE_LABEL } from '../lib/ui'
import { fmtDuration, fmtKm, fmtPace } from '../../supabase/functions/_shared/core/format'
import { adherenceLabel } from '../../supabase/functions/_shared/core/adherence'

/** The analysis of the latest session, at the top of Today right after training. */
export function SessionSummaryCard({ s, when, onLog }: { s: SessionRow; when: 'vandaag' | 'gisteren'; onLog: () => void }) {
  const m = s.session_metrics
  const tone = sessionTone(s)
  const isRun = s.sport === 'running'
  const z = m?.zone_seconds ?? [0, 0, 0, 0, 0]
  const total = z.reduce((a, b) => a + b, 0)
  const calm = total ? Math.round(((z[0] + z[1]) / total) * 100) : null
  const verdict = m?.bottom_line?.split(' – ')[1] ?? null
  const label = m?.intensity_class ? (TYPE_LABEL[m.intensity_class] ?? SPORT_LABEL[s.sport]) : SPORT_LABEL[s.sport]
  const first = m?.warnings?.[0]
  return (
    <div className={`session-card tone-${tone}`}>
      <div className="row-between">
        <span className="advice-kicker">Je training van {when}</span>
        {(() => { const a = adherenceLabel(m?.plan_match ?? null); return a ? <span className={`pill ${a.ok ? 'ok' : 'warn'}`}>{a.text}</span> : verdict ? <span className={`pill ${tone}`}>{verdict}</span> : null })()}
      </div>
      <div className="advice-head">{label}{s.distance_m ? ` ${fmtKm(s.distance_m)} km` : ` ${Math.round(s.duration_s / 60)} min`}</div>

      <div className="session-stats">
        {s.distance_m ? <div><b>{fmtKm(s.distance_m, 2)}</b><span>km</span></div> : null}
        <div><b>{fmtDuration(s.duration_s)}</b><span>tijd</span></div>
        {isRun && s.pace_s_per_km ? <div><b>{fmtPace(s.pace_s_per_km)}</b><span>min/km</span></div> : null}
        <div><b>{s.hr_avg ?? '–'}</b><span>gem. bpm</span></div>
      </div>

      {total > 0 && (
        <div className="stack" style={{ gap: 4 }}>
          <div className="zone-bar" role="img" aria-label="tijd per zone">
            {z.map((sec, i) => sec > 0 && <span key={i} className={`z z${i + 1}`} style={{ flexGrow: sec }} />)}
          </div>
          <span className="small muted">{calm} % rustig (zone 1–2)</span>
        </div>
      )}

      <div className="session-note">
        {first ? <><strong>Wat viel op:</strong> {first.message}</> : <><strong>Wat viel op:</strong> niets bijzonders, precies zoals bedoeld.</>}
        {m?.warnings && m.warnings.length > 1 && <span className="muted"> (+{m.warnings.length - 1} meer)</span>}
      </div>

      <Link className="btn primary wide" style={{ marginTop: 12, marginBottom: 6 }} to={`/sessies/${s.id}`}>Bekijk de volledige analyse</Link>
      <div className="two" style={{ alignItems: 'stretch' }}>
        {s.session_log
          ? <span className="logged small">✓ Log ingevuld</span>
          : <button className="btn" onClick={onLog}>Log invullen</button>}
        <button className="btn" onClick={() => discussWithCoach(s)}>Bespreek met coach</button>
      </div>
    </div>
  )
}
