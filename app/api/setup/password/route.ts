import { NextResponse } from 'next/server'
import {
  DEFAULT_INITIAL_PASSWORD,
  getResolvedDbConfig,
  getSetupState,
  readLocalConfigFile,
  saveLocalPassword,
} from '@/lib/app-config'
import { isDemoRequest } from '@/lib/demo-mode'
import { MAX_PASSWORD_LENGTH } from '@/lib/passwords'
import { COOKIE_NAME } from '@/lib/session'
import { setSetting } from '@/lib/settings'

export async function POST(request: Request) {
  if (isDemoRequest(request)) {
    return NextResponse.json(
      { error: '演示模式禁止修改密码', code: 'DEMO_READ_ONLY' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  const setup = getSetupState()
  if (!setup.mustChangePassword) {
    return NextResponse.json(
      { error: '初始密码已修改，请在设置页变更密码' },
      { status: 400 }
    )
  }

  const body = await request.json().catch(() => null)
  const next = typeof body?.password === 'string' ? body.password : ''

  if (next.length < 6) {
    return NextResponse.json({ error: '新密码至少需要 6 位' }, { status: 400 })
  }
  if (next.length > MAX_PASSWORD_LENGTH) {
    return NextResponse.json({ error: '密码长度超出限制' }, { status: 400 })
  }
  if (next === DEFAULT_INITIAL_PASSWORD) {
    return NextResponse.json(
      { error: `新密码不能与初始密码 ${DEFAULT_INITIAL_PASSWORD} 相同` },
      { status: 400 }
    )
  }

  try {
    const { sessionVersion } = await saveLocalPassword(next, {
      clearMustChange: true,
      rotateSession: true,
    })

    if (getResolvedDbConfig()) {
      const updated = readLocalConfigFile()
      if (updated?.passwordHash) {
        await setSetting('password_hash', updated.passwordHash).catch(() => undefined)
      }
      if (sessionVersion) {
        await setSetting('session_version', sessionVersion).catch(() => undefined)
      }
    }

    const response = NextResponse.json({ ok: true, reloginRequired: true })
    const forwarded = request.headers.get('x-forwarded-proto')
    const secure = forwarded
      ? forwarded.split(',')[0].trim() === 'https'
      : new URL(request.url).protocol === 'https:'
    response.cookies.set({
      name: COOKIE_NAME,
      value: '',
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: 0,
    })
    return response
  } catch (error: any) {
    console.error('初始化修改密码失败:', error)
    return NextResponse.json(
      { error: error?.message || '保存新密码失败' },
      { status: 500 }
    )
  }
}
