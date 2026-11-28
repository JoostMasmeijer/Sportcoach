// Guard for the public repo: no secrets or personal identifiers in tracked files.
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const PATTERNS: [string, RegExp][] = [
  ['Supabase secret key', /sb_secret_[A-Za-z0-9_-]{10,}/],
  ['Supabase access token', /sbp_[0-9a-f]{20,}/],
  ['JWT', /eyJhbGciOi[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['private JWK', /"d"\s*:\s*"[A-Za-z0-9_-]{20,}"/],
  ['e-mail address', /[A-Za-z0-9._%+-]+@(gmail|hotmail|outlook|icloud|live|ziggo|kpnmail)\.[a-z]{2,}/i],
  ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
]

describe('repository hygiene', () => {
  it('contains no secrets or personal identifiers', () => {
    const files = execSync('git ls-files -co --exclude-standard', { encoding: 'utf8' }).split('\n')
      .filter((f) => f && !f.startsWith('node_modules/') && !/\.(png|ico|zip)$/.test(f) && f !== 'tests/no-secrets.test.ts' && f !== 'package-lock.json')
    const hits: string[] = []
    for (const f of files) {
      let text = ''
      try { text = readFileSync(f, 'utf8') } catch { continue }
      for (const [name, re] of PATTERNS) if (re.test(text)) hits.push(`${f}: ${name}`)
    }
    expect(hits).toEqual([])
  })
})
