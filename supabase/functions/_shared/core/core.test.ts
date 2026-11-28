import { describe, expect, it } from 'vitest'
import { coreFrom, makeSeries, SETTINGS, ZONES } from './fixtures.test-helpers.ts'
import { analyzeSession, signedPct, type AnalysisInput } from './metrics.ts'
import { DEFAULT_RULES, mergeRules, resolveRules } from './rules.ts'
import { computeLaps, decouplingPct, workBlocks } from './series.ts'
import { lowShare, timeInZones, zoneOf, zonesFromHrMax } from './zones.ts'
import { hrSource, mapExercise, mapSport, parseIsoDuration, parseSamples, polarStart, downsample } from './polar.ts'
import { changedDimensions, lowShareSignal, oneVariableGuard, planShape, plannedFootballConflicts, summarizeWeek, weekStart, type WeekSessionInput } from './weekly.ts'
import { recoveryAdvice, recoveryStatus } from './recovery.ts'
import { predictFinish, riegel } from './riegel.ts'
import { shoeStatus } from './shoes.ts'
import { fmtDuration, fmtKm, fmtPace } from './format.ts'
import type { PlannedSession } from './types.ts'

const base = (over: Partial<AnalysisInput>): AnalysisInput => ({
  session: over.session!, series: over.series ?? null, settings: SETTINGS, rules: DEFAULT_RULES,
  planned: null, weather: null, footballDates: [], log: null, ...over,
})
const plan = (o: Partial<PlannedSession>): PlannedSession => ({
  date: '2026-03-10', type: 'easy', distanceM: null, durationS: null, targetHrMin: null, targetHrMax: null, ...o,
})

describe('format', () => {
  it('uses Dutch notation', () => {
    expect(fmtKm(7840)).toBe('7,8')
    expect(fmtPace(342)).toBe('5:42')
    expect(fmtDuration(3725)).toBe('1:02:05')
    expect(fmtDuration(1500)).toBe('25:00')
  })
})

describe('zones', () => {
  it('derives generic zones from HRmax', () => {
    const z = zonesFromHrMax(200)
    expect(z[0]).toEqual({ zone: 1, min: 100, max: 120 })
    expect(z[4]).toEqual({ zone: 5, min: 181, max: 200 })
  })
  it('classifies heart rates and counts time', () => {
    expect(zoneOf(80, ZONES)).toBe(1)
    expect(zoneOf(152, ZONES)).toBe(2)
    expect(zoneOf(153, ZONES)).toBe(3)
    expect(zoneOf(200, ZONES)).toBe(5)
    const s = makeSeries(600, () => 10, (t) => (t < 300 ? 130 : 160))
    expect(timeInZones(s, ZONES)).toEqual([300, 0, 300, 0, 0])
    expect(lowShare([300, 0, 300, 0, 0])).toBe(0.5)
  })
  it('resolves zone-derived rule defaults', () => {
    const r = resolveRules(mergeRules({ maxRunDistanceKm: 9 }), SETTINGS)
    expect(r.easyCeilingHrR).toBe(152)
    expect(r.easyAvgHrMaxR).toBe(142)
    expect(r.intervalRecoveryMinHrR).toBe(Math.round(138 * 0.88))
    expect(r.maxRunDistanceKm).toBe(9)
  })
})

