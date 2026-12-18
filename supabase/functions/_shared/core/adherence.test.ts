import { describe, expect, it } from 'vitest'
import { adherenceLabel, adherenceMeter, weekReview, type AdherenceSession } from './adherence.ts'

const s = (o: Partial<AdherenceSession>): AdherenceSession => ({ localDate: '2026-03-10', sport: 'running', distanceM: 6000, planMatch: { verdict: 'binnen plan', distanceDiffPct: 2, durationDiffPct: null }, complaint: null, ...o })

describe('adherence (fictitious data)', () => {
  it('labels a session against its plan', () => {
    expect(adherenceLabel({ verdict: 'binnen plan', distanceDiffPct: 3, durationDiffPct: null })).toEqual({ ok: true, text: 'binnen plan ✓' })
    expect(adherenceLabel({ verdict: 'meer dan gepland', distanceDiffPct: 61.8, durationDiffPct: null })!.text).toBe('+62 % dan gepland ✗')
    expect(adherenceLabel(null)).toBeNull()
  })
  it('counts runs within plan and flags the overdoing pattern', () => {
    const m = adherenceMeter([s({}), s({ planMatch: { verdict: 'meer dan gepland', distanceDiffPct: 20, durationDiffPct: null } }), s({}), s({ planMatch: { verdict: 'meer dan gepland', distanceDiffPct: 30, durationDiffPct: null } }), s({ planMatch: null }), s({ sport: 'football' })])
    expect(m.text).toBe('2 van de laatste 4 runs binnen plan')
    expect(m.tone).toBe('warn')
    expect(m.hint).toMatch(/^2× meer gelopen dan gepland/)
  })
  it('writes the weekly review and the coach question', () => {
    const r = weekReview('2026-03-09', '2026-03-15',
      [{ date: '2026-03-10', type: 'easy', done: true }, { date: '2026-03-12', type: 'football', done: true }, { date: '2026-03-14', type: 'long', done: false }, { date: '2026-03-15', type: 'rest', done: false }],
      [s({ localDate: '2026-03-10', planMatch: { verdict: 'meer dan gepland', distanceDiffPct: 25, durationDiffPct: null } }), s({ localDate: '2026-03-12', sport: 'football', distanceM: null, planMatch: null, complaint: 'stijve kuit' })])
    expect(r.summary).toBe('2 van 3 geplande trainingen gedaan · 6 km hardgelopen · 1× voetbal · 1× meer dan gepland · klachten: stijve kuit')
    expect(r.coachQuestion).toMatch(/^Weekafsluiting 2026-03-09 t\/m 2026-03-15: 2 van 3/)
  })
})
