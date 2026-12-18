import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BottomLine } from '../components/BottomLine'
import { listSessions, type SessionRow } from '../lib/queries'
import { fmtDay, sessionTone, SPORT_LABEL, todayLocal } from '../lib/ui'
import { addDays } from '../../supabase/functions/_shared/core/metrics'
import { weekStart } from '../../supabase/functions/_shared/core/weekly'
import { fmtKm } from '../../supabase/functions/_shared/core/format'
import { adherenceLabel } from '../../supabase/functions/_shared/core/adherence'

const FILTERS = [['all', 'Alles'], ['running', 'Hardlopen'], ['football', 'Voetbal'], ['rest', 'Overig']] as const

export function Sessions({ embedded = false }: { embedded?: boolean } = {}) {
  const [rows, setRows] = useState<SessionRow[] | null>(null)
  const [weeks, setWeeks] = useState(8)
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all')
  useEffect(() => {
    listSessions({ from: addDays(todayLocal(), -7 * weeks) }).then(setRows).catch(() => setRows([]))
  }, [weeks])

  const shown = (rows ?? []).filter((s) => filter === 'all' || (filter === 'rest' ? !['running', 'football'].includes(s.sport) : s.sport === filter))
  const groups = useMemo(() => {
    const m = new Map<string, SessionRow[]>()
    for (const s of shown) { const k = weekStart(s.local_date); m.set(k, [...(m.get(k) ?? []), s]) }
    return [...m.entries()]
  }, [shown])

  const flagged = shown.filter((s) => sessionTone(s) === 'warn' || sessionTone(s) === 'alert').length
  return (
    <section>
      {!embedded && <h1>Sessies</h1>}
      <BottomLine tone={rows && !rows.length ? 'info' : flagged ? 'warn' : 'ok'}>
        {rows == null ? 'Laden…' : !rows.length ? 'Nog geen trainingen in deze periode.'
          : `${shown.length} trainingen in de laatste ${weeks} weken${flagged ? `, ${flagged} met een waarschuwing` : ', geen waarschuwingen'}.`}
      </BottomLine>
      <div className="seg" role="group" aria-label="Filter">
        {FILTERS.map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      {groups.map(([wk, list]) => {
        const km = list.filter((s) => s.sport === 'running').reduce((a, s) => a + (s.distance_m ?? 0), 0)
        return (
          <div key={wk}>
            <div className="week-head"><span>Week van {fmtDay(wk, { day: 'numeric', month: 'short' })}</span><span>{km ? `${fmtKm(km)} km hardlopen` : ''}</span></div>
            <ul className="list card" style={{ padding: '0 16px' }}>
              {list.map((s) => {
                const tone = sessionTone(s)
                return (
                  <li key={s.id}>
                    <Link className="row-link" to={`/sessies/${s.id}`}>
                      <div className="main">
                        <div className="title">{fmtDay(s.local_date)} · {SPORT_LABEL[s.sport]}</div>
                        <div className="sub">{s.session_metrics?.bottom_line ?? `${Math.round(s.duration_s / 60)} min`}</div>
                        {(() => { const a = adherenceLabel(s.session_metrics?.plan_match ?? null); return a ? <div className={`adh ${a.ok ? 'ok' : 'no'}`}>{a.text}</div> : null })()}
                      </div>
                      <span className={`pill ${tone}`}>{tone === 'ok' ? 'oké' : tone === 'info' ? 'info' : 'let op'}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
      {rows && <button className="btn wide" style={{ marginTop: 12 }} onClick={() => setWeeks(weeks + 12)}>Oudere trainingen laden</button>}
    </section>
  )
}
