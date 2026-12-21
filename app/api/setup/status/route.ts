import { NextResponse } from 'next/server'
import {
  getLocalAmapConfig,
  getLocalPreferencesConfig,
  getPublicDbConfigInfo,
  getSetupState,
} from '@/lib/app-config'
import { isDemoRequest } from '@/lib/demo-mode'
import { resolveEffectiveMapProvider } from '@/lib/preferences-server'
import { getSetting } from '@/lib/settings'

function mask(value: string | null): string | null {
  if (!value) return null
  if (value.length <= 8) return '已配置'
  return `${value.slice(0, 4)}••••${value.slice(-4)}`
}

export async function GET(request: Request) {
  if (isDemoRequest(request)) {
    return NextResponse.json(
      { error: '演示模式禁止读取初始化配置', code: 'DEMO_READ_ONLY' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  try {
    const setup = getSetupState()
    const db = getPublicDbConfigInfo()
    const localAmap = getLocalAmapConfig()
    const jsKey = localAmap.jsKey ?? (setup.dbConfigured ? await getSetting('amap_js_key').catch(() => null) : null)
    const security =
      localAmap.securityEncrypted ??
      (setup.dbConfigured ? await getSetting('amap_security').catch(() => null) : null)
    const webKey =
      localAmap.webKeyEncrypted ??
      (setup.dbConfigured ? await getSetting('amap_web_key').catch(() => null) : null)

    const storedPrefs = getLocalPreferencesConfig()
    const mapProvider = await resolveEffectiveMapProvider(storedPrefs)

    return NextResponse.json({
      mustChangePassword: setup.mustChangePassword,
      dbConfigured: setup.dbConfigured,
      usingEnvDb: setup.usingEnvDb,
      db,
      mapProvider,
      amap: {
        jsKeyMask: mask(jsKey),
        securityConfigured: Boolean(security),
        webConfigured: Boolean(webKey),
      },
    })
  } catch (error) {
    console.error('读取初始化状态失败:', error)
    return NextResponse.json({ error: '读取初始化状态失败' }, { status: 500 })
  }
}
