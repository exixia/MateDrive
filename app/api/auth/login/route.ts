import { NextResponse } from 'next/server'
import { ensureInitialPassword, getSetting } from '@/lib/settings'
import { verifyPassword } from '@/lib/passwords'
import { COOKIE_NAME, SESSION_MS, getSessionSecret, signSession } from '@/lib/session'

const attempts = new Map<string, { count: number; resetAt: number }>()
const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 8

function firstHeaderIp(value: string | null): string | null {
  if (!value) return null
  const first = value.split(',')[0]?.trim()
  return first || null
}

function clientKey(request: Request): string {
  return (
    firstHeaderIp(request.headers.get('cf-connecting-ip')) ||
    firstHeaderIp(request.headers.get('x-real-ip')) ||
    firstHeaderIp(request.headers.get('x-forwarded-for')) ||
    'local'
  )
}

function pruneAttempts(now: number) {
  if (attempts.size < 256) return
  attempts.forEach((entry, key) => {
    if (entry.resetAt < now) attempts.delete(key)
  })
}

function limited(key: string): boolean {
  const now = Date.now()
  pruneAttempts(now)
  const current = attempts.get(key)
  if (!current || current.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return false
  }
  current.count += 1
  return current.count > MAX_ATTEMPTS
}

export async function POST(request: Request) {
  const key = clientKey(request)
  if (limited(key)) {
    return NextResponse.json({ error: '尝试次数过多，请稍后再试' }, { status: 429 })
  }

  let password = ''
  try {
    const body = await request.json()
    password = typeof body?.password === 'string' ? body.password : ''
  } catch {
    return NextResponse.json({ error: '密码不能为空' }, { status: 400 })
  }

  if (!password) {
    return NextResponse.json({ error: '密码不能为空' }, { status: 400 })
  }

  const configured = await ensureInitialPassword()
  const stored = await getSetting('password_hash')
  if (!configured || !stored) {
    return NextResponse.json({ error: '尚未配置登录密码' }, { status: 503 })
  }

  if (!verifyPassword(password, stored)) {
    return NextResponse.json({ error: '密码不正确' }, { status: 401 })
  }

  const secret = getSessionSecret()
  if (!secret) {
    return NextResponse.json({ error: '尚未配置会话密钥' }, { status: 503 })
  }

  attempts.delete(key)
  const response = NextResponse.json({ ok: true })
  const forwarded = request.headers.get('x-forwarded-proto')
  const secure = forwarded ? forwarded.split(',')[0].trim() === 'https' : new URL(request.url).protocol === 'https:'
  response.cookies.set({
    name: COOKIE_NAME,
    value: await signSession(secret),
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_MS / 1000,
  })
  return response
}
