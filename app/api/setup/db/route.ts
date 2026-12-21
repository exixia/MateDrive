import { NextResponse } from 'next/server'
import { clearAmapMemoryCaches } from '@/lib/amap'
import {
  getResolvedDbConfig,
  saveLocalAmapConfig,
  saveLocalDbConfig,
  saveLocalPreferencesConfig,
} from '@/lib/app-config'
import { ensureMateDriveTables, resetPool, testDbConnection } from '@/lib/database'
import { isDemoRequest } from '@/lib/demo-mode'
import { ensureSettingsTable, resetSettingsTableState } from '@/lib/settings'

export async function POST(request: Request) {
  if (isDemoRequest(request)) {
    return NextResponse.json(
      { error: '演示模式禁止修改数据库配置', code: 'DEMO_READ_ONLY' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: '参数无效' }, { status: 400 })
  }

  const db = (body as { db?: Record<string, unknown> }).db
  if (!db || typeof db !== 'object') {
    return NextResponse.json({ error: '缺少数据库连接参数' }, { status: 400 })
  }

  const host = typeof db.host === 'string' ? db.host.trim() : ''
  const port = Number(db.port ?? 5432)
  const database = typeof db.database === 'string' ? db.database.trim() : ''
  const user = typeof db.user === 'string' ? db.user.trim() : ''
  const keepExistingPassword = Boolean(db.keepExistingPassword)
  const rawPassword = typeof db.password === 'string' ? db.password : ''

  if (!host || host.length > 253 || /\s/.test(host)) {
    return NextResponse.json({ error: '请输入有效的数据库主机地址' }, { status: 400 })
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return NextResponse.json({ error: '端口号应在 1–65535 之间' }, { status: 400 })
  }
  if (!database || database.length > 128) {
    return NextResponse.json({ error: '请输入数据库名' }, { status: 400 })
  }
  if (!user || user.length > 128) {
    return NextResponse.json({ error: '请输入数据库用户名' }, { status: 400 })
  }

  const existing = keepExistingPassword && !rawPassword ? getResolvedDbConfig() : null
  const password = rawPassword || existing?.password || ''

  // 保存前强制校验数据库连通性与 cars 表存在，防止误保存不可用配置
  const testResult = await testDbConnection({ host, port, database, user, password })
  if (!testResult.ok) {
    return NextResponse.json({ error: testResult.error }, { status: 400 })
  }

  try {
    saveLocalDbConfig({
      host,
      port,
      database,
      user,
      password,
      keepExistingPassword,
    })

    const mapProvider = (body as { mapProvider?: unknown }).mapProvider
    if (mapProvider === 'osm' || mapProvider === 'amap') {
      saveLocalPreferencesConfig({ mapProvider })
    } else {
      saveLocalPreferencesConfig({ mapProvider: 'osm' })
    }

    const amap = (body as { amap?: Record<string, unknown> }).amap
    if (amap && typeof amap === 'object') {
      const jsKey = typeof amap.jsKey === 'string' ? amap.jsKey.trim() : ''
      const security = typeof amap.security === 'string' ? amap.security.trim() : ''
      const webKey = typeof amap.webKey === 'string' ? amap.webKey.trim() : ''
      if (jsKey || security || webKey) {
        saveLocalAmapConfig({ jsKey, security, webKey })
        clearAmapMemoryCaches()
      }
    }

    await resetPool()
    resetSettingsTableState()
    await Promise.all([
      ensureMateDriveTables().catch(() => undefined),
      ensureSettingsTable().catch(() => undefined),
    ])

    return NextResponse.json({ ok: true, carCount: testResult.carCount })
  } catch (error: any) {
    console.error('保存初始化数据库配置失败:', error)
    return NextResponse.json(
      { error: error?.message || '保存配置失败' },
      { status: 500 }
    )
  }
}
