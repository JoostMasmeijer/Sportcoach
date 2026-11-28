// Web Push subscription management (works on iPhone only when the app is on the home screen).
import { supabase } from './supabase'
import { BASE } from './base'

const KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

function keyBytes(b64: string): Uint8Array {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

export type PushState = 'unsupported' | 'needs-homescreen' | 'denied' | 'off' | 'on'

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
}

export async function pushState(): Promise<PushState> {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  if (ios && !isStandalone()) return 'needs-homescreen'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !KEY) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration(BASE)
  const sub = await reg?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

export async function enablePush(): Promise<void> {
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Je hebt meldingen niet toegestaan. Dat kun je wijzigen in Instellingen → Meldingen → Coach.')
  const reg = (await navigator.serviceWorker.getRegistration(BASE)) ?? (await navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE }))
  await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(KEY!) as unknown as BufferSource }))
  const j = sub.toJSON()
  const { data: s } = await supabase.auth.getSession()
  const { error } = await supabase.from('push_subscriptions').upsert({
    user_id: s.session!.user.id, endpoint: j.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth, user_agent: navigator.userAgent.slice(0, 200),
  }, { onConflict: 'endpoint' })
  if (error) throw new Error('Opslaan van de meldingen lukte niet.')
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration(BASE)
  const sub = await reg?.pushManager.getSubscription()
  if (sub) {
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
    await sub.unsubscribe()
  }
}

export async function sendTestPush(): Promise<number> {
  const { data, error } = await supabase.functions.invoke('push', { body: { action: 'test' } })
  if (error) throw new Error('Testmelding versturen lukte niet.')
  return data.sent as number
}
