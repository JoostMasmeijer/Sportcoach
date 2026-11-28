// Daily backup sync (called by pg_cron with the secret key). Catches missed
// webhooks, fetches recovery data and re-activates the webhook if Polar paused it.
import { admin, handle, json, requireSecret } from '../_shared/server.ts'
import { backfillWeather, ensureWebhook, syncDailySignals, syncUser } from '../_shared/ingest.ts'
import { addDays } from '../_shared/core/metrics.ts'
import { localDateTime } from '../_shared/core/weather.ts'
import '../_shared/hooks.ts'

Deno.serve(handle(async (req) => {
  requireSecret(req)
  const { data, error } = await admin.rpc('srv_get_polar_token', {})
  if (error) throw error
  const users = data as { user_id: string; access_token: string; expires_at: string | null }[]
  const results = []
  let webhook = 'niet gecontroleerd'
  if (users.length) webhook = await ensureWebhook().catch((e) => `fout: ${e.message}`)
  for (const u of users) {
    try {
      const r = await syncUser(u.user_id, u.access_token)
      await backfillWeather(u.user_id, 30).catch((e) => console.error('weather backfill', e))
      const today = localDateTime(new Date().toISOString(), 'Europe/Amsterdam').slice(0, 10)
      await syncDailySignals(u.user_id, u.access_token, addDays(today, -27), today).catch((e) => console.error('daily signals', e))
      const daysLeft = u.expires_at ? Math.floor((Date.parse(u.expires_at) - Date.now()) / 86_400_000) : null
      const status = `dagelijks: ${r.added} nieuw · webhook ${webhook}${daysLeft != null && daysLeft < 30 ? ` · koppeling verloopt over ${daysLeft} dagen` : ''}`
      await admin.from('polar_link').update({ last_sync_at: new Date().toISOString(), last_sync_status: status }).eq('user_id', u.user_id)
      results.push({ ok: true, ...r })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      await admin.from('polar_link').update({ last_sync_status: `fout: ${msg.slice(0, 200)}` }).eq('user_id', u.user_id)
      results.push({ ok: false })
    }
  }
  return json({ users: users.length, webhook, results })
}))
