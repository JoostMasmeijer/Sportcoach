import { describe, expect, it } from 'vitest'
import { healthSignals, type HealthDay } from './health.ts'

const day = (o: Partial<HealthDay> = {}): HealthDay => ({
  date: '2026-03-01', status: 'green', nrStatus: 5, hrv: 60, nightHr: 50, breathingRate: 13, sleepS: 7.5 * 3600, dayHrRest: 60, loadStatus: 'PRODUCTIVE', ...o,
})
const history = Array.from({ length: 20 }, (_, i) => day({ date: `2026-02-${String(i + 1).padStart(2, '0')}` }))

describe('morning health check (fictitious data)', () => {
  it('is quiet when everything is normal', () => {
    const h = healthSignals(day(), day(), history)
    expect(h.changed).toBe(false)
    expect(h.title).toBe('Ochtendcheck: alles normaal')
  })
  it('flags higher heart rate and lower HRV together as a body signal', () => {
    const h = healthSignals(day({ nightHr: 56, hrv: 44 }), day({ dayHrRest: 66 }), history)
    expect(h.title).toBe('Ochtendcheck: je lichaam geeft signalen')
    expect(h.signals.map((s) => s.key)).toEqual(expect.arrayContaining(['night_hr', 'hrv', 'day_hr']))
    expect(h.signals[0].level).toBe('alert')
    expect(h.signals.find((s) => s.key === 'hrv')!.text).toBe('HRV 27 % lager dan normaal (44 i.p.v. 60 ms).')
  })
  it('notes a single small change', () => {
    const h = healthSignals(day({ breathingRate: 14.2 }), day(), history)
    expect(h.title).toBe('Ochtendcheck: kleine afwijking')
    expect(h.signals[0].text).toContain('14,2 i.p.v. 13')
  })
  it('needs history before judging', () => {
    expect(healthSignals(day({ nightHr: 70 }), null, []).changed).toBe(false)
  })
})