describe('polar mapping', () => {
  it('parses ISO durations', () => {
    expect(parseIsoDuration('PT2H44M')).toBe(9840)
    expect(parseIsoDuration('PT45M3.5S')).toBe(2704)
    expect(parseIsoDuration('P1DT1S')).toBe(86401)
  })
  it('maps sports', () => {
    expect(mapSport('RUNNING', 'ROAD_RUNNING')).toBe('running')
    expect(mapSport('OTHER', 'SOCCER')).toBe('football')
    expect(mapSport('OTHER', 'WATERSPORTS_WATERSKI')).toBe('other')
    expect(mapSport('CYCLING', 'ROAD_BIKING')).toBe('cycling')
    expect(mapSport('OTHER', 'WALKING')).toBe('walking')
  })
  it('converts local start time with offset to UTC', () => {
    expect(polarStart('2026-03-10T08:30:00', 60)).toEqual({ utcIso: '2026-03-10T07:30:00.000Z', localDate: '2026-03-10' })
  })
  it('buckets samples and detects chest strap', () => {
    const samples = [
      { 'recording-rate': 1, 'sample-type': '0', data: '100,102,104,106,108,0,0,0,0,0' },
      { 'recording-rate': 1, 'sample-type': '10', data: '0,3,6,9,12,15,18,21,24,27' },
      { 'recording-rate': 0, 'sample-type': '11', data: '600,NULL,610' },
    ]
    const s = parseSamples(samples, 10, 5)!
    expect(s.hr).toEqual([104, null])
    expect(s.distanceM).toEqual([12, 27])
    expect(hrSource(samples, true)).toBe('chest')
    expect(hrSource(samples.slice(0, 2), true)).toBe('wrist')
  })
  it('maps a full (fictitious) exercise', () => {
    const m = mapExercise({
      id: 'abc123', start_time: '2026-03-10T08:00:00', start_time_utc_offset: 60, duration: 'PT40M',
      distance: 8000, heart_rate: { average: 140, maximum: 155 }, sport: 'RUNNING', detailed_sport_info: 'RUNNING',
      training_load_pro: { 'cardio-load': 55.5 }, samples: [{ 'recording-rate': 5, 'sample-type': '0', data: '140,141' }],
    })
    expect(m.sport).toBe('running')
    expect(m.paceSPerKm).toBe(300)
    expect(m.cardioLoad).toBe(55.5)
    expect(m.startTime).toBe('2026-03-10T07:00:00.000Z')
    expect(m.raw.samples).toBeUndefined()
  })
  it('downsamples', () => {
    const s = makeSeries(100, () => 12, () => 140)
    const d = downsample(s, 2)
    expect(d.intervalS).toBe(10)
    expect(d.tS.length).toBe(10)
    expect(d.distanceM![9]).toBe(s.distanceM![19])
  })
})

describe('series analysis', () => {
  it('computes 500 m laps', () => {
    const s = makeSeries(1500, () => 12, () => 140) // 12 km/h = 5:00/km, 5 km
    const laps = computeLaps(s)
    expect(laps.length).toBe(10)
    expect(laps[0].durationS).toBeCloseTo(150, -1)
    expect(laps[0].paceSPerKm).toBeCloseTo(300, -1)
    expect(laps[0].hrAvg).toBe(140)
  })
  it('measures drift', () => {
    const steady = makeSeries(3000, () => 11, () => 140)
    expect(decouplingPct(steady)).toBe(0)
    const drifting = makeSeries(3000, () => 11, (t) => 135 + (t / 3000) * 15)
    expect(decouplingPct(drifting)!).toBeGreaterThan(4)
  })
  it('finds work blocks in an interval session', () => {
    const s = makeSeries(2400, (t) => (t >= 600 && (t - 600) % 480 < 300 && t < 2040 ? 14 : 9), () => 140)
    expect(workBlocks(s).work.length).toBe(3)
    expect(workBlocks(makeSeries(1800, () => 11, () => 140)).work.length).toBe(0)
  })
})

