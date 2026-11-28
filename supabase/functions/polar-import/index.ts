// Historical import from the Polar Flow account export. The browser parses the
// zip (core/polarExport.ts) and sends compact, already-mapped sessions here in
// small batches; this function validates, dedupes and stores them.
//   POST { sessions: MappedExercise[] }  (user JWT) → { results: [{ id, status }] }
import { handle, HttpError, json, requireUser } from '../_shared/server.ts'
import { storeExercise } from '../_shared/ingest.ts'
import type { MappedExercise } from '../_shared/core/polar.ts'
import '../_shared/hooks.ts'

const MAX_BATCH = 10
const MAX_POINTS = 20_000
const SPORTS = new Set(['running', 'football', 'cycling', 'walking', 'other'])

// deno-lint-ignore no-explicit-any
function validate(m: any): m is MappedExercise {
  const isNum = (v: unknown) => v == null || (typeof v === 'number' && Number.isFinite(v))
  const arr = (v: unknown) => v == null || (Array.isArray(v) && v.length <= MAX_POINTS && v.every((x) => x == null || typeof x === 'number'))
  return m && typeof m.polarId === 'string' && m.polarId.startsWith('export:') && m.polarId.length < 200
    && SPORTS.has(m.sport) && !Number.isNaN(Date.parse(m.startTime)) && /^\d{4}-\d{2}-\d{2}$/.test(m.localDate)
    && typeof m.durationS === 'number' && m.durationS > 0 && m.durationS < 86_400
    && [m.distanceM, m.hrAvg, m.hrMax, m.paceSPerKm, m.ascentM, m.descentM, m.calories, m.cardioLoad, m.utcOffsetMin].every(isNum)
    && (m.series == null || (typeof m.series.intervalS === 'number' && arr(m.series.tS) && arr(m.series.hr)
      && arr(m.series.speedKmh) && arr(m.series.distanceM) && arr(m.series.altitudeM)))
    && (m.laps == null || (Array.isArray(m.laps) && m.laps.length <= 500))
}

Deno.serve(handle(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
  const userId = await requireUser(req)
  const body = await req.json().catch(() => null)
  const sessions = body?.sessions
  if (!Array.isArray(sessions) || sessions.length === 0 || sessions.length > MAX_BATCH) throw new HttpError(400, 'Ongeldige import.')
  const results = []
  for (const s of sessions) {
    if (!validate(s)) { results.push({ id: s?.polarId ?? null, status: 'ongeldig' }); continue }
    s.hrSource = ['chest', 'wrist', 'unknown'].includes(s.hrSource) ? s.hrSource : 'unknown'
    try {
      const r = await storeExercise(userId, s, 'polar_import')
      results.push({ id: s.polarId, status: r == null ? 'al aanwezig' : r.isNew ? 'toegevoegd' : 'bijgewerkt' })
    } catch (e) {
      console.error('import', e)
      results.push({ id: s.polarId, status: 'fout' })
    }
  }
  return json({ results })
}))
