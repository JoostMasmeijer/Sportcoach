import { describe, expect, it } from 'vitest'
import { dayAdvice, daytimeHr, type DayInput } from './daily.ts'

const base = (o: Partial<DayInput> = {}): DayInput => ({
  today: '2026-03-10',
  planned: { date: '2026-03-10', type: 'easy', distanceM: 7000, durationS: null, targetHrMin: 130, targetHrMax: 142 },
  recovery: { status: 'green', nrStatus: 5, sleepS: 7.5 * 3600, sleepScore: 80, hrv: 60, nightHr: 50, breathingRate: 14 },
  baseline: { hrv: 58, nightHr: 51, dayHrRest: 60, breathingRate: 14.2 },
  dayHrRestYesterday: 61, load: { status: 'PRODUCTIVE', ratio: 1.1 }, footballYesterday: false, footballTomorrow: false,
  recentComplaint: null, weather: { temp_c: 10, feels_like_c: 9, humidity_pct: 70, air: null }, maxRunKm: null,
  easyHr: [130, 142], heatThresholdC: 18, ...o,
})

describe('daytime heart rate (fictitious samples)', () => {
  it('finds the lowest 30-min average while awake', () => {
    const samples = Array.from({ length: 24 * 12 }, (_, i) => {
      const min = i * 5
      const hr = min >= 13 * 60 && min < 14 * 60 ? 55 : 72 // calm hour after lunch
      return { heart_rate: hr, sample_time: `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00` }
    })
    expect(daytimeHr(samples)).toMatchObject({ rest: 55, samples: 168 })
    expect(daytimeHr(samples.slice(0, 10))).toBeNull()
  })
})

describe('day advice', () => {
  it('keeps the plan when all is well', () => {
    const a = dayAdvice(base())
    expect(a.level).toBe(0)
    expect(a.headline).toBe('Zoals gepland: rustige run 7 km')
    expect(a.suggestion).toBeNull()
  })
  it('shortens an easy run when half recovered', () => {
    const a = dayAdvice(base({ recovery: { ...base().recovery!, status: 'orange', nrStatus: 3 } }))
    expect(a.level).toBe(1)
    expect(a.headline).toBe('Rustige run 5,5 km, niet 7')
    expect(a.suggestion).toMatchObject({ type: 'easy', distanceM: 5500 })
  })
  it('swaps a hard session after football', () => {
    const a = dayAdvice(base({ planned: { date: '2026-03-10', type: 'interval', distanceM: 8000, durationS: null, targetHrMin: null, targetHrMax: 156 }, footballYesterday: true }))
    expect(a.headline).toBe('Rustige run 6,5 km in plaats van intervaltraining')
    expect(a.reasons.some((r) => r.text.startsWith('Gisteren voetbal'))).toBe(true)
  })
  it('advises rest when recovery is bad or daytime HR is high', () => {
    expect(dayAdvice(base({ recovery: { ...base().recovery!, status: 'red', nrStatus: 1 } })).headline).toBe('Rust vandaag')
    const a = dayAdvice(base({ dayHrRestYesterday: 69 }))
    expect(a.level).toBe(2)
    expect(a.reasons.find((r) => r.tone === 'alert')!.text).toMatch(/9 slagen hoger/)
  })
  it('flags higher night breathing rate and poor air without cancelling', () => {
    const a = dayAdvice(base({ recovery: { ...base().recovery!, breathingRate: 15.6 }, weather: { temp_c: 10, feels_like_c: 9, humidity_pct: 90, air: { european_aqi: 70, pm2_5: 30, pm10: null, no2: null, o3: null, pollen: { grass: 80, birch: 0, alder: 0, mugwort: 0, ragweed: 0 } } } }))
    expect(a.level).toBe(1)
    const t = a.reasons.map((r) => r.text).join(' | ')
    expect(t).toMatch(/Ademfrequentie vannacht hoger/)
    expect(t).toMatch(/Luchtkwaliteit slecht/)
    expect(t).toMatch(/graspollen/)
  })
  it('switches to recovery advice during an injury', () => {
    const a = dayAdvice(base({ pause: { kind: 'blessure', bodyPart: 'Knie', since: '2026-03-08' } }))
    expect(a.headline).toBe('Herstellen van je knie')
    expect(a.reasons[0].text).toBe('Blessure gemeld sinds 2 dagen.')
    expect(a.suggestion).toMatchObject({ type: 'rest', note: 'Rust vanwege blessure (knie).' })
  })

  it('talks about recovery once today\'s training is done', () => {
    const a = dayAdvice(base({ doneToday: true, recovery: { ...base().recovery!, status: 'red', nrStatus: 1 } }))
    expect(a.headline).toBe('Training gedaan: nu herstellen')
    expect(a.suggestion).toBeNull()
  })

  it('caps distance at the personal limit and handles free days', () => {
    expect(dayAdvice(base({ maxRunKm: 6 })).suggestion).toMatchObject({ distanceM: 6000 })
    expect(dayAdvice(base({ planned: null })).headline).toBe('Vrije dag')
  })
})
