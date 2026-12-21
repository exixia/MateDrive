import { NextResponse } from 'next/server'
import { getResolvedDbConfig } from '@/lib/app-config'
import { testDbConnection } from '@/lib/database'
import { isDemoRequest } from '@/lib/demo-mode'

const testAttempts = new Map<string, { count: number; resetAt: number }>()
const WINDOW_MS = 5 * 60 * 1000
const MAX_TESTS = 20

function clientKey(request: Request): string {
  const pick = (v: string | null) => v?.split(',')[0]?.trim() || null
  return (
    pick(request.headers.get('cf-connecting-ip')) ||
    pick(request.headers.get('x-real-ip')) ||
    pick(request.headers.get('x-forwarded-for')) ||
    'local'
  )
}

function isRateLimited(key: string): boolean {
  const now = Date.now()
  if (testAttempts.size > 256) {
    testAttempts.forEach((entry, k) => {
      if (entry.resetAt < now) testAttempts.delete(k)
    })
  }
  const cur = testAttempts.get(key)
  if (!cur || cur.resetAt < now) {
    testAttempts.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return false
  }
  cur.count += 1
  return cur.count > MAX_TESTS
}

export async function POST(request: Request) {
  if (isDemoRequest(request)) {
    return NextResponse.json(
      { ok: false, error: '演示模式禁止测试外部数据库连接', code: 'DEMO_READ_ONLY' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  if (isRateLimited(clientKey(request))) {
    return NextResponse.json({ ok: false, error: '测试过于频繁，请稍后再试' }, { status: 429 })
  }

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: '参数无效' }, { status: 400 })
  }

  const host = typeof body.host === 'string' ? body.host.trim() : ''
  const port = Number(body.port ?? 5432)
  const database = typeof body.database === 'string' ? body.database.trim() : ''
  const user = typeof body.user === 'string' ? body.user.trim() : ''
  const keepExistingPassword = Boolean(body.keepExistingPassword)
  const rawPassword = typeof body.password === 'string' ? body.password : ''

  if (!host || host.length > 253 || /\s/.test(host)) {
    return NextResponse.json({ ok: false, error: '请输入有效的数据库主机地址' }, { status: 400 })
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return NextResponse.json({ ok: false, error: '端口号应在 1–65535 之间' }, { status: 400 })
  }
  if (!database || database.length > 128) {
    return NextResponse.json({ ok: false, error: '请输入数据库名' }, { status: 400 })
  }
  if (!user || user.length > 128) {
    return NextResponse.json({ ok: false, error: '请输入数据库用户名' }, { status: 400 })
  }

  const existing = keepExistingPassword && !rawPassword ? getResolvedDbConfig() : null
  const password = rawPassword || existing?.password || ''

  const result = await testDbConnection({ host, port, database, user, password })
  if (!result.ok) {
    return NextResponse.json(result, { status: 400 })
  }
  return NextResponse.json(result)
}
