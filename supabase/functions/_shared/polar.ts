// Polar AccessLink v3 client (https://www.polar.com/accesslink-api/).
import { HttpError } from './server.ts'

const API = 'https://www.polaraccesslink.com'
const AUTHORIZE = 'https://flow.polar.com/oauth2/authorization'
const TOKEN = 'https://polarremote.com/v2/oauth2/token'

const CLIENT_ID = (Deno.env.get('POLAR_CLIENT_ID') ?? '').trim() // trim: pasted values often carry newlines
const CLIENT_SECRET = (Deno.env.get('POLAR_CLIENT_SECRET') ?? '').trim()
const basic = () => 'Basic ' + btoa(`${CLIENT_ID}:${CLIENT_SECRET}`)

export function polarConfigured() { return Boolean(CLIENT_ID && CLIENT_SECRET) }

export function authorizeUrl(state: string, redirectUri: string): string {
  const u = new URL(AUTHORIZE)
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('client_id', CLIENT_ID)
  u.searchParams.set('redirect_uri', redirectUri)
  u.searchParams.set('scope', 'accesslink.read_all')
  u.searchParams.set('state', state)
  return u.toString()
}

export async function exchangeCode(code: string, redirectUri: string) {
  const res = await fetch(TOKEN, {
    method: 'POST',
    headers: { Authorization: basic(), 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json;charset=UTF-8' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }),
  })
  if (!res.ok) throw new HttpError(502, `Polar token: ${res.status}`)
  return await res.json() as { access_token: string; token_type: string; expires_in: number; x_user_id: number }
}

async function call(path: string, auth: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(API + path, { ...init, headers: { Accept: 'application/json', Authorization: auth, ...(init.headers ?? {}) } })
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1) ** 2))
      continue
    }
    return res
  }
  throw new HttpError(503, `Polar ${path}: niet bereikbaar`)
}

const bearer = (t: string) => `Bearer ${t}`

async function getJson<T>(path: string, auth: string): Promise<T | null> {
  const res = await call(path, auth)
  if (res.status === 204 || res.status === 404) return null
  if (res.status === 403) throw new HttpError(403, 'Polar: toestemming ontbreekt (controleer je toestemmingen op account.polar.com)')
  if (!res.ok) throw new HttpError(502, `Polar ${path}: ${res.status}`)
  return await res.json() as T
}

// Users -----------------------------------------------------------------------
export async function registerUser(token: string, memberId: string): Promise<void> {
  const res = await call('/v3/users', bearer(token), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 'member-id': memberId }),
  })
  if (!res.ok && res.status !== 409) throw new HttpError(502, `Polar registratie: ${res.status}`) // 409 = already registered
}

export async function deleteUser(token: string, polarUserId: number): Promise<void> {
  const res = await call(`/v3/users/${polarUserId}`, bearer(token), { method: 'DELETE' })
  if (!res.ok && res.status !== 404) throw new HttpError(502, `Polar ontkoppelen: ${res.status}`)
}

// Exercises ------------------------------------------------------------------
// deno-lint-ignore no-explicit-any
type Json = any
export const listExercises = (token: string) => getJson<Json[]>('/v3/exercises', bearer(token)).then((r) => r ?? [])
export const getExercise = (token: string, id: string) =>
  getJson<Json>(`/v3/exercises/${encodeURIComponent(id)}?samples=true&zones=true`, bearer(token))

// Recovery ---------------------------------------------------------------------
export const listNightlyRecharge = (token: string) =>
  getJson<{ recharges: Json[] }>('/v3/users/nightly-recharge', bearer(token)).then((r) => r?.recharges ?? [])
export const getNightlyRecharge = (token: string, date: string) => getJson<Json>(`/v3/users/nightly-recharge/${date}`, bearer(token))
export const listSleep = (token: string) => getJson<{ nights: Json[] }>('/v3/users/sleep', bearer(token)).then((r) => r?.nights ?? [])
export const getSleep = (token: string, date: string) => getJson<Json>(`/v3/users/sleep/${date}`, bearer(token))

// Daily signals -----------------------------------------------------------------
export const listContinuousHr = (token: string, from: string, to: string) =>
  getJson<Json>(`/v3/users/continuous-heart-rate?from=${from}&to=${to}`, bearer(token)).then((r) => (Array.isArray(r) ? r : r?.heart_rates ?? r?.days ?? (r ? [r] : [])))
export const getContinuousHr = (token: string, date: string) => getJson<Json>(`/v3/users/continuous-heart-rate/${date}`, bearer(token))
export const listCardioLoad = (token: string) => getJson<Json[]>('/v3/users/cardio-load', bearer(token)).then((r) => r ?? [])
export const listActivities = (token: string, from: string, to: string) =>
  getJson<Json[]>(`/v3/users/activities?from=${from}&to=${to}`, bearer(token)).then((r) => r ?? [])
/** Elixir skin temperature (not every watch supports it); errors mean "not available". */
export const listSkinTemperature = (token: string, from: string, to: string) =>
  getJson<Json>(`/v3/users/biosensing/skintemperature?from=${from}&to=${to}`, bearer(token)).catch(() => null)

// Webhooks (client credentials) ---------------------------------------------------
export const WEBHOOK_EVENTS = ['EXERCISE', 'SLEEP', 'NIGHTLY_RECHARGE']

export async function getWebhook(): Promise<{ id: string; url: string; events: string[]; active: boolean } | null> {
  const r = await getJson<{ data: Json[] }>('/v3/webhooks', basic())
  return r?.data?.[0] ?? null
}

export async function createWebhook(url: string): Promise<{ id: string; signature_secret_key: string }> {
  const res = await call('/v3/webhooks', basic(), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ events: WEBHOOK_EVENTS, url }),
  })
  if (!res.ok) throw new HttpError(502, `Polar webhook aanmaken: ${res.status} ${await res.text()}`)
  return (await res.json()).data
}

export async function deleteWebhook(id: string): Promise<void> {
  await call(`/v3/webhooks/${id}`, basic(), { method: 'DELETE' })
}

export async function activateWebhook(): Promise<boolean> {
  const res = await call('/v3/webhooks/activate', basic(), { method: 'POST' })
  return res.ok
}
