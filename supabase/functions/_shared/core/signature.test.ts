import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { hmacSha256Hex, verifyPolarSignature } from './signature.ts'

describe('Polar webhook signature', () => {
  const key = 'test-key-not-real'
  const body = '{"event":"EXERCISE","user_id":1,"entity_id":"abc"}'
  it('matches an independent HMAC implementation', async () => {
    expect(await hmacSha256Hex(key, body)).toBe(createHmac('sha256', key).update(body).digest('hex'))
  })
  it('accepts valid and rejects tampered payloads', async () => {
    const sig = createHmac('sha256', key).update(body).digest('hex')
    expect(await verifyPolarSignature(key, body, sig)).toBe(true)
    expect(await verifyPolarSignature(key, body, sig.toUpperCase())).toBe(true)
    expect(await verifyPolarSignature(key, body.replace('abc', 'xyz'), sig)).toBe(false)
    expect(await verifyPolarSignature('other', body, sig)).toBe(false)
    expect(await verifyPolarSignature(key, body, null)).toBe(false)
    expect(await verifyPolarSignature('', body, sig)).toBe(false)
  })
})
