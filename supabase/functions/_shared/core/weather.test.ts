import { describe, expect, it } from 'vitest'
import { aqiLabel, localDateTime, pickAir, pickHour, pollenSummary, weatherAdvice } from './weather.ts'

const hourly = {
  time: ['2026-07-01T07:00', '2026-07-01T08:00', '2026-07-01T09:00'],
  temperature_2m: [17.04, 19.5, 22], apparent_temperature: [16, 19, 23], relative_humidity_2m: [80, 75, 60], wind_speed_10m: [10, 12, 14],
}

describe('weather', () => {
  it('picks the nearest hour', () => {
    expect(pickHour(hourly, '2026-07-01T08:20', 'archive')).toMatchObject({ temp_c: 19.5, hour: '2026-07-01T08:00', source: 'archive' })
    expect(pickHour(hourly, '2026-07-02T08:00', 'archive')).toBeNull()
  })
  it('gives heat, cold and wind advice', () => {
    expect(weatherAdvice({ temp_c: 21, feels_like_c: 21, humidity_pct: 80, wind_kmh: 5 }, 18)).toContain('Warm (21 °C, 80 % vocht)')
    expect(weatherAdvice({ temp_c: 28, feels_like_c: 30, humidity_pct: 40, wind_kmh: 5 }, 18)).toMatch(/^Heet/)
    expect(weatherAdvice({ temp_c: 2, feels_like_c: -1, humidity_pct: 80, wind_kmh: 35 }, 18)).toMatch(/Koud.*Veel wind/)
    expect(weatherAdvice({ temp_c: 12, feels_like_c: 11, humidity_pct: 70, wind_kmh: 10 }, 18)).toBeNull()
  })
  it('picks air quality and summarises pollen', () => {
    const air = pickAir({ time: ['2026-05-01T08:00'], european_aqi: [65], pm2_5: [22.4], grass_pollen: [80], birch_pollen: [10] }, '2026-05-01T08:10')!
    expect(air.european_aqi).toBe(65)
    expect(aqiLabel(65)).toBe('slecht')
    expect(pollenSummary(air.pollen)).toEqual({ type: 'gras', value: 80, level: 'hoog' })
    expect(weatherAdvice({ temp_c: 12, feels_like_c: 12, humidity_pct: 60, wind_kmh: 5, air }, 18)).toMatch(/Luchtkwaliteit slecht.*graspollen/)
    expect(pickAir({ time: [] }, '2026-05-01T08:00')).toBeNull()
  })

  it('converts UTC to local wall-clock time', () => {
    expect(localDateTime('2026-07-01T06:30:00Z', 'Europe/Amsterdam')).toBe('2026-07-01T08:30')
    expect(localDateTime('2026-12-01T06:30:00Z', 'Europe/Amsterdam')).toBe('2026-12-01T07:30')
  })
})
