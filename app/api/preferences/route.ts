import { NextResponse } from 'next/server'
import {
  saveLocalPreferencesConfig,
  type LengthUnitPref,
  type MapProvider,
  type TempUnitPref,
  type TimeFormatPref,
} from '@/lib/app-config'
import { isDemoRequest } from '@/lib/demo-mode'
import { isSupportedLocale, LOCALE_COOKIE_NAME, normalizeLocaleCode } from '@/lib/i18n/config'
import { getServerPreferencesSnapshot } from '@/lib/preferences-server'

function attachLocaleCookie(response: NextResponse, request: Request, localePref: string) {
  const forwarded = request.headers.get('x-forwarded-proto')
  const secure = forwarded
    ? forwarded.split(',')[0].trim() === 'https'
    : new URL(request.url).protocol === 'https:'

  if (localePref === 'auto') {
    response.cookies.set({
      name: LOCALE_COOKIE_NAME,
      value: '',
      path: '/',
      maxAge: 0,
      sameSite: 'lax',
      secure,
    })
  } else {
    response.cookies.set({
      name: LOCALE_COOKIE_NAME,
      value: localePref,
      path: '/',
      maxAge: 365 * 24 * 60 * 60,
      sameSite: 'lax',
      secure,
    })
  }
}

export async function GET() {
  try {
    const snapshot = await getServerPreferencesSnapshot()
    return NextResponse.json(snapshot)
  } catch (error) {
    console.error('读取偏好设置失败:', error)
    return NextResponse.json({ error: '读取偏好设置失败' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: '参数无效' }, { status: 400 })
  }

  const raw = body as Record<string, unknown>
  const patch: {
    locale?: string
    distanceUnit?: LengthUnitPref
    temperatureUnit?: TempUnitPref
    currency?: string
    timeFormat?: TimeFormatPref
    mapProvider?: MapProvider
  } = {}

  if (typeof raw.locale === 'string') {
    const val = raw.locale.trim()
    if (val === 'auto') {
      patch.locale = 'auto'
    } else if (isSupportedLocale(val)) {
      patch.locale = normalizeLocaleCode(val) ?? val
    }
  }
  if (raw.distanceUnit === 'auto' || raw.distanceUnit === 'km' || raw.distanceUnit === 'mi') {
    patch.distanceUnit = raw.distanceUnit
  }
  if (raw.temperatureUnit === 'auto' || raw.temperatureUnit === 'C' || raw.temperatureUnit === 'F') {
    patch.temperatureUnit = raw.temperatureUnit
  }
  if (typeof raw.currency === 'string') {
    const trimmed = raw.currency.trim()
    patch.currency = trimmed ? trimmed.slice(0, 8) : 'auto'
  }
  if (raw.timeFormat === 'auto' || raw.timeFormat === '24h' || raw.timeFormat === '12h') {
    patch.timeFormat = raw.timeFormat
  }
  if (raw.mapProvider === 'osm' || raw.mapProvider === 'amap') {
    patch.mapProvider = raw.mapProvider
  }

  try {
    if (isDemoRequest(request)) {
      // 演示模式下绝不写入服务端 config.json，仅返回内存合并后的偏好快照并更新浏览器语言 Cookie
      const currentSnapshot = await getServerPreferencesSnapshot({
        ignoreCookieLocale: patch.locale === 'auto',
      })
      const mergedPrefs = {
        ...currentSnapshot.preferences,
        ...patch,
      }
      const nextLocale =
        patch.locale === 'auto'
          ? currentSnapshot.locale
          : patch.locale && isSupportedLocale(patch.locale)
            ? (normalizeLocaleCode(patch.locale) ?? currentSnapshot.locale)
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
      const response = NextResponse.json(resolvedSnapshot, {
        headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
      })
      if (patch.locale !== undefined) {
        attachLocaleCookie(response, request, patch.locale)
      }
      return response
    }

    saveLocalPreferencesConfig(patch)
    const snapshot = await getServerPreferencesSnapshot({
      ignoreCookieLocale: patch.locale === 'auto',
    })
    const response = NextResponse.json(snapshot)
    if (patch.locale !== undefined) {
      attachLocaleCookie(response, request, patch.locale)
    }
    return response
  } catch (error) {
    console.error('保存偏好设置失败:', error)
    return NextResponse.json({ error: '保存失败' }, { status: 500 })
  }
}
