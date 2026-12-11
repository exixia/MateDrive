import { NextResponse } from 'next/server'
import { getSetupState } from '@/lib/app-config'
import { ensureInitialPassword, getSessionVersion, getSetting } from '@/lib/settings'
import { MAX_PASSWORD_LENGTH, verifyPasswordAsync } from '@/lib/passwords'
import { COOKIE_NAME, SESSION_MS, getSessionSecret, signSession } from '@/lib/session'

const attempts = new Map<string, { count: number; resetAt: number }>()
const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 8
const MAX_ATTEMPTS_KEYS = 2048
const GLOBAL_MAX_ATTEMPTS = 120
let globalWindow = { count: 0, resetAt: 0 }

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
  if (attempts.size >= 256) {
    attempts.forEach((entry, key) => {
      if (entry.resetAt < now) attempts.delete(key)
    })
  }
  while (attempts.size >= MAX_ATTEMPTS_KEYS) {
    const oldest = attempts.keys().next().value
    if (oldest === undefined) break
    attempts.delete(oldest)
  }
}

function limited(key: string): boolean {
  const now = Date.now()
  if (globalWindow.resetAt < now) {
    globalWindow = { count: 1, resetAt: now + WINDOW_MS }
  } else {
    globalWindow.count += 1
    if (globalWindow.count > GLOBAL_MAX_ATTEMPTS) return true
  }

  pruneAttempts(now)
  const current = attempts.get(key)
  if (!current || current.resetAt < now) {
    attempts.delete(key)
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return false
  }
  current.count += 1
  return current.count > MAX_ATTEMPTS
}

export async function POST(request: Request) {
  const key = clientKey(request)
  if (limited(key)) {
    return NextResponse.json(
      { error: '尝试次数过多，请稍后再试', errorCode: 'RATE_LIMITED' },
      { status: 429 }
    )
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

  if (password.length > MAX_PASSWORD_LENGTH) {
    return NextResponse.json(
      { error: '密码长度超出限制', errorCode: 'PASSWORD_TOO_LONG' },
      { status: 400 }
    )
  }

  const configured = await ensureInitialPassword()
  const stored = await getSetting('password_hash')
  if (!configured || !stored) {
    return NextResponse.json({ error: '尚未配置登录密码' }, { status: 503 })
  }

  if (!(await verifyPasswordAsync(password, stored))) {
    return NextResponse.json(
      { error: '密码不正确', errorCode: 'INVALID_PASSWORD' },
      { status: 401 }
    )
  }

  const secret = getSessionSecret()
  if (!secret) {
    return NextResponse.json({ error: '尚未配置会话密钥' }, { status: 503 })
  }

  const sessionVersion = await getSessionVersion().catch(() => null)
  const setup = getSetupState()
  const setupStep = setup.mustChangePassword ? 'password' : !setup.dbConfigured ? 'db' : null
  attempts.delete(key)
  const response = NextResponse.json({ ok: true, setupStep })
  const forwarded = request.headers.get('x-forwarded-proto')
  const secure = forwarded ? forwarded.split(',')[0].trim() === 'https' : new URL(request.url).protocol === 'https:'
  response.cookies.set({
    name: COOKIE_NAME,
    value: await signSession(secret, Date.now(), sessionVersion ?? undefined),
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_MS / 1000,
  })
  return response
}
