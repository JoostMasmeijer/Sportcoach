// Runs the real migrations in an in-memory Postgres (PGlite) with a minimal
// stand-in for Supabase's auth schema, then checks Row Level Security.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'
let db: PGlite

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create schema extensions; create extension pgcrypto with schema extensions;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  insert into auth.users values ('${A}', 'a@example.test'), ('${B}', 'b@example.test');
`

async function as(user: string | null, sql: string, params: unknown[] = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`)
  try { return await db.query(sql, params) } finally { await db.exec('reset role') }
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(SUPABASE_STUB)
  const dir = 'supabase/migrations'
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(`${dir}/${f}`, 'utf8')
    if (/cron\.schedule|pg_net|vault\./.test(sql)) continue // needs pg_cron/pg_net/Vault (hosted Supabase only)
    await db.exec(sql)
  }
})

describe('database schema', () => {
  it('enables RLS on every public table', async () => {
    const r = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`)
    expect(r.rows).toEqual([])
  })

  it('isolates rows between users', async () => {
    await as(A, `insert into public.shoes (name) values ('Fictieve schoen A')`)
    await as(B, `insert into public.shoes (name) values ('Fictieve schoen B')`)
    const a = await as(A, 'select name from public.shoes')
    expect(a.rows).toEqual([{ name: 'Fictieve schoen A' }])
    const upd = await as(B, `update public.shoes set name = 'gehackt' where name = 'Fictieve schoen A' returning id`)
    expect(upd.rows).toEqual([])
  })

  it('refuses inserts for another user', async () => {
    await expect(as(A, `insert into public.coach_notes (user_id, type, text) values ('${B}', 'advies', 'x')`)).rejects.toThrow()
  })

  it('gives anon no access at all', async () => {
    await expect(as(null, 'select * from public.sessions')).rejects.toThrow()
  })

  it('keeps private schema unreachable for API roles', async () => {
    await expect(as(A, 'select * from private.polar_tokens')).rejects.toThrow()
  })

  it('lets the app read but not write polar_link', async () => {
    await expect(as(A, `insert into public.polar_link (polar_user_id) values (1)`)).rejects.toThrow()
  })

  it('keeps old coach profile versions', async () => {
    await as(A, `insert into public.coach_profile (markdown) values ('v1')`)
    await as(A, `update public.coach_profile set markdown = 'v2'`)
    const p = await as(A, 'select version, markdown from public.coach_profile')
    expect(p.rows).toEqual([{ version: 2, markdown: 'v2' }])
    const v = await as(A, 'select version, markdown from public.coach_profile_versions')
    expect(v.rows).toEqual([{ version: 1, markdown: 'v1' }])
    await expect(as(A, `delete from public.coach_profile_versions`)).rejects.toThrow()
  })

  it('keeps server-only functions away from the app', async () => {
    await expect(as(A, `select public.srv_get_secret('x')`)).rejects.toThrow()
    await expect(as(null, `select public.srv_create_oauth_state('${A}')`)).rejects.toThrow()
    await db.exec('set role service_role')
    const st = await db.query<{ s: string }>(`select public.srv_create_oauth_state('${A}') as s`)
    const u = await db.query<{ u: string }>(`select public.srv_consume_oauth_state($1) as u`, [st.rows[0].s])
    expect(u.rows[0].u).toBe(A)
    const again = await db.query<{ u: string | null }>(`select public.srv_consume_oauth_state($1) as u`, [st.rows[0].s])
    expect(again.rows[0].u).toBeNull() // single use
    await db.exec('reset role')
  })

  it('lets the service role (Edge Functions) read and write app tables', async () => {
    await db.exec('set role service_role')
    await db.query(`insert into public.polar_link (user_id, polar_user_id) values ('${B}', 42)`)
    const r = await db.query(`update public.polar_link set last_sync_status = 'ok' where user_id = '${B}' returning last_sync_status`)
    expect(r.rows).toEqual([{ last_sync_status: 'ok' }])
    await db.exec('reset role')
  })

  it('records coach edits of the profile as coach versions', async () => {
    await as(A, `select public.coach_update_profile('v3 door coach')`)
    const v = await as(A, `select version, saved_by from public.coach_profile_versions order by version`)
    expect(v.rows).toEqual([{ version: 1, saved_by: 'user' }, { version: 2, saved_by: 'coach' }])
    await expect(as(null, `select public.coach_update_profile('x')`)).rejects.toThrow()
  })

  it('only allows Monday as week start', async () => {
    await expect(as(A, `insert into public.week_plans (week_start) values ('2026-11-25')`)).rejects.toThrow()
    await as(A, `insert into public.week_plans (week_start) values ('2026-11-23')`)
  })
})
