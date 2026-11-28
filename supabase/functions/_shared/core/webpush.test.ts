import { createECDH, createVerify, randomBytes, createPublicKey } from 'node:crypto'
import { describe, expect, it } from 'vitest'
// Independent reference implementation of RFC 8188/8291 decryption
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore no types
import ece from 'http_ece'
import { b64url, encryptPayload, fromB64url, generateVapidKeys, vapidHeader } from './webpush.ts'

describe('web push', () => {
  it('encrypts so that a standard implementation can decrypt', async () => {
    const ua = createECDH('prime256v1'); ua.generateKeys()
    const auth = randomBytes(16)
    const body = await encryptPayload(new TextEncoder().encode('{"title":"Coach","body":"Test"}'), b64url(ua.getPublicKey()), b64url(auth))
    const plain = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ua, authSecret: auth })
    expect(plain.toString()).toBe('{"title":"Coach","body":"Test"}')
  })

  it('creates a valid VAPID ES256 token', async () => {
    const { publicKey, privateJwk } = await generateVapidKeys()
    expect(fromB64url(publicKey).length).toBe(65)
    const h = await vapidHeader('https://web.push.apple.com/abc', publicKey, privateJwk, 'https://example.test')
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!
    const claims = JSON.parse(Buffer.from(fromB64url(m[2])).toString())
    expect(claims.aud).toBe('https://web.push.apple.com')
    expect(claims.sub).toBe('https://example.test')
    // verify signature with Node using the public JWK
    const pub = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: privateJwk.x, y: privateJwk.y }, format: 'jwk' })
    const ok = createVerify('SHA256').update(`${m[1]}.${m[2]}`).verify({ key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(fromB64url(m[3])))
    expect(ok).toBe(true)
  })
})
