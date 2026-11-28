import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getGoals, listSessions, type GoalRow, type SessionRow } from '../lib/queries'
import { todayLocal } from '../lib/ui'
import { addDays } from '../../supabase/functions/_shared/core/metrics'
import { predictFinish } from '../../supabase/functions/_shared/core/riegel'
import { fmtDuration } from '../../supabase/functions/_shared/core/format'
import type { IntensityClass } from '../../supabase/functions/_shared/core/types'

const distName = (m: number) => Math.abs(m - 21097.5) < 50 ? 'Halve marathon' : Math.abs(m - 42195) < 50 ? 'Marathon' : `${Math.round(m / 100) / 10} km`.replace('.', ',')

/** "Waarvoor doe ik het": active goals with the current prediction, at the top of Training and Inzichten. */
export function GoalBanner() {
  const [goals, setGoals] = useState<GoalRow[] | null>(null)
  const [recent, setRecent] = useState<SessionRow[]>([])
  useEffect(() => {
    getGoals().then((g) => setGoals(g.filter((x) => x.status === 'active'))).catch(() => setGoals([]))
    listSessions({ from: addDays(todayLocal(), -56) }).then(setRecent).catch(() => {})
  }, [])
  if (!goals) return null
  if (!goals.length) return <Link className="card nudge" style={{ textDecoration: 'none', color: 'inherit', display: 'flex' }} to="/inzichten#doelen"><div><strong>Waar train je voor?</strong><div className="muted small">Zet een doel, dan zie je hier steeds je voorspelde tijd.</div></div><span className="pill info">Doel</span></Link>
  const efforts = recent.filter((s) => s.sport === 'running' && s.distance_m).map((s) => ({
    id: s.id, localDate: s.local_date, distanceM: s.distance_m!, durationS: s.duration_s,
    intensityClass: (s.session_metrics?.intensity_class ?? null) as IntensityClass | null,
  }))
  return (
    <div className="goals-banner">
      {goals.map((g) => {
        const p = predictFinish(g.distance_m, efforts)
        const gap = p && g.target_time_s ? p.predictedS - g.target_time_s : null
        const weeks = g.event_date ? Math.ceil((Date.parse(g.event_date) - Date.now()) / (7 * 86_400_000)) : null
        return (
          <div key={g.id} className="goal-chip">
            <div className="gk">Doel{g.event_name ? ` · ${g.event_name}` : ''}{weeks != null && weeks > 0 ? ` · nog ${weeks} wk` : ''}</div>
            <div className="gv">{distName(g.distance_m)} {g.target_time_s ? `onder ${fmtDuration(g.target_time_s)}` : ''}</div>
            <div className="gs">{p ? <>Nu voorspeld: <b>{fmtDuration(p.predictedS)}</b>{gap != null && (gap <= 0 ? ' · op schema' : ` · nog ${fmtDuration(gap)}`)}</> : 'Nog geen voorspelling'}</div>
          </div>
        )
      })}
    </div>
  )
}
