// Small authenticated actions for the app.
//   POST { action: "recompute", ids: string[] }  (≤ 25) → recompute metrics after a log/plan/settings change
import { admin, handle, HttpError, json, requireUser } from '../_shared/server.ts'
import { recomputeMetrics } from '../_shared/ingest.ts'
import '../_shared/hooks.ts'

Deno.serve(handle(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
  const userId = await requireUser(req)
  const body = await req.json().catch(() => ({}))
  if (body.action === 'recompute') {
    const ids: unknown = body.ids
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 25 || !ids.every((i) => typeof i === 'string')) {
      throw new HttpError(400, 'Ongeldige aanvraag.')
    }
    // only the caller's own sessions
    const { data, error } = await admin.from('sessions').select('id').eq('user_id', userId).in('id', ids)
    if (error) throw error
    const out: Record<string, string> = {}
    for (const { id } of data) out[id] = (await recomputeMetrics(userId, id)).bottomLine
    return json({ updated: Object.keys(out).length, bottomLines: out })
  }
  throw new HttpError(400, 'onbekende actie')
}))
