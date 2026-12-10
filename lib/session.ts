const COOKIE_NAME = 'md_session'
const SESSION_MS = 14 * 24 * 60 * 60 * 1000

export { COOKIE_NAME, SESSION_MS }

export function getSessionSecret(): string {
  return (
    process.env.MATEDRIVE_SECRET ||
    process.env.DASHBOARD_SECRET ||
    process.env.MATEDRIVE_PASSWORD ||
    process.env.DASHBOARD_PASSWORD ||
    ''
  )
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function textToBase64Url(value: string): string {
  return bytesToBase64Url(new TextEncoder().encode(value))
}

function base64UrlToText(value: string): string {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

async function hmac(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))
  return bytesToBase64Url(new Uint8Array(signature))
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let mismatch = 0
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return mismatch === 0
}

export async function signSession(secret: string, now = Date.now()): Promise<string> {
  const payload = textToBase64Url(JSON.stringify({ exp: now + SESSION_MS }))
  const signature = await hmac(secret, payload)
  return `${payload}.${signature}`
}

export async function readSession(token: string | undefined, secret: string): Promise<{ exp: number } | null> {
  if (!token || !secret) return null
  const [payload, signature] = token.split('.')
  if (!payload || !signature) return null
  const expected = await hmac(secret, payload)
  if (!safeEqual(expected, signature)) return null
  try {
    const data = JSON.parse(base64UrlToText(payload)) as { exp?: number }
    if (typeof data.exp !== 'number' || data.exp < Date.now()) return null
    return { exp: data.exp }
  } catch {
    return null
  }
}
