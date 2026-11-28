import { describe, expect, it } from 'vitest'
import { EXPORT_FILE_RE, exportSeries, mapExportSession, summarizeExport } from './polarExport.ts'

// Fictitious file in the shape of a Polar Flow export training-session.
function fakeExport(seconds = 1200) {
  const hr = Array.from({ length: seconds }, (_, i) => (i < 5 ? 0 : 130 + (i % 10)))
  const speed = Array.from({ length: seconds }, () => 10.8)
  const dist = Array.from({ length: seconds }, (_, i) => i * 3)
  return {
    identifier: { id: 'fake-0001' },
    startTime: '2026-03-10T08:00:00', timezoneOffsetMinutes: 60,
    durationMillis: seconds * 1000, distanceMeters: 3600, hrAvg: 134, hrMax: 139, calories: 300,
    physicalInformation: { weightKg: 70, birthday: '2000-01-01' },
    latitude: 1.23, longitude: 4.56, product: { modelName: 'Test Watch' }, sport: { id: '1' },
    exercises: [{
      startTime: '2026-03-10T08:00:00', durationMillis: seconds * 1000, distanceMeters: 3600, timezoneOffsetMinutes: 60,
      ascentMeters: 4, descentMeters: 4, sport: { id: '1' },
      trainingLoadReport: { cardioLoad: 30.5, muscleLoad: 100, cardioLoadInterpretation: 'LOAD_INTERPRETATION_LOW' },
      samples: {
        samples: [
          { type: 'HEART_RATE', intervalMillis: 1000, values: hr },
          { type: 'SPEED', intervalMillis: 1000, values: speed },
          { type: 'DISTANCE', intervalMillis: 1000, values: dist },
          { type: 'ALTITUDE', intervalMillis: 1000, values: Array(seconds).fill('NaN') },
          { type: 'CADENCE', intervalMillis: 1000, values: Array(seconds).fill(80) },
        ],
        rrSamples: [{ durationMillis: 450 }],
      },
      laps: { autoLaps: [
        { durationMillis: 166500, distanceMeters: 500, statistics: { statistics: [{ type: 'STATISTICS_TYPE_HEART_RATE', avg: 131.4, max: 136 }] } },
        { durationMillis: 170000, distanceMeters: 500, statistics: { statistics: [] } },
      ] },
      routes: { route: { wayPoints: [{ latitude: 1, longitude: 2 }] } },
    }],
  }
}

describe('Polar Flow export parser', () => {
  it('recognises training-session files', () => {
    expect(EXPORT_FILE_RE.test('export/training-session_2026-10-27T13-03-01_abc.json')).toBe(true)
    expect(EXPORT_FILE_RE.test('activity-2026-06-17-x.json')).toBe(false)
  })
  it('summarises for the preview', () => {
    expect(summarizeExport(fakeExport())).toEqual({ sportId: '1', startLocal: '2026-03-10T08:00:00', distanceM: 3600, durationS: 1200 })
  })
  it('maps a session and drops personal fields', () => {
    const m = mapExportSession(fakeExport(), 'running')!
    expect(m.polarId).toBe('export:fake-0001')
    expect(m.startTime).toBe('2026-03-10T07:00:00.000Z')
    expect(m.localDate).toBe('2026-03-10')
    expect(m.paceSPerKm).toBe(333.3)
    expect(m.cardioLoad).toBe(30.5)
    expect(m.hrSource).toBe('chest')
    expect(m.series!.intervalS).toBe(5)
    expect(m.series!.hr![0]).toBeNull() // zeros in the first seconds are "no reading"
    expect(m.series!.hr![1]).toBeGreaterThan(129)
    expect(m.series!.altitudeM).toBeNull() // all NaN
    expect(m.series!.distanceM![m.series!.distanceM!.length - 1]).toBe(3597)
    expect(m.laps).toEqual([
      { lapIndex: 1, startOffsetS: 0, durationS: 167, distanceM: 500, hrAvg: 131, hrMax: 136, paceSPerKm: 333 },
      { lapIndex: 2, startOffsetS: 167, durationS: 170, distanceM: 500, hrAvg: null, hrMax: null, paceSPerKm: 340 },
    ])
    const raw = JSON.stringify(m.raw)
    expect(raw).not.toContain('weightKg')
    expect(raw).not.toContain('latitude')
    expect(raw).not.toContain('wayPoints')
  })
  it('handles missing samples', () => {
    const j = fakeExport(); j.exercises[0].samples = undefined as never
    expect(mapExportSession(j, 'football')!.series).toBeNull()
    expect(exportSeries([], 100)).toBeNull()
  })
})
