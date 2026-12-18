import { useEffect, useState } from 'react'
import { getWeekPlans, listSessions, type PlannedRow, type SessionRow } from '../lib/queries'
import { todayLocal } from '../lib/ui'
import { addDays } from '../../supabase/functions/_shared/core/metrics'
import { weekStart } from '../../supabase/functions/_shared/core/weekly'
import { adherenceMeter, weekReview, type AdherenceSession } from '../../supabase/functions/_shared/core/adherence'

export const toAdherence = (s: SessionRow): AdherenceSession => ({
  localDate: s.local_date, sport: s.sport, distanceM: s.distance_m,
  planMatch: s.session_metrics?.plan_match ?? null, complaint: s.session_log?.complaint ?? null,
})

/** Copies the ready-made question for the coach and opens Claude. */
export async function askCoach(text: string) {
  try { await navigator.clipboard.writeText(text) } catch { /* user can type it */ }
  window.open('https://claude.ai/new', '_blank', 'noopener')
}

/** Adherence meter + weekly review ("bij de les blijven"), for Training. */
export function PlanKeeping({ highlight = false }: { highlight?: boolean }) {
  const today = todayLocal()
  const start = weekStart(today)
  const [sessions, setSessions] = useState<SessionRow[] | null>(null)
  const [planned, setPlanned] = useState<PlannedRow[]>([])
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    listSessions({ from: addDays(today, -60) }).then((r) => setSessions([...r].reverse())).catch(() => setSessions([]))
    getWeekPlans([start]).then((w) => setPlanned(w.planned)).catch(() => {})
  }, [today, start])
  if (!sessions) return null
  const adh = sessions.map(toAdherence)
  const meter = adherenceMeter(adh)
  const review = weekReview(start, addDays(start, 6), planned.map((p) => ({
    date: p.date, type: p.type, done: !!p.session_id || adh.some((x) => x.localDate === p.date && (p.type === 'football' ? x.sport === 'football' : x.sport === 'running')),
  })), adh)
  const dow = new Date(`${today}T12:00:00`).getDay()
  const showReview = highlight || dow === 0 || dow === 1 || dow === 6
  return (
    <>
      <div className={`keep-card tone-${meter.tone}`}>
        <div className="row-between"><strong>{meter.text}</strong>{meter.total > 0 && <span className="keep-dots" aria-hidden="true">
          {adh.filter((s) => s.sport === 'running' && s.planMatch).slice(-5).map((s, i) => <i key={i} className={s.planMatch!.verdict === 'binnen plan' ? 'ok' : 'no'} />)}
        </span>}</div>
        {meter.hint && <div className="small" style={{ marginTop: 4 }}>{meter.hint}</div>}
      </div>
      {showReview && (
        <div className={`card${highlight ? ' highlight' : ''}`}>
          <h2>Weekafsluiting</h2>
          <p style={{ marginTop: 0 }}>{review.summary}.</p>
          <button className="btn primary wide" style={{ marginBottom: 0 }} onClick={async () => { await askCoach(review.coachQuestion); setCopied(true) }}>Plan volgende week met je coach</button>
          {copied && <p className="muted small" style={{ marginBottom: 0 }}>De vraag met je weekcijfers staat op je klembord: plak hem in Claude.</p>}
        </div>
      )}
    </>
  )
}
