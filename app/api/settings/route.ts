import { NextResponse } from 'next/server'
import { clearAmapMemoryCaches } from '@/lib/amap'
import {
  getPublicDbConfigInfo,
  getResolvedDbConfig,
  readLocalConfigFile,
  saveLocalAmapConfig,
  saveLocalDbConfig,
  saveLocalPassword,
  saveLocalPreferencesConfig,
} from '@/lib/app-config'
import { normalizeCarModelId } from '@/lib/car-models'
import { ensureMateDriveTables, resetPool, testDbConnection } from '@/lib/database'
import {
  DEMO_PREFS_COOKIE_NAME,
  isDemoRequest,
  isEnvDemoMode,
  resolveDemoLocaleFromRequest,
} from '@/lib/demo-mode'
import { isSupportedLocale, LOCALE_COOKIE_NAME, normalizeLocaleCode } from '@/lib/i18n/config'
import { MAX_PASSWORD_LENGTH, verifyPasswordAsync } from '@/lib/passwords'
import { getServerPreferencesSnapshot } from '@/lib/preferences-server'
import { serverCaches } from '@/lib/server-cache'
import { COOKIE_NAME, SESSION_MS, getSessionSecret, signSession } from '@/lib/session'
import {
  ensureInitialPassword,
  ensureSettingsTable,
  getJsonSetting,
  getSetting,
  resetSettingsTableState,
  setJsonSetting,
  setSetting,
} from '@/lib/settings'
import { getTariffRules, saveTariffRules, validateTariffRules } from '@/lib/tariff'

const pwAttempts = new Map<string, { count: number; resetAt: number }>()
const PW_WINDOW_MS = 15 * 60 * 1000
const PW_MAX_ATTEMPTS = 8

function pwClientKey(request: Request): string {
  const pick = (v: string | null) => v?.split(',')[0]?.trim() || null
  return (
    pick(request.headers.get('cf-connecting-ip')) ||
    pick(request.headers.get('x-real-ip')) ||
    pick(request.headers.get('x-forwarded-for')) ||
    'local'
  )
}

function isPwRateLimited(key: string): boolean {
  const now = Date.now()
  if (pwAttempts.size > 256) {
    pwAttempts.forEach((entry, k) => {
      if (entry.resetAt < now) pwAttempts.delete(k)
    })
  }
  const current = pwAttempts.get(key)
  if (!current || current.resetAt < now) {
    pwAttempts.set(key, { count: 1, resetAt: now + PW_WINDOW_MS })
    return false
  }
  current.count += 1
  return current.count > PW_MAX_ATTEMPTS
}

function mask(value: string | null): string | null {
  if (!value) return null
  if (value.length <= 8) return '已配置'
  return `${value.slice(0, 4)}••••${value.slice(-4)}`
}

export async function GET(request: Request) {
  if (isDemoRequest(request)) {
    const demoLocale = resolveDemoLocaleFromRequest(request)
    const prefSnapshot = await getServerPreferencesSnapshot()
    return NextResponse.json(
      {
        demoMode: { active: true, envForced: isEnvDemoMode() },
        db: { configured: false, source: 'none', host: '', port: 5432, database: 'teslamate', user: 'teslamate', hasPassword: false },
        amap: { jsKeyMask: null, securityConfigured: false, webConfigured: false },
        tariffRules: {
          '1': [
            {
              id: 'demo-valley',
              label: demoLocale === 'en' ? 'Off-Peak' : '谷时电价',
              start: '22:00',
              end: '08:00',
              price: demoLocale === 'en' ? 0.24 : 0.33,
            },
          ],
        },
        carModelOverrides: {},
        preferences: prefSnapshot.preferences,
        teslamateDefaults: prefSnapshot.teslamateDefaults,
        resolvedPreferences: prefSnapshot,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
          'X-MateDrive-Demo': '1',
        },
      }
    )
  }
  try {
    await ensureInitialPassword()
    const [jsKey, security, webKey, tariffRules, carModelOverrides, prefSnapshot] = await Promise.all([
      getSetting('amap_js_key'),
      getSetting('amap_security'),
      getSetting('amap_web_key'),
      getTariffRules(),
      getJsonSetting<Record<string, string>>('car_model_overrides', {}),
      getServerPreferencesSnapshot(),
    ])

    return NextResponse.json({
      demoMode: { active: false, envForced: false },
      db: getPublicDbConfigInfo(),
      amap: {
        jsKeyMask: mask(jsKey),
        securityConfigured: Boolean(security),
        webConfigured: Boolean(webKey),
      },
      tariffRules,
      carModelOverrides,
      preferences: prefSnapshot.preferences,
      teslamateDefaults: prefSnapshot.teslamateDefaults,
      resolvedPreferences: prefSnapshot,
    })
  } catch (error) {
    console.error('读取设置失败:', error)
    return NextResponse.json({ error: '读取设置失败' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: '参数无效' }, { status: 400 })
  }
  try {
    return await updateSettings(body, request)
  } catch (error) {
    console.error('保存设置失败:', error)
    return NextResponse.json({ error: '保存失败' }, { status: 500 })
  }
}

