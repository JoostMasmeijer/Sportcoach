import { describe, expect, it } from 'vitest'
import { analyzeBreathing, type BreathingRow } from './breathing.ts'

const row = (o: Partial<BreathingRow>): BreathingRow => ({
  date: '2026-03-01', breathing: 4, inhalerBefore: true, complaint: null, hard: false,
  tempC: 10, humidityPct: 70, dewPointC: 5, aqi: 20, pollenLevel: 'laag', ...o,
})

describe('breathing analysis (fictitious data)', () => {
  it('asks for more logs when there are too few', () => {
    const a = analyzeBreathing([row({}), row({ breathing: null })])
    expect(a.logged).toBe(1)
    expect(a.headline).toMatch(/^Nog 7 ingevulde sessielogs nodig/)
  })
  it('finds the condition with the lowest breathing score', () => {
    const rows = [
      ...Array(4).fill(0).map(() => row({ humidityPct: 92, breathing: 2 })),
      ...Array(5).fill(0).map(() => row({ humidityPct: 60, breathing: 4 })),
    ]
    const a = analyzeBreathing(rows)
    expect(a.strongest).toBe('humidity')
    expect(a.headline).toContain('luchtvochtigheid > 85 % (gem. 2 van 5, 4×), 2 punt lager')
    expect(a.inhalerShare).toBe(1)
  })
  it('reports no clear difference', () => {
    const a = analyzeBreathing(Array(9).fill(0).map((_, i) => row({ humidityPct: i % 2 ? 60 : 90 })))
    expect(a.strongest).toBeNull()
    expect(a.headline).toMatch(/^Geen duidelijk verschil/)
  })
})
