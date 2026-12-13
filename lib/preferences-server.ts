import { cookies, headers } from 'next/headers'
import {
  getLocalAmapConfig,
  getLocalPreferencesConfig,
  type MapProvider,
  type StoredPreferencesConfig,
} from './app-config'
import { DEMO_PREFS_COOKIE_NAME, isDemoModeServer } from './demo-mode'
import { LOCALE_COOKIE_NAME, resolveLocale, type SupportedLocale } from './i18n/config'
import { loadLocaleMessages } from './i18n/messages'
import type { MessageDict } from './i18n/translator'
import { getSetting } from './settings'
import {
  detectTeslaMateHKRegion,
  getTeslaMateNativeUnits,
  type TeslaMateNativeUnits,
} from './teslamate-settings'
import { resolveUnits, type ResolvedUnits } from './units'

export interface PreferencesSnapshot {
  locale: SupportedLocale
  preferences: Required<StoredPreferencesConfig>
  teslamateDefaults: TeslaMateNativeUnits
  units: ResolvedUnits
  /** 服务端检测到的港澳地区信号（Accept-Language 含 zh-HK/zh-MO 或 TeslaMate 数据命中港澳） */
  isHKRegion: boolean
}

function acceptLanguageHasHKMO(header: string | null | undefined): boolean {
  if (!header) return false
  return header
    .split(',')
    .map((part) => part.split(';')[0]?.trim().toLowerCase().replace(/_/g, '-') ?? '')
    .some((tag) => tag === 'zh-hk' || tag.startsWith('zh-hk-') || tag === 'zh-mo' || tag.startsWith('zh-mo-'))
}

export interface InitialPreferencesPayload extends PreferencesSnapshot {
  messages: MessageDict
}

export async function resolveEffectiveMapProvider(
  stored: StoredPreferencesConfig,
  options?: { skipDb?: boolean }
): Promise<MapProvider> {
  if (stored.mapProvider === 'osm' || stored.mapProvider === 'amap') {
    return stored.mapProvider
  }
  const localAmap = getLocalAmapConfig()
  if (localAmap.jsKey) return 'amap'
  if (options?.skipDb) return 'osm'
  const dbAmapKey = await getSetting('amap_js_key').catch(() => null)
  if (dbAmapKey) return 'amap'
  return 'osm'
}

export async function getServerPreferencesSnapshot(options?: {
  forceRefreshUnits?: boolean
  ignoreCookieLocale?: boolean
  skipDb?: boolean
}): Promise<PreferencesSnapshot> {
  const [cookieStore, headerStore, demo] = await Promise.all([
    cookies(),
    headers(),
    isDemoModeServer(),
  ])
  let stored: StoredPreferencesConfig = {}
  if (demo) {
    const rawDemoPrefs = cookieStore.get(DEMO_PREFS_COOKIE_NAME)?.value
    if (rawDemoPrefs) {
      try {
        const parsed = JSON.parse(rawDemoPrefs)
        if (parsed && typeof parsed === 'object') {
          stored = parsed as StoredPreferencesConfig
        }
      } catch {
        stored = {}
      }
    }
  } else {
    try {
      stored = getLocalPreferencesConfig()
    } catch {
      stored = {}
    }
  }
  const cookieLocale = options?.ignoreCookieLocale
    ? null
    : (cookieStore.get(LOCALE_COOKIE_NAME)?.value ?? null)
  const acceptLanguage = headerStore.get('accept-language')

  const locale = resolveLocale({
    storedPref: stored.locale,
    cookieLocale,
    acceptLanguage,
  })

  const skipDb = Boolean(options?.skipDb)
  const [teslamateDefaults, mapProvider, teslamateHKRegion] =
    demo || skipDb
      ? [
          {
            unitOfLength: 'km' as const,
            unitOfTemperature: 'C' as const,
            unitOfPressure: null,
          },
          await resolveEffectiveMapProvider(stored, { skipDb: true }),
          false,
        ]
      : await Promise.all([
          getTeslaMateNativeUnits(Boolean(options?.forceRefreshUnits)),
          resolveEffectiveMapProvider(stored),
          detectTeslaMateHKRegion(Boolean(options?.forceRefreshUnits)),
        ])
  const isHKRegion = acceptLanguageHasHKMO(acceptLanguage) || teslamateHKRegion

  const preferences: Required<StoredPreferencesConfig> = {
    locale: stored.locale || 'auto',
    distanceUnit: stored.distanceUnit || 'auto',
    temperatureUnit: stored.temperatureUnit || 'auto',
    currency: stored.currency || 'auto',
    timeFormat: stored.timeFormat || 'auto',
    mapProvider,
  }

  const units = resolveUnits({
    locale,
    distanceUnitPref: preferences.distanceUnit,
    temperatureUnitPref: preferences.temperatureUnit,
    currencyPref: preferences.currency,
    timeFormatPref: preferences.timeFormat,
    mapProvider,
    teslamateDefaults,
  })

  return {
    locale,
    preferences,
    teslamateDefaults,
    units,
    isHKRegion,
  }
}

export async function getInitialPreferencesPayload(): Promise<InitialPreferencesPayload> {
  // 首屏 SSR 绝不阻塞在 PostgreSQL 查询上；TeslaMate 单位与地区信号由客户端挂载后后台静默同步
  const snapshot = await getServerPreferencesSnapshot({ skipDb: true })
  const messages = await loadLocaleMessages(snapshot.locale)
  return {
    ...snapshot,
    messages,
  }
}
