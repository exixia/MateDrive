'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { StoredPreferencesConfig } from '@/lib/app-config'
import { withBasePath } from '@/lib/base-path'
import { clearClientCaches } from '@/lib/client-cache'
import {
  getLocaleMeta,
  LOCALE_COOKIE_NAME,
  normalizeLocaleCode,
  resolveBrowserLocale,
  type SupportedLocale,
} from '@/lib/i18n/config'
import {
  getFallbackMessages,
  HK_ZH_TW_MESSAGE_OVERRIDES,
  loadLocaleMessages,
} from '@/lib/i18n/messages'
import {
  createTranslator,
  type MessageDict,
  type TranslateVars,
} from '@/lib/i18n/translator'
import type { InitialPreferencesPayload, PreferencesSnapshot } from '@/lib/preferences-server'
import type { TeslaMateNativeUnits } from '@/lib/teslamate-settings'
import {
  convertDistance,
  convertEfficiency,
  convertElevation,
  convertPressure,
  convertSpeed,
  convertTemp,
  distanceUnitLabel,
  efficiencyUnitLabel,
  elevationUnitLabel,
  formatCurrencyAmount,
  formatDate,
  formatDateTime,
  formatNumber,
  formatPressureValue,
  formatTempBucketLabel,
  formatTime,
  pressureUnitLabel,
  resolveUnits,
  speedUnitLabel,
  tempUnitLabel,
  toTypographicMinus,
  type ResolvedUnits,
} from '@/lib/units'

