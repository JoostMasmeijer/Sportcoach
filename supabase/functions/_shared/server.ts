// Deno-side helpers shared by all Edge Functions.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

export const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!

function firstKey(jsonVar: string, legacyVar: string): string {
  const raw = Deno.env.get(jsonVar)
  if (raw) {
    try {
      const keys = JSON.parse(raw) as Record<string, string>
      if (keys.default) return keys.default
      const any = Object.values(keys)[0]
      if (any) return any
    } catch { /* fall through */ }
  }
  return Deno.env.get(legacyVar) ?? ''
}

/** Secret (service-role) key: bypasses RLS. Server-side only. */
export const SECRET_KEY = firstKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')
export const PUBLISHABLE_KEY = firstKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY')

export const admin: SupabaseClient = createClient(SUPABASE_URL, SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

/** Public origin of the app, e.g. https://coach.example.nl (Supabase secret APP_URL). */
export const APP_URL = (Deno.env.get('APP_URL') ?? '').trim().replace(/\/$/, '')

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': APP_URL || '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Vary': 'Origin',
}

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders, ...extra },
  })
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

/** Verify the caller's Supabase session (Authorization: Bearer <jwt>) and return the user id. */
export async function requireUser(req: Request): Promise<string> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) throw new HttpError(401, 'Niet ingelogd')
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Niet ingelogd')
  return data.user.id
}

import { timingSafeEqual } from './core/signature.ts'

/** For server-to-server calls (pg_cron): the secret key on the apikey header. */
export function requireSecret(req: Request): void {
  const key = req.headers.get('apikey') ?? (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!SECRET_KEY || !key || !timingSafeEqual(key, SECRET_KEY)) throw new HttpError(401, 'unauthorized')
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
    try {
      return await fn(req)
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status)
      console.error(e)
      return json({ error: 'Er ging iets mis op de server.' }, 500)
    }
  }
}

/** Run work after the response (keeps webhook responses fast). */
export function background(p: Promise<unknown>): void {
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime
  if (rt?.waitUntil) rt.waitUntil(p)
  else p.catch((e) => console.error(e))
}
