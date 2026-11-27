// Polar OAuth: start linking, handle the callback, disconnect.
//   POST {action:"start"}       (user JWT) → { url } to open
//   GET  /polar-auth/callback   (from Polar) → stores token, registers user, redirects to the app
//   POST {action:"disconnect"}  (user JWT) → de-registers at Polar and deletes the token
//   POST {action:"sync"}        (user JWT) → manual sync now
import { admin, APP_URL, background, handle, HttpError, json, requireUser, SUPABASE_URL } from '../_shared/server.ts'
import * as polar from '../_shared/polar.ts'
import { ensureWebhook, syncUser } from '../_shared/ingest.ts'

const REDIRECT_URI = `${SUPABASE_URL}/functions/v1/polar-auth/callback`
const back = (status: string) => Response.redirect(`${APP_URL}/instellingen?polar=${encodeURIComponent(status)}`, 302)

async function token(userId: string) {
  const { data, error } = await admin.rpc('srv_get_polar_token', { p_user: userId })
  if (error) throw error
  return (data as { access_token: string; polar_user_id: number }[])[0] ?? null
}

Deno.serve(handle(async (req) => {
  const url = new URL(req.url)

  if (req.method === 'GET' && url.pathname.endsWith('/callback')) {
    const code = url.searchParams.get('code')
    const state = url.searchParams.get('state')
    if (url.searchParams.get('error') || !code || !state) return back('geweigerd')
    const { data: userId, error } = await admin.rpc('srv_consume_oauth_state', { p_state: state })
    if (error || !userId) return back('verlopen')
    try {
      const t = await polar.exchangeCode(code, REDIRECT_URI)
      await polar.registerUser(t.access_token, String(userId))
      const expires = t.expires_in ? new Date(Date.now() + t.expires_in * 1000).toISOString() : null
      const { error: e2 } = await admin.rpc('srv_save_polar_token', {
        p_user: userId, p_polar_user: t.x_user_id, p_token: t.access_token, p_expires: expires,
      })
      if (e2) throw e2
      await ensureWebhook()
      background(syncUser(String(userId), t.access_token).then((r) => admin.from('polar_link')
        .update({ last_sync_at: new Date().toISOString(), last_sync_status: `eerste sync: ${r.added} trainingen` }).eq('user_id', userId)))
      return back('gekoppeld')
    } catch (e) {
      console.error('polar callback', e)
      return back('mislukt')
    }
  }

  if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
  const userId = await requireUser(req)
  const { action } = await req.json().catch(() => ({}))

  if (action === 'start') {
    if (!polar.polarConfigured()) throw new HttpError(500, 'Polar-sleutels ontbreken in Supabase (POLAR_CLIENT_ID/SECRET).')
    const { data: state, error } = await admin.rpc('srv_create_oauth_state', { p_user: userId })
    if (error) throw error
    return json({ url: polar.authorizeUrl(state as string, REDIRECT_URI) })
  }

  if (action === 'disconnect') {
    const t = await token(userId)
    if (t) await polar.deleteUser(t.access_token, t.polar_user_id).catch((e) => console.error(e))
    const { error } = await admin.rpc('srv_delete_polar_token', { p_user: userId })
    if (error) throw error
    return json({ ok: true })
  }

  if (action === 'sync') {
    const t = await token(userId)
    if (!t) throw new HttpError(400, 'Polar is niet gekoppeld.')
    const r = await syncUser(userId, t.access_token)
    const status = `handmatig: ${r.added} nieuw, ${r.recoveryDays} dagen herstel`
    await admin.from('polar_link').update({ last_sync_at: new Date().toISOString(), last_sync_status: status }).eq('user_id', userId)
    return json({ ok: true, ...r })
  }

  throw new HttpError(400, 'onbekende actie')
}))