export interface PreferencesContextValue {
  locale: SupportedLocale
  bcp47: string
  /** 仅在 zh-TW 激活且命中港澳地区信号（浏览器/时区或 TeslaMate 数据）时为 true */
  isHKRegion: boolean
  preferences: Required<StoredPreferencesConfig>
  teslamateDefaults: TeslaMateNativeUnits
  units: ResolvedUnits
  t: (key: string, vars?: TranslateVars) => string
  tPlural: (key: string, count: number, vars?: TranslateVars) => string
  translateApiError: (errorCode: unknown, fallbackText: unknown, defaultKey: string) => string
  setQuickLocale: (nextLocale: SupportedLocale, options?: { persistToServer?: boolean }) => Promise<void>
  applyPreferencesSnapshot: (snapshot: PreferencesSnapshot) => Promise<void>
  refreshPreferences: () => Promise<void>
  // 单位换算与本地化格式化快捷方法
  distanceUnit: string
  speedUnit: string
  efficiencyUnit: string
  tempUnit: string
  pressureUnit: string
  elevationUnit: string
  currency: string
  convertDistance: (km: number) => number
  convertSpeed: (kmh: number) => number
  convertEfficiency: (whPerKm: number) => number
  convertTemp: (celsius: number) => number
  convertPressure: (bar: number) => number
  convertElevation: (meters: number) => number
  formatNum: (value: number, options?: Intl.NumberFormatOptions) => string
  formatDistance: (km: number | null | undefined, fractionDigits?: number) => string
  formatDistanceWithUnit: (km: number | null | undefined, fractionDigits?: number) => string
  formatSpeedWithUnit: (kmh: number | null | undefined) => string
  formatEfficiency: (whPerKm: number | null | undefined) => number | null
  formatEfficiencyWithUnit: (whPerKm: number | null | undefined) => string
  formatTemp: (celsius: number | null | undefined, fractionDigits?: number) => string
  formatTempWithUnit: (celsius: number | null | undefined, fractionDigits?: number) => string
  formatPressure: (bar: number | null | undefined) => string
  formatElevationWithUnit: (meters: number) => string
  formatCurrency: (amount: number | null | undefined, fractionDigits?: number) => string
  formatTempBucket: (bucketId: string) => string
  formatDate: (
    value: Date | string | number | null | undefined,
    options?: { year?: 'numeric' | '2-digit'; month?: '2-digit' | 'short' | 'numeric'; day?: '2-digit' | 'numeric' }
  ) => string
  formatTime: (value: Date | string | number | null | undefined, includeSeconds?: boolean) => string
  formatDateTime: (
    value: Date | string | number | null | undefined,
    options?: { includeYear?: boolean }
  ) => string
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

function writeLocaleCookie(locale: string): void {
  if (typeof document === 'undefined') return
  const maxAge = 365 * 24 * 60 * 60
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${LOCALE_COOKIE_NAME}=${encodeURIComponent(locale)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`
}

function clearLocaleCookie(): void {
  if (typeof document === 'undefined') return
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${LOCALE_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${secure}`
}

const HK_MO_TIMEZONES = new Set(['Asia/Hong_Kong', 'Asia/Macau', 'Asia/Macao'])

function subscribeNoop(): () => void {
  return () => undefined
}

function detectClientHKRegion(): boolean {
  if (typeof navigator !== 'undefined') {
    const candidates =
      Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : []
    for (const raw of candidates) {
      const tag = raw.trim().toLowerCase().replace(/_/g, '-')
      if (tag === 'zh-hk' || tag.startsWith('zh-hk-') || tag === 'zh-mo' || tag.startsWith('zh-mo-')) {
        return true
      }
    }
  }
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (tz && HK_MO_TIMEZONES.has(tz)) return true
  } catch {
    // ignore Intl errors
  }
  return false
}

function getServerClientHKRegionSnapshot(): boolean {
  return false
}

export function PreferencesProvider({
  initial,
  children,
}: {
  initial: InitialPreferencesPayload
  children: React.ReactNode
}) {
  const [locale, setLocale] = useState<SupportedLocale>(initial.locale)
  const localeRef = useRef<SupportedLocale>(initial.locale)
  const [messages, setMessages] = useState<MessageDict>(initial.messages)
  const [preferences, setPreferences] = useState<Required<StoredPreferencesConfig>>(
    initial.preferences
  )
  const [teslamateDefaults, setTeslamateDefaults] = useState<TeslaMateNativeUnits>(
    initial.teslamateDefaults
  )
  const [serverIsHKRegion, setServerIsHKRegion] = useState<boolean>(Boolean(initial.isHKRegion))
  const clientIsHKRegion = useSyncExternalStore(
    subscribeNoop,
    detectClientHKRegion,
    getServerClientHKRegionSnapshot
  )
  const isHKRegion = locale === 'zh-TW' && (clientIsHKRegion || serverIsHKRegion)

  useEffect(() => {
    const meta = getLocaleMeta(locale)
    document.documentElement.lang = meta.bcp47
  }, [locale])

  const units = useMemo<ResolvedUnits>(
    () =>
      resolveUnits({
        locale,
        distanceUnitPref: preferences.distanceUnit,
        temperatureUnitPref: preferences.temperatureUnit,
        currencyPref: preferences.currency,
        timeFormatPref: preferences.timeFormat,
        mapProvider: preferences.mapProvider,
        teslamateDefaults,
      }),
    [locale, preferences, teslamateDefaults]
  )

  const effectiveMessages = useMemo<MessageDict>(
    () => (isHKRegion ? { ...messages, ...HK_ZH_TW_MESSAGE_OVERRIDES } : messages),
    [isHKRegion, messages]
  )

  const translator = useMemo(
    () => createTranslator(locale, effectiveMessages, getFallbackMessages()),
    [locale, effectiveMessages]
  )

  const applyPreferencesSnapshot = useCallback(async (snapshot: PreferencesSnapshot) => {
    const isAuto = snapshot.preferences.locale === 'auto'
    const nextLocale: SupportedLocale = isAuto
      ? typeof navigator !== 'undefined'
        ? resolveBrowserLocale()
        : (normalizeLocaleCode(snapshot.locale) ?? 'en')
      : (normalizeLocaleCode(snapshot.locale) ?? 'en')

    if (isAuto) {
      clearLocaleCookie()
    } else {
      writeLocaleCookie(nextLocale)
    }

    const localeChanged = nextLocale !== localeRef.current
    localeRef.current = nextLocale

    const nextMessages = await loadLocaleMessages(nextLocale)
    setMessages(nextMessages)
    setLocale(nextLocale)
    setPreferences(snapshot.preferences)
    setTeslamateDefaults(snapshot.teslamateDefaults)
    if (typeof snapshot.isHKRegion === 'boolean') {
      setServerIsHKRegion(snapshot.isHKRegion)
    }
    // 语言切换后立即失效客户端 SWR 缓存与车辆/首页快照，确保 Demo 车名、地址与充电地点即时同步
    if (localeChanged) {
      clearClientCaches()
    }
  }, [])

  const refreshPreferences = useCallback(async () => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6_000)
    try {
      const response = await fetch(withBasePath('/api/preferences'), {
        cache: 'no-store',
        signal: controller.signal,
      })
      if (!response.ok) return
      const data = (await response.json()) as PreferencesSnapshot
      await applyPreferencesSnapshot(data)
    } catch {
      // ignore network or timeout error; keep local preferences
    } finally {
      clearTimeout(timer)
    }
  }, [applyPreferencesSnapshot])

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6_000)

    fetch(withBasePath('/api/preferences'), {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((response) => (response.ok ? (response.json() as Promise<PreferencesSnapshot>) : null))
      .then((data) => {
        if (!cancelled && data) {
          return applyPreferencesSnapshot(data)
        }
      })
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(timer)
      })

    return () => {
      cancelled = true
      clearTimeout(timer)
      controller.abort()
    }
  }, [applyPreferencesSnapshot])

  const setQuickLocale = useCallback(
    async (nextLocale: SupportedLocale, options?: { persistToServer?: boolean }) => {
      const normalized = normalizeLocaleCode(nextLocale) ?? 'en'
      const localeChanged = normalized !== localeRef.current
      localeRef.current = normalized
      writeLocaleCookie(normalized)
      const nextMessages = await loadLocaleMessages(normalized)
      setMessages(nextMessages)
      setLocale(normalized)
      setPreferences((prev) => ({ ...prev, locale: normalized }))

      if (options?.persistToServer) {
        await fetch(withBasePath('/api/preferences'), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ locale: normalized }),
        }).catch(() => undefined)
      }
      if (localeChanged) {
        clearClientCaches()
      }
    },
    []
  )

  const value = useMemo<PreferencesContextValue>(() => {
    const bcp47 = translator.bcp47
    const dUnit = distanceUnitLabel(units.distanceUnit)
    const sUnit = speedUnitLabel(units.distanceUnit)
    const eUnit = efficiencyUnitLabel(units.distanceUnit)
    const tUnit = tempUnitLabel(units.temperatureUnit)
    const pUnit = pressureUnitLabel(units.pressureUnit)
    const elUnit = elevationUnitLabel(units.distanceUnit)

    return {
      locale,
      bcp47,
      isHKRegion,
      preferences,
      teslamateDefaults,
      units,
      t: translator.t,
      tPlural: translator.tPlural,
      translateApiError: (errorCode, fallbackText, defaultKey) => {
        if (typeof errorCode === 'string' && errorCode.trim()) {
          const key = `error.${errorCode.trim()}`
          const translated = translator.t(key)
          if (translated !== key) return translated
        }
        if (typeof fallbackText === 'string' && fallbackText.trim()) {
          return fallbackText
        }
        return translator.t(defaultKey)
      },
      setQuickLocale,
      applyPreferencesSnapshot,
      refreshPreferences,
      distanceUnit: dUnit,
      speedUnit: sUnit,
      efficiencyUnit: eUnit,
      tempUnit: tUnit,
      pressureUnit: pUnit,
      elevationUnit: elUnit,
      currency: units.currency,
      convertDistance: (km) => convertDistance(km, units.distanceUnit),
      convertSpeed: (kmh) => convertSpeed(kmh, units.distanceUnit),
      convertEfficiency: (wh) => convertEfficiency(wh, units.distanceUnit),
      convertTemp: (c) => convertTemp(c, units.temperatureUnit),
      convertPressure: (bar) => convertPressure(bar, units.pressureUnit),
      convertElevation: (m) => convertElevation(m, units.distanceUnit),
      formatNum: (numVal, opts) => formatNumber(numVal, bcp47, opts),
      formatDistance: (km, digits = 1) => {
        if (km == null || !Number.isFinite(km)) return '—'
        const val = convertDistance(km, units.distanceUnit)
        return formatNumber(val, bcp47, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        })
      },
      formatDistanceWithUnit: (km, digits = 1) => {
        if (km == null || !Number.isFinite(km)) return '—'
        const val = convertDistance(km, units.distanceUnit)
        const str = formatNumber(val, bcp47, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        })
        return `${str} ${dUnit}`
      },
      formatSpeedWithUnit: (kmh) => {
        if (kmh == null || !Number.isFinite(kmh)) return '—'
        return `${Math.round(convertSpeed(kmh, units.distanceUnit))} ${sUnit}`
      },
      formatEfficiency: (wh) => {
        if (wh == null || !Number.isFinite(wh)) return null
        return Math.round(convertEfficiency(wh, units.distanceUnit))
      },
      formatEfficiencyWithUnit: (wh) => {
        if (wh == null || !Number.isFinite(wh)) return '—'
        return `${Math.round(convertEfficiency(wh, units.distanceUnit))} ${eUnit}`
      },
      formatTemp: (c, digits = 1) => {
        if (c == null || !Number.isFinite(c)) return '—'
        return toTypographicMinus(convertTemp(c, units.temperatureUnit).toFixed(digits))
      },
      formatTempWithUnit: (c, digits = 1) => {
        if (c == null || !Number.isFinite(c)) return '—'
        return `${toTypographicMinus(convertTemp(c, units.temperatureUnit).toFixed(digits))}${tUnit}`
      },
      formatPressure: (bar) => formatPressureValue(bar, units.pressureUnit),
      formatElevationWithUnit: (m) =>
        `${toTypographicMinus(String(Math.round(convertElevation(m, units.distanceUnit))))}${elUnit}`,
      formatCurrency: (amount, digits = 2) =>
        formatCurrencyAmount(amount, units.currency, bcp47, digits),
      formatTempBucket: (bucketId) => formatTempBucketLabel(bucketId, units.temperatureUnit),
      formatDate: (val, opts) => formatDate(val, bcp47, opts),
      formatTime: (val, includeSeconds = false) =>
        formatTime(val, bcp47, units.timeFormat, includeSeconds),
      formatDateTime: (val, opts) => formatDateTime(val, bcp47, units.timeFormat, opts),
    }
  }, [
    locale,
    isHKRegion,
    preferences,
    teslamateDefaults,
    units,
    translator,
    setQuickLocale,
    applyPreferencesSnapshot,
    refreshPreferences,
  ])

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext)
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider')
  }
  return ctx
}