describe('session analysis and warnings', () => {
  it('formats heart-rate change with a sign', () => {
    expect(signedPct(3.4)).toBe('+3 %'); expect(signedPct(-0.3)).toBe('0 %'); expect(signedPct(-2.6)).toBe('-3 %')
  })

  it('produces the plan bottom line for a good easy run', () => {
    const s = makeSeries(2580, () => 10.9, (t) => 136 + (t / 2580) * 4)
    const session = coreFrom(s)
    const a = analyzeSession(base({ session, series: s, planned: plan({ type: 'easy', distanceM: 7800 }) }))
    expect(a.intensityClass).toBe('easy')
    expect(a.warnings).toEqual([])
    expect(a.bottomLine).toMatch(/^Rustige run 7,8 km, gem\. 1\d\d bpm, hartslag \+\d+ % – binnen plan$/)
    expect(a.paceAtEasyHr).not.toBeNull()
  })

  it('warns when an easy run is too hard', () => {
    const s = makeSeries(2400, () => 11.5, () => 150)
    const a = analyzeSession(base({ session: coreFrom(s), series: s, planned: plan({ type: 'easy', distanceM: 7500 }) }))
    const w = a.warnings.find((x) => x.code === 'easy_too_hard')!
    expect(w.message).toContain('gem. 150 bpm (grens 142)')
    expect(a.bottomLine).toContain('te hard voor rustig')
  })

  it('flags the share above the ceiling even with an OK average', () => {
    const s = makeSeries(2400, () => 11, (t) => (t % 600 < 120 ? 158 : 135))
    const a = analyzeSession(base({ session: coreFrom(s), series: s, planned: plan({ type: 'easy' }) }))
    expect(a.warnings.map((w) => w.code)).toContain('easy_too_hard')
  })

  it('warns above the distance cap and above plan', () => {
    const s = makeSeries(3300, () => 10.8, () => 138)
    const rules = mergeRules({ maxRunDistanceKm: 8 })
    const a = analyzeSession(base({ session: coreFrom(s), series: s, rules, planned: plan({ type: 'easy', distanceM: 8000 }) }))
    const codes = a.warnings.map((w) => w.code)
    expect(codes[0]).toBe('distance_cap')
    expect(codes).toContain('over_plan')
    expect(a.planMatch!.verdict).toBe('meer dan gepland')
    expect(a.warnings.find((w) => w.code === 'over_plan')!.message).toMatch(/9,9 km i\.p\.v\. 8,0 km \(\+24 %\)/)
  })

  it('marks drift on warm days with weather as context', () => {
    const s = makeSeries(3000, () => 10.5, (t) => 128 + (t / 3000) * 16)
    const a = analyzeSession(base({ session: coreFrom(s), series: s, planned: plan({ type: 'easy' }),
      weather: { tempC: 24, feelsLikeC: 25, humidityPct: 70, windKmh: 10 } }))
    expect(a.heatFlag).toBe(true)
    const w = a.warnings.find((x) => x.code === 'drift')!
    expect(w.message).toContain('Warm weer (24 °C)')
    expect(w.message).toMatch(/^Je hartslag liep/)
  })

  it('checks interval ceiling and walking recoveries', () => {
    const inBlock = (t: number) => t >= 600 && t < 2040 && (t - 600) % 480 < 300
    const s = makeSeries(2400, (t) => (inBlock(t) ? 14 : 8), (t) => (inBlock(t) ? 158 : t >= 600 && t < 2040 ? 112 : 135))
    const a = analyzeSession(base({ session: coreFrom(s), series: s, planned: plan({ type: 'interval' }) }))
    expect(a.intensityClass).toBe('interval')
    const codes = a.warnings.map((w) => w.code)
    expect(codes).toContain('interval_ceiling')
    expect(codes).toContain('interval_recovery_low')
    expect(a.warnings.find((w) => w.code === 'interval_recovery_low')!.message).toContain('rond 138 bpm')
  })

  it('recognises a long race and honours a manual correction', () => {
    const s = makeSeries(6300, () => 12.06, () => 176) // fictitious half marathon, 1:45
    const a = analyzeSession(base({ session: coreFrom(s), series: s }))
    expect(a.intensityClass).toBe('race')
    expect(a.bottomLine).toMatch(/^Wedstrijd\/test 21,1 km/)
    expect(analyzeSession(base({ session: coreFrom(s), series: s, intensityOverride: 'tempo' })).intensityClass).toBe('tempo')
  })

  it('applies the distance cap only from its start date', () => {
    const s = makeSeries(3300, () => 10.8, () => 138)
    const rules = mergeRules({ maxRunDistanceKm: 8, maxRunDistanceSince: '2026-03-11' })
    expect(analyzeSession(base({ session: coreFrom(s, 'running', '2026-03-10'), series: s, rules })).warnings.map((w) => w.code)).not.toContain('distance_cap')
    expect(analyzeSession(base({ session: coreFrom(s, 'running', '2026-03-12'), series: s, rules })).warnings.map((w) => w.code)).toContain('distance_cap')
  })

  it('does not call a long run with pace changes an interval session', () => {
    const s = makeSeries(6000, (t) => (Math.floor(t / 400) % 2 ? 11.5 : 9.5), () => 145) // speed varies, HR steady
    expect(analyzeSession(base({ session: coreFrom(s), series: s })).intensityClass).not.toBe('interval')
  })

  it('signals hard sessions next to football', () => {
    const s = makeSeries(1800, () => 13.5, () => 168)
    const a = analyzeSession(base({ session: coreFrom(s, 'running', '2026-03-12'), series: s, footballDates: ['2026-03-11'] }))
    expect(a.intensityClass).not.toBe('easy')
    expect(a.warnings.find((w) => w.code === 'football_proximity')!.message).toContain('dag na voetbal')
  })

  it('turns complaints into an alert and handles football', () => {
    const s = makeSeries(5400, (t) => (t % 60 < 15 ? 18 : 6), (t) => 140 + (t % 300) / 10)
    const a = analyzeSession(base({ session: coreFrom(s, 'football'), series: s,
      log: { feeling: 3, breathing: 2, inhalerBefore: true, complaint: 'stijve kuit', complaintLocation: 'kuit links', note: null } }))
    expect(a.intensityClass).toBe('football')
    expect(a.warnings[0].code).toBe('complaint')
    expect(a.bottomLine).toMatch(/^Voetbal 90 min, gem\. \d+ bpm – klacht gemeld$/)
  })

  it('labels cycling and walking', () => {
    const s = makeSeries(3600, () => 22, () => 125)
    const a = analyzeSession(base({ session: coreFrom(s, 'cycling') , series: s }))
    expect(a.intensityClass).toBe('other')
    expect(a.bottomLine).toMatch(/^Fietsen 60 min, gem\. 125 bpm – genoteerd$/)
  })

  it('works without heart-rate data', () => {
    const session = { sport: 'running' as const, startTime: '2026-03-10T07:00:00Z', localDate: '2026-03-10', durationS: 1800, distanceM: 5000, hrAvg: null, hrMax: null }
    const a = analyzeSession(base({ session, settings: { ...SETTINGS, zones: null, hrMax: null } }))
    expect(a.bottomLine).toBe('Rustige run 5,0 km – geen plan voor vandaag')
  })
})

