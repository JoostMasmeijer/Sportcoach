// Keeping to the plan ("bij de les blijven"): adherence per session and per week,
// plus the weekly review text and a ready-made question for the coach. Pure and tested.

export interface PlanMatchLite {
  verdict: string // 'binnen plan' | 'meer dan gepland' | 'minder dan gepland' | 'ander type'
  distanceDiffPct: number | null
  durationDiffPct: number | null
}

export interface AdherenceSession { localDate: string; sport: string; distanceM: number | null; planMatch: PlanMatchLite | null; complaint: string | null }

/** Short label per session: "binnen plan ✓" or "+62 % ✗". null when there was no plan. */
export function adherenceLabel(p: PlanMatchLite | null): { ok: boolean; text: string } | null {
  if (!p) return null
  if (p.verdict === 'binnen plan') return { ok: true, text: 'binnen plan ✓' }
  const diff = p.distanceDiffPct ?? p.durationDiffPct
  if (p.verdict === 'meer dan gepland') return { ok: false, text: `${diff != null ? `+${Math.round(diff)} %` : 'meer'} dan gepland ✗` }
  if (p.verdict === 'minder dan gepland') return { ok: false, text: `${diff != null ? `${Math.round(diff)} %` : 'minder'} t.o.v. plan` }
  return { ok: false, text: 'ander type dan gepland' }
}

/** "x van de laatste y runs binnen plan" over planned runs, newest last. */
export function adherenceMeter(sessions: AdherenceSession[], lastN = 5) {
  const planned = sessions.filter((s) => s.sport === 'running' && s.planMatch).slice(-lastN)
  const within = planned.filter((s) => s.planMatch!.verdict === 'binnen plan').length
  const over = planned.filter((s) => s.planMatch!.verdict === 'meer dan gepland').length
  const text = planned.length ? `${within} van de laatste ${planned.length} runs binnen plan` : 'Nog geen geplande runs om te vergelijken'
  const tone: 'ok' | 'warn' | 'info' = !planned.length ? 'info' : within / planned.length >= 0.8 ? 'ok' : 'warn'
  return { within, total: planned.length, over, text, tone, hint: over >= 2 ? `${over}× meer gelopen dan gepland: houd je aan de afgesproken afstand, ook als het lekker loopt.` : null }
}

export interface WeekPlanned { date: string; type: string; done: boolean }

/** Weekly review for the Sunday-evening message and the coach question. */
export function weekReview(weekStart: string, weekEnd: string, planned: WeekPlanned[], sessions: AdherenceSession[]) {
  const inWeek = sessions.filter((s) => s.localDate >= weekStart && s.localDate <= weekEnd)
  const plannedTraining = planned.filter((p) => p.type !== 'rest')
  const done = plannedTraining.filter((p) => p.done).length
  const runs = inWeek.filter((s) => s.sport === 'running')
  const km = Math.round(runs.reduce((a, s) => a + (s.distanceM ?? 0), 0) / 100) / 10
  const over = runs.filter((s) => s.planMatch?.verdict === 'meer dan gepland').length
  const complaints = inWeek.filter((s) => s.complaint).map((s) => s.complaint!)
  const football = inWeek.filter((s) => s.sport === 'football').length
  const parts = [
    plannedTraining.length ? `${done} van ${plannedTraining.length} geplande trainingen gedaan` : `${inWeek.length} trainingen, geen plan`,
    `${String(km).replace('.', ',')} km hardgelopen`,
    football ? `${football}× voetbal` : null,
    over ? `${over}× meer dan gepland` : null,
    complaints.length ? `klachten: ${complaints.join('; ')}` : 'geen klachten',
  ].filter(Boolean)
  const summary = parts.join(' · ')
  const coachQuestion = `Weekafsluiting ${weekStart} t/m ${weekEnd}: ${summary}. Kijk terug op deze week (plan tegenover wat ik deed, herstel, klachten) en stel een plan voor volgende week voor, met één verandering. Zet het pas in de app als ik akkoord ben.`
  return { done, planned: plannedTraining.length, km, over, complaints, summary, coachQuestion }
}
