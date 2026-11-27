// Receives Polar AccessLink webhook deliveries. Every payload is verified with
// HMAC-SHA256 (header Polar-Webhook-Signature) before anything is done with it.
import { admin, background, json } from '../_shared/server.ts'
import { verifyPolarSignature } from '../_shared/core/signature.ts'
import * as polar from '../_shared/polar.ts'
import { ingestExercise, storeRecovery } from '../_shared/ingest.ts'
import '../_shared/hooks.ts'

let cachedSecret: string | null = null

async function signingKey(): Promise<string | null> {
  if (cachedSecret) return cachedSecret
  const { data } = await admin.rpc('srv_get_secret', { p_name: 'polar_webhook_secret' })
  cachedSecret = (data as string | null) ?? null
  return cachedSecret
}

// deno-lint-ignore no-explicit-any
async function process(logId: number, p: any) {
  let err: string | null = null
  try {
    const { data } = await admin.rpc('srv_get_polar_token', { p_polar_user: p.user_id })
    const t = (data as { user_id: string; access_token: string }[])[0]
    if (!t) throw new Error('unknown polar user')
    if (p.event === 'EXERCISE') {
      await ingestExercise(t.user_id, t.access_token, String(p.entity_id))
    } else if (p.event === 'NIGHTLY_RECHARGE' && p.date) {
      await storeRecovery(t.user_id, p.date, await polar.getNightlyRecharge(t.access_token, p.date), null)
    } else if (p.event === 'SLEEP' && p.date) {
      await storeRecovery(t.user_id, p.date, null, await polar.getSleep(t.access_token, p.date))
    }
    await admin.from('polar_link').update({ last_sync_at: new Date().toISOString(), last_sync_status: `webhook ${p.event}` }).eq('user_id', t.user_id)
  } catch (e) {
    err = String(e instanceof Error ? e.message : e).slice(0, 500)
    console.error('webhook processing', err)
  }
  await admin.rpc('srv_finish_webhook', { p_id: logId, p_error: err })
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok')
  const event = req.headers.get('Polar-Webhook-Event') ?? ''
  const body = await req.text()

  // Polar pings when the webhook is created — before we know the signing key. Nothing is processed.
  if (event === 'PING') return json({ ok: true })

  const key = await signingKey()
  if (!key || !(await verifyPolarSignature(key, body, req.headers.get('Polar-Webhook-Signature')))) {
    cachedSecret = null // key may have been rotated; re-read next time
    return json({ error: 'invalid signature' }, 401)
  }

  // deno-lint-ignore no-explicit-any
  let p: any
  try { p = JSON.parse(body) } catch { return json({ error: 'bad json' }, 400) }
  const { data: logId } = await admin.rpc('srv_log_webhook', {
    p_event: p.event ?? event, p_polar_user: p.user_id ?? null, p_entity: p.entity_id ?? p.date ?? null, p_payload: p,
  })
  background(process(logId as number, p))
  return json({ ok: true })
})