describe('week', () => {
  const S = (o: Partial<WeekSessionInput>): WeekSessionInput => ({
    localDate: '2026-03-10', sport: 'running', durationS: 3000, distanceM: 8000, cardioLoad: null,
    intensityClass: 'easy', zoneSeconds: [2400, 600, 0, 0, 0], warnings: [], complaint: null, ...o,
  })
  it('finds the ISO week start', () => {
    expect(weekStart('2026-03-15')).toBe('2026-03-09') // Sunday → Monday before
    expect(weekStart('2026-03-09')).toBe('2026-03-09')
  })
  it('summarises volume, football and 80/20', () => {
    const w = summarizeWeek('2026-03-09', [
      S({}), S({ localDate: '2026-03-12', distanceM: 6000 }),
      S({ localDate: '2026-03-14', sport: 'football', distanceM: null, durationS: 5400, cardioLoad: 120, zoneSeconds: null, intensityClass: 'football' }),
      S({ localDate: '2026-03-16' }), // next week
    ])
    expect(w.runCount).toBe(2)
    expect(w.runKm).toBe(14)
    expect(w.footballCount).toBe(1)
    expect(w.footballLoad).toBe(120)
    expect(w.lowShare).toBeCloseTo(6000 / 11400, 3)
  })
  it('signals low 80/20 share over 4 weeks', () => {
    const hard = S({ zoneSeconds: [600, 600, 1800, 0, 0] })
    expect(lowShareSignal([hard], '2026-03-09', 0.75)!.message).toContain('40 %')
    expect(lowShareSignal([S({})], '2026-03-09', 0.75)).toBeNull()
  })
  it('guards that only one variable changes', () => {
    const prev = [plan({ type: 'easy', distanceM: 6000 }), plan({ type: 'easy', distanceM: 6000 }), plan({ type: 'long', distanceM: 9000 })]
    const oneChange = [plan({ type: 'easy', distanceM: 6000 }), plan({ type: 'easy', distanceM: 6000 }), plan({ type: 'long', distanceM: 10000 })]
    expect(changedDimensions(planShape(prev), planShape(oneChange))).toEqual(['long_run'])
    expect(oneVariableGuard(prev, oneChange, 'lange duurloop +1 km')).toBeNull()
    const twoChanges = [...oneChange, plan({ type: 'interval', distanceM: 6000 })]
    const w = oneVariableGuard(prev, twoChanges, null)!
    expect(w.message).toMatch(/^Deze week veranderen 3 dingen/)
  })
  it('flags planned hard sessions next to football', () => {
    const w = plannedFootballConflicts([plan({ date: '2026-03-12', type: 'interval' })], ['2026-03-11'])
    expect(w).toHaveLength(1)
  })
})

