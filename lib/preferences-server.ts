import { cookies, headers } from 'next/headers'
import {
  getLocalAmapConfig,
  getLocalPreferencesConfig,
  type MapProvider,
  type StoredPreferencesConfig,
} from './app-config'
import { LOCALE_COOKIE_NAME, resolveLocale, type SupportedLocale } from './i18n/config'
import { loadLocaleMessages } from './i18n/messages'
import type { MessageDict } from './i18n/translator'
import { getSetting } from './settings'
import { getTeslaMateNativeUnits, type TeslaMateNativeUnits } from './teslamate-settings'
import { resolveUnits, type ResolvedUnits } from './units'

export interface PreferencesSnapshot {
  locale: SupportedLocale
  preferences: Required<StoredPreferencesConfig>
  teslamateDefaults: TeslaMateNativeUnits
  units: ResolvedUnits
}

export interface InitialPreferencesPayload extends PreferencesSnapshot {
  messages: MessageDict
}

export async function resolveEffectiveMapProvider(
  stored: StoredPreferencesConfig
): Promise<MapProvider> {
  if (stored.mapProvider === 'osm' || stored.mapProvider === 'amap') {
    return stored.mapProvider
  }
  const localAmap = getLocalAmapConfig()
  if (localAmap.jsKey) return 'amap'
  const dbAmapKey = await getSetting('amap_js_key').catch(() => null)
  if (dbAmapKey) return 'amap'
  return 'osm'
}

export async function getServerPreferencesSnapshot(options?: {
  forceRefreshUnits?: boolean
  ignoreCookieLocale?: boolean
}): Promise<PreferencesSnapshot> {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()])
  const stored = getLocalPreferencesConfig()
  const cookieLocale = options?.ignoreCookieLocale
    ? null
    : (cookieStore.get(LOCALE_COOKIE_NAME)?.value ?? null)
  const acceptLanguage = headerStore.get('accept-language')

  const locale = resolveLocale({
    storedPref: stored.locale,
    cookieLocale,
    acceptLanguage,
  })

  const [teslamateDefaults, mapProvider] = await Promise.all([
    getTeslaMateNativeUnits(Boolean(options?.forceRefreshUnits)),
    resolveEffectiveMapProvider(stored),
  ])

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
  }
}

export async function getInitialPreferencesPayload(): Promise<InitialPreferencesPayload> {
  const snapshot = await getServerPreferencesSnapshot()
  const messages = await loadLocaleMessages(snapshot.locale)
  return {
    ...snapshot,
    messages,
  }
}
