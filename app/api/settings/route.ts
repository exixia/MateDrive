import { NextResponse } from 'next/server'
import { hashPassword, verifyPassword } from '@/lib/passwords'
import { encryptSecret, ensureInitialPassword, getSetting, setSetting } from '@/lib/settings'

function mask(value: string | null): string | null {
  if (!value) return null
  if (value.length <= 8) return '已配置'
  return `${value.slice(0, 4)}••••${value.slice(-4)}`
}

export async function GET() {
  await ensureInitialPassword()
  const [jsKey, security, webKey] = await Promise.all([
    getSetting('amap_js_key'),
    getSetting('amap_security'),
    getSetting('amap_web_key'),
  ])

  return NextResponse.json({
    amap: {
      jsKeyMask: mask(jsKey),
      securityConfigured: Boolean(security),
      webConfigured: Boolean(webKey),
    },
  })
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: '参数无效' }, { status: 400 })
  }
  try {
    return await updateSettings(body)
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || '保存失败' }, { status: 500 })
  }
}

async function updateSettings(body: any) {

  if (body.password) {
    const current = String(body.password.current || '')
    const next = String(body.password.next || '')
    if (next.length < 4) {
      return NextResponse.json({ error: '新密码至少 4 位' }, { status: 400 })
    }
    await ensureInitialPassword()
    const stored = await getSetting('password_hash')
    if (!stored || !verifyPassword(current, stored)) {
      return NextResponse.json({ error: '当前密码不正确' }, { status: 401 })
    }
    await setSetting('password_hash', hashPassword(next))
  }

  if (body.amap) {
    const amap = body.amap
    if (amap.clearJs) await setSetting('amap_js_key', '')
    if (typeof amap.jsKey === 'string' && amap.jsKey.trim()) {
      await setSetting('amap_js_key', amap.jsKey.trim())
    }
    if (amap.clearSecurity) await setSetting('amap_security', '')
    if (typeof amap.security === 'string' && amap.security.trim()) {
      await setSetting('amap_security', encryptSecret(amap.security.trim()))
    }
    if (amap.clearWeb) await setSetting('amap_web_key', '')
    if (typeof amap.webKey === 'string' && amap.webKey.trim()) {
      await setSetting('amap_web_key', encryptSecret(amap.webKey.trim()))
    }
  }

  return NextResponse.json({ ok: true })
}
