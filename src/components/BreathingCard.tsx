import type { SessionRow } from '../lib/queries'
import { analyzeBreathing, breathingRowFrom, MIN_LOGS } from '../../supabase/functions/_shared/core/breathing'
import { fmtDay } from '../lib/ui'

const n1 = (v: number | null) => (v == null ? '–' : String(v).replace('.', ','))

export function BreathingCard({ rows, bare = false }: { rows: SessionRow[]; bare?: boolean }) {
  const br = rows.map(breathingRowFrom)
  const a = analyzeBreathing(br)
  const recent = br.filter((r) => r.breathing != null || r.inhalerBefore != null).slice(-6).reverse()
  return (
    <div className={bare ? 'stack' : 'card stack'}>
      {!bare && <h2>Ademhaling &amp; omstandigheden</h2>}
      <p className={a.logged >= MIN_LOGS && a.strongest ? 'warning info' : 'muted small'} style={{ margin: 0 }}>{a.headline}</p>
      {a.logged > 0 && (
        <div className="stats">
          <div className="stat"><b>{n1(a.avgBreathing)}</b><span>gem. ademhaling (1–5)</span></div>
          <div className="stat"><b>{a.inhalerShare != null ? `${Math.round(a.inhalerShare * 100)} %` : '–'}</b><span>met pufje vooraf</span></div>
          <div className="stat"><b>{a.logged}</b><span>logs</span></div>
        </div>
      )}
      {a.factors.filter((f) => f.groups.some((g) => g.n > 0)).map((f) => (
        <div key={f.key}>
          <div className="row-between small"><strong>{f.title}</strong>{f.effect != null && <span className="muted">verschil {n1(f.effect)}</span>}</div>
          {f.groups.map((g) => (
            <div key={g.label} className="bar-row">
              <span className="bar-label">{g.label}</span>
              <span className="bar-track"><span className={`bar-fill${f.worst === g.label ? ' low' : ''}`} style={{ width: g.avg ? `${(g.avg / 5) * 100}%` : 0 }} /></span>
              <span className="bar-val">{g.n ? `${n1(g.avg)} · ${g.n}×` : '–'}</span>
            </div>
          ))}
        </div>
      ))}
      {recent.length > 0 && (
        <table className="laps">
          <thead><tr><th>Datum</th><th>Adem</th><th>Pufje</th><th>°C</th><th>Vocht</th><th>Lucht</th></tr></thead>
          <tbody>{recent.map((r, i) => (
            <tr key={i}><td>{fmtDay(r.date, { day: 'numeric', month: 'short' })}</td><td>{r.breathing ?? '–'}</td><td>{r.inhalerBefore == null ? '–' : r.inhalerBefore ? 'ja' : 'nee'}</td>
              <td>{r.tempC != null ? Math.round(r.tempC) : '–'}</td><td>{r.humidityPct != null ? `${Math.round(r.humidityPct)} %` : '–'}</td><td>{r.aqi != null ? Math.round(r.aqi) : '–'}</td></tr>
          ))}</tbody>
        </table>
      )}
      <p className="muted small" style={{ margin: 0 }}>{a.caveat}</p>
    </div>
  )
}