async function updateSettings(body: any, request: Request) {
  const demo = isDemoRequest(request)
  let rotatedVersion: string | null = null
  let nextLocaleCookie: string | undefined
  let demoPrefsPatch: Parameters<typeof saveLocalPreferencesConfig>[0] | null = null

  if (demo) {
    if (body.preferences && typeof body.preferences === 'object') {
      const raw = body.preferences as Record<string, unknown>
      const patch: Parameters<typeof saveLocalPreferencesConfig>[0] = {}
      if (typeof raw.locale === 'string') {
        const val = raw.locale.trim()
        if (val === 'auto') {
          patch.locale = 'auto'
          nextLocaleCookie = 'auto'
        } else if (isSupportedLocale(val)) {
          const canonical = normalizeLocaleCode(val) ?? val
          patch.locale = canonical
          nextLocaleCookie = canonical
        }
      }
      if (raw.distanceUnit === 'auto' || raw.distanceUnit === 'km' || raw.distanceUnit === 'mi') {
        patch.distanceUnit = raw.distanceUnit
      }
      if (raw.temperatureUnit === 'auto' || raw.temperatureUnit === 'C' || raw.temperatureUnit === 'F') {
        patch.temperatureUnit = raw.temperatureUnit
      }
      if (typeof raw.currency === 'string') {
        patch.currency = raw.currency.trim() ? raw.currency.trim().slice(0, 8) : 'auto'
      }
      if (raw.timeFormat === 'auto' || raw.timeFormat === '24h' || raw.timeFormat === '12h') {
        patch.timeFormat = raw.timeFormat
      }
      if (raw.mapProvider === 'osm' || raw.mapProvider === 'amap') {
        patch.mapProvider = raw.mapProvider
      }
      demoPrefsPatch = patch
    }

    const currentSnapshot = await getServerPreferencesSnapshot({
      ignoreCookieLocale: nextLocaleCookie === 'auto',
    })
    const mergedPrefs = {
      ...currentSnapshot.preferences,
      ...(demoPrefsPatch ?? {}),
    }
    const nextLocale =
      nextLocaleCookie === 'auto'
        ? currentSnapshot.locale
        : nextLocaleCookie && isSupportedLocale(nextLocaleCookie)
          ? (normalizeLocaleCode(nextLocaleCookie) ?? currentSnapshot.locale)
          : currentSnapshot.locale

    const { resolveUnits } = await import('@/lib/units')
    const resolvedSnapshot = {
      ...currentSnapshot,
      locale: nextLocale,
      preferences: mergedPrefs,
      units: resolveUnits({
        locale: nextLocale,
        distanceUnitPref: mergedPrefs.distanceUnit,
        temperatureUnitPref: mergedPrefs.temperatureUnit,
        currencyPref: mergedPrefs.currency,
        timeFormatPref: mergedPrefs.timeFormat,
        mapProvider: mergedPrefs.mapProvider,
        teslamateDefaults: currentSnapshot.teslamateDefaults,
      }),
    }

    const response = NextResponse.json({
      ok: true,
      resolvedPreferences: resolvedSnapshot,
    })
    const forwarded = request.headers.get('x-forwarded-proto')
    const secure = forwarded
      ? forwarded.split(',')[0].trim() === 'https'
      : new URL(request.url).protocol === 'https:'

    if (demoPrefsPatch) {
      response.cookies.set({
        name: DEMO_PREFS_COOKIE_NAME,
        value: JSON.stringify(mergedPrefs),
        path: '/',
        maxAge: 365 * 24 * 60 * 60,
        sameSite: 'lax',
        secure,
      })
    }
    if (nextLocaleCookie !== undefined) {
      response.cookies.set({
        name: LOCALE_COOKIE_NAME,
        value: nextLocaleCookie === 'auto' ? '' : nextLocaleCookie,
        path: '/',
        maxAge: nextLocaleCookie === 'auto' ? 0 : 365 * 24 * 60 * 60,
        sameSite: 'lax',
        secure,
      })
    }
    return response
  }

  if (body.password) {
    const key = pwClientKey(request)
    if (isPwRateLimited(key)) {
      return NextResponse.json(
        { error: '修改密码尝试次数过多，请稍后再试', errorCode: 'RATE_LIMITED' },
        { status: 429 }
      )
    }
    const current = String(body.password.current || '')
    const next = String(body.password.next || '')
    if (next.length < 4) {
      return NextResponse.json(
        { error: '新密码至少 4 位', errorCode: 'PASSWORD_TOO_SHORT' },
        { status: 400 }
      )
    }
    if (current.length > MAX_PASSWORD_LENGTH || next.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: '密码长度超出限制', errorCode: 'PASSWORD_TOO_LONG' },
        { status: 400 }
      )
    }
    await ensureInitialPassword()
    const stored = await getSetting('password_hash')
    if (!stored || !(await verifyPasswordAsync(current, stored))) {
      return NextResponse.json(
        { error: '当前密码不正确', errorCode: 'CURRENT_PASSWORD_INVALID' },
        { status: 401 }
      )
    }
    const { sessionVersion } = await saveLocalPassword(next, {
      clearMustChange: true,
      rotateSession: true,
    })
    rotatedVersion = sessionVersion ?? null
    if (getResolvedDbConfig()) {
      const updated = readLocalConfigFile()
      if (updated?.passwordHash) {
        await setSetting('password_hash', updated.passwordHash).catch(() => undefined)
      }
      if (rotatedVersion) {
        await setSetting('session_version', rotatedVersion).catch(() => undefined)
      }
    }
    pwAttempts.delete(key)
  }

  if (body.db && typeof body.db === 'object') {
    const db = body.db as Record<string, unknown>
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
    const testResult = await testDbConnection({ host, port, database, user, password })
    if (!testResult.ok) {
      return NextResponse.json({ error: testResult.error }, { status: 400 })
    }

    saveLocalDbConfig({
      host,
      port,
      database,
      user,
      password,
      keepExistingPassword,
    })
    await resetPool()
    resetSettingsTableState()
    await Promise.all([
      ensureMateDriveTables().catch(() => undefined),
      ensureSettingsTable().catch(() => undefined),
    ])
  }

  if (body.amap) {
    const amap = body.amap
    const hasSecurityInput = typeof amap.security === 'string' && Boolean(amap.security.trim())
    const hasWebKeyInput = typeof amap.webKey === 'string' && Boolean(amap.webKey.trim())
    if ((hasSecurityInput || hasWebKeyInput) && !getSessionSecret()) {
      return NextResponse.json({ error: '未能初始化主密钥，无法保存密钥' }, { status: 503 })
    }
    saveLocalAmapConfig({
      jsKey: typeof amap.jsKey === 'string' ? amap.jsKey : undefined,
      security: typeof amap.security === 'string' ? amap.security : undefined,
      webKey: typeof amap.webKey === 'string' ? amap.webKey : undefined,
      clearJs: Boolean(amap.clearJs),
      clearSecurity: Boolean(amap.clearSecurity),
      clearWeb: Boolean(amap.clearWeb),
    })
    // 若数据库已连接，同步清除旧表中的高德键避免清除后回退读到旧值
    if (getResolvedDbConfig()) {
      if (amap.clearJs) await setSetting('amap_js_key', '').catch(() => undefined)
      if (amap.clearSecurity) await setSetting('amap_security', '').catch(() => undefined)
      if (amap.clearWeb) await setSetting('amap_web_key', '').catch(() => undefined)
    }
    if (amap.clearWeb || hasWebKeyInput) {
      clearAmapMemoryCaches()
      serverCaches.query.clear()
      serverCaches.detail.clear()
    }
  }

  if (body.tariffRules && typeof body.tariffRules === 'object') {
    const { rules, error } = validateTariffRules(body.tariffRules)
    if (error) {
      return NextResponse.json({ error }, { status: 400 })
    }
    await saveTariffRules(rules)
    // 失效充电列表与详情缓存，确保新电价规则立即重算
    serverCaches.query.clear()
    serverCaches.detail.clear()
  }

  if (body.carModelOverrides && typeof body.carModelOverrides === 'object') {
    const clean: Record<string, string> = {}
    for (const [carId, modelId] of Object.entries(body.carModelOverrides as Record<string, unknown>)) {
      if (!/^\d+$/.test(carId)) continue
      if (typeof modelId !== 'string' || !modelId.trim()) continue
      const normalized = normalizeCarModelId(modelId.trim())
      if (normalized) clean[carId] = normalized
    }
    await setJsonSetting('car_model_overrides', clean)
    serverCaches.vehicles.clear()
  }

  if (body.preferences && typeof body.preferences === 'object') {
    const raw = body.preferences as Record<string, unknown>
    const patch: Parameters<typeof saveLocalPreferencesConfig>[0] = {}
    if (typeof raw.locale === 'string') {
      const val = raw.locale.trim()
      if (val === 'auto') {
        patch.locale = 'auto'
        nextLocaleCookie = 'auto'
      } else if (isSupportedLocale(val)) {
        const canonical = normalizeLocaleCode(val) ?? val
        patch.locale = canonical
        nextLocaleCookie = canonical
      }
    }
    if (raw.distanceUnit === 'auto' || raw.distanceUnit === 'km' || raw.distanceUnit === 'mi') {
      patch.distanceUnit = raw.distanceUnit
    }
    if (raw.temperatureUnit === 'auto' || raw.temperatureUnit === 'C' || raw.temperatureUnit === 'F') {
      patch.temperatureUnit = raw.temperatureUnit
    }
    if (typeof raw.currency === 'string') {
      patch.currency = raw.currency.trim() ? raw.currency.trim().slice(0, 8) : 'auto'
    }
    if (raw.timeFormat === 'auto' || raw.timeFormat === '24h' || raw.timeFormat === '12h') {
      patch.timeFormat = raw.timeFormat
    }
    if (raw.mapProvider === 'osm' || raw.mapProvider === 'amap') {
      patch.mapProvider = raw.mapProvider
    }
    saveLocalPreferencesConfig(patch)
  }

  const prefSnapshot =
    body.preferences && typeof body.preferences === 'object'
      ? await getServerPreferencesSnapshot({
          ignoreCookieLocale: nextLocaleCookie === 'auto',
        })
      : undefined

  const response = NextResponse.json(
    prefSnapshot ? { ok: true, resolvedPreferences: prefSnapshot } : { ok: true }
  )
  const forwarded = request.headers.get('x-forwarded-proto')
  const secure = forwarded
    ? forwarded.split(',')[0].trim() === 'https'
    : new URL(request.url).protocol === 'https:'

  if (nextLocaleCookie !== undefined) {
    response.cookies.set({
      name: LOCALE_COOKIE_NAME,
      value: nextLocaleCookie === 'auto' ? '' : nextLocaleCookie,
      path: '/',
      maxAge: nextLocaleCookie === 'auto' ? 0 : 365 * 24 * 60 * 60,
      sameSite: 'lax',
      secure,
    })
  }
  if (rotatedVersion) {
    const secret = getSessionSecret()
    if (secret) {
      response.cookies.set({
        name: COOKIE_NAME,
        value: await signSession(secret, Date.now(), rotatedVersion),
        httpOnly: true,
        sameSite: 'lax',
        secure,
        path: '/',
        maxAge: SESSION_MS / 1000,
      })
    }
  }
  return response
}
