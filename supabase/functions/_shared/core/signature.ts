// HMAC-SHA256 as used by Polar webhooks (hex digest of the raw body).
// Web Crypto only, so it runs in Deno, browsers and Node.

export async function hmacSha256Hex(key: string, body: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body)))
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a)
  const eb = new TextEncoder().encode(b)
  if (ea.length !== eb.length) return false
  let diff = 0
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i]
  return diff === 0
}

export async function verifyPolarSignature(key: string, body: string, header: string | null): Promise<boolean> {
  if (!key || !header) return false
  return timingSafeEqual(await hmacSha256Hex(key, body), header.trim().toLowerCase())
}
