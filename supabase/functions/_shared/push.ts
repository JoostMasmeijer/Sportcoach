// Sending Web Push messages to the user's devices.
import { admin, APP_URL } from './server.ts'
import { encryptPayload, vapidHeader } from './core/webpush.ts'

const PUBLIC = (Deno.env.get('VAPID_PUBLIC_KEY') ?? '').trim()
let PRIVATE: JsonWebKey | null = null
try { PRIVATE = JSON.parse(Deno.env.get('VAPID_PRIVATE_JWK') ?? 'null') } catch { PRIVATE = null }

export const pushConfigured = () => Boolean(PUBLIC && PRIVATE)
export const vapidPublicKey = () => PUBLIC

export interface PushMessage { title: string; body: string; url?: string; tag?: string }

/** Send to all of a user's subscriptions; removes subscriptions the push service says are gone. */
export async function sendToUser(userId: string, msg: PushMessage): Promise<number> {
  if (!pushConfigured()) return 0
  const { data: subs } = await admin.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId)
  let sent = 0
  for (const s of subs ?? []) {
    try {
      const body = await encryptPayload(new TextEncoder().encode(JSON.stringify(msg)), s.p256dh, s.auth)
      const res = await fetch(s.endpoint, {
        method: 'POST',
        headers: {
          Authorization: await vapidHeader(s.endpoint, PUBLIC, PRIVATE!, APP_URL || 'https://example.invalid'),
          'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal',
        },
        body,
      })
      if (res.status === 404 || res.status === 410) await admin.from('push_subscriptions').delete().eq('id', s.id)
      else if (res.ok) sent++
      else console.error('push', res.status, (await res.text()).slice(0, 200))
    } catch (e) { console.error('push', e) }
  }
  return sent
}

/** Once per (kind, ref). Returns false when it was already sent. */
export async function sendOnce(userId: string, kind: string, ref: string, msg: PushMessage): Promise<boolean> {
  const { error } = await admin.from('notifications_sent').insert({ user_id: userId, kind, ref })
  if (error) return false // unique violation → already sent
  await sendToUser(userId, msg)
  return true
}

export async function notifySession(userId: string, sessionId: string, bottomLine: string, _localDate: string) {
  await sendOnce(userId, 'session', sessionId, { title: 'Training binnen', body: `${bottomLine}. Tik om je sessielog in te vullen.`, url: `sessies/${sessionId}#log`, tag: `session-${sessionId}` })
}