describe('recovery', () => {
  it('maps Nightly Recharge to a traffic light', () => {
    expect(recoveryStatus({ nightlyRechargeStatus: 5, ansChargeStatus: 3, sleepScore: 80, sleepDurationS: 28000 })!.status).toBe('green')
    expect(recoveryStatus({ nightlyRechargeStatus: 3, ansChargeStatus: 3, sleepScore: 80, sleepDurationS: 28000 })!.status).toBe('orange')
    expect(recoveryStatus({ nightlyRechargeStatus: 2, ansChargeStatus: 3, sleepScore: 80, sleepDurationS: 28000 })!.status).toBe('red')
    expect(recoveryStatus({ nightlyRechargeStatus: null, ansChargeStatus: null, sleepScore: null, sleepDurationS: null })).toBeNull()
  })
  it('advises to replace intensive sessions when red', () => {
    expect(recoveryAdvice('red', 'interval')).toContain('vervang')
    expect(recoveryAdvice('red', 'easy')).toBeNull()
    expect(recoveryAdvice('green', 'interval')).toBeNull()
  })
})

describe('goals and shoes', () => {
  it('predicts with Riegel, preferring races', () => {
    expect(Math.round(riegel(1500, 5000, 10000))).toBe(3127)
    const p = predictFinish(10000, [
      { id: 'a', localDate: '2026-03-01', distanceM: 8000, durationS: 2700, intensityClass: 'easy' },
      { id: 'b', localDate: '2026-03-05', distanceM: 5000, durationS: 1380, intensityClass: 'race' },
      { id: 'c', localDate: '2026-03-06', distanceM: 6000, durationS: 1500, intensityClass: 'interval' },
    ])!
    expect(p.basedOn.id).toBe('b')
    expect(p.quality).toBe('goed')
  })
  it('warns at 80 % and 100 % of shoe life', () => {
    expect(shoeStatus({ name: 'Testschoen', startKm: 0, maxKm: 700, loggedKm: 500 }, [80, 100]).level).toBe('ok')
    expect(shoeStatus({ name: 'Testschoen', startKm: 100, maxKm: 700, loggedKm: 480 }, [80, 100]).level).toBe('warn')
    expect(shoeStatus({ name: 'Testschoen', startKm: 0, maxKm: 700, loggedKm: 710 }, [80, 100]).message).toContain('nieuwe schoenen')
  })
})
