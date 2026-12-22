'use client'

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import BrandLogo from '@/components/BrandLogo'
import { useRouter } from 'next/navigation'
import ApiTokensSection from '@/components/ApiTokensSection'
import InstallPrompt from '@/components/InstallPrompt'
import { usePreferences } from '@/components/PreferencesProvider'
import ProSlot from '@/components/ProSlot'
import SecondaryTopBar from '@/components/SecondaryTopBar'
import { useSelectedCar } from '@/hooks/use-selected-car'
import { useVersionCheck } from '@/hooks/use-version-check'
import { withBasePath } from '@/lib/base-path'
import type {
  LengthUnitPref,
  MapProvider,
  StoredPreferencesConfig,
  TempUnitPref,
  TimeFormatPref,
} from '@/lib/app-config'
import { CAR_MODELS, carModelLabel, inferCarModel } from '@/lib/car-models'
import { clearClientCaches } from '@/lib/client-cache'
import { getLocaleMeta, SUPPORTED_LOCALES } from '@/lib/i18n/config'
import type { PreferencesSnapshot } from '@/lib/preferences-server'
import type { TariffRulesMap, TariffSegment } from '@/lib/tariff'
import { PRESET_CURRENCIES } from '@/lib/units'
import { APP_VERSION, getGithubRepoUrl } from '@/lib/version'

interface GeofenceItem {
  id: number
  name: string
}

interface AmapState {
  jsKeyMask: string | null
  securityConfigured: boolean
  webConfigured: boolean
}

interface DbState {
  configured: boolean
  source: 'config' | 'env' | null
  host: string
  port: number
  database: string
  user: string
  hasPassword: boolean
}

export default function SettingsPage() {
  const router = useRouter()
  const { cars } = useSelectedCar()
  const {
    locale,
    preferences,
    teslamateDefaults,
    currency,
    t,
    translateApiError,
    applyPreferencesSnapshot,
  } = usePreferences()
  const versionInfo = useVersionCheck()

  const [amap, setAmap] = useState<AmapState>({
    jsKeyMask: null,
    securityConfigured: false,
    webConfigured: false,
  })
  const [amapLoaded, setAmapLoaded] = useState(false)
  const [amapEditing, setAmapEditing] = useState(false)

  const [dbInfo, setDbInfo] = useState<DbState>({
    configured: false,
    source: null,
    host: 'database',
    port: 5432,
    database: 'teslamate',
    user: 'teslamate',
    hasPassword: false,
  })
  const [dbEditing, setDbEditing] = useState(false)
  const [dbHost, setDbHost] = useState('database')
  const [dbPort, setDbPort] = useState('5432')
  const [dbName, setDbName] = useState('teslamate')
  const [dbUser, setDbUser] = useState('teslamate')
  const [dbPassword, setDbPassword] = useState('')
  const [dbTesting, setDbTesting] = useState(false)

  const isPresetOrAutoCurrency = (val: string) =>
    val === 'auto' || (PRESET_CURRENCIES as readonly string[]).includes(val)

  const [customCurrencyMode, setCustomCurrencyMode] = useState(
    () => !isPresetOrAutoCurrency(preferences.currency)
  )
  const [customCurrencyDraft, setCustomCurrencyDraft] = useState(
    () => (isPresetOrAutoCurrency(preferences.currency) ? '' : preferences.currency)
  )

  const [geofences, setGeofences] = useState<GeofenceItem[]>([])
  const [selectedGeoId, setSelectedGeoId] = useState<string>('')
  const [tariffRules, setTariffRules] = useState<TariffRulesMap>({})
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({})

  const [modelOverrides, setModelOverrides] = useState<Record<string, string>>({})
  const [modelExpanded, setModelExpanded] = useState(false)

  const [pwdExpanded, setPwdExpanded] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [nextPassword, setNextPassword] = useState('')

  const [jsKey, setJsKey] = useState('')
  const [security, setSecurity] = useState('')
  const [webKey, setWebKey] = useState('')

  const [logoutConfirm, setLogoutConfirm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ key?: string; raw?: string } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((msg: string) => {
    setToast({ raw: msg })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 2600)
  }, [])

  const showToastKey = useCallback((key: string) => {
    setToast({ key })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 2600)
  }, [])

  const applyLoadedSettings = useCallback(
    (
      settingsData: {
        db?: DbState
        amap?: AmapState
        tariffRules?: TariffRulesMap
        carModelOverrides?: Record<string, string>
        resolvedPreferences?: PreferencesSnapshot
      },
      geoList: GeofenceItem[] | null
    ) => {
      if (settingsData.db) {
        setDbInfo(settingsData.db)
        setDbHost(settingsData.db.host || 'database')
        setDbPort(String(settingsData.db.port || 5432))
        setDbName(settingsData.db.database || 'teslamate')
        setDbUser(settingsData.db.user || 'teslamate')
      }
      const nextAmap: AmapState = settingsData.amap || {
        jsKeyMask: null,
        securityConfigured: false,
        webConfigured: false,
      }
      setAmap(nextAmap)
      setAmapLoaded(true)
      const rules: TariffRulesMap = settingsData.tariffRules || {}
      setTariffRules(rules)
      setPriceDrafts({})
      setModelOverrides(settingsData.carModelOverrides || {})

      if (settingsData.resolvedPreferences) {
        void applyPreferencesSnapshot(settingsData.resolvedPreferences)
        const cur = settingsData.resolvedPreferences.preferences.currency
        const isCustom = !isPresetOrAutoCurrency(cur)
        setCustomCurrencyMode(isCustom)
        if (isCustom) setCustomCurrencyDraft(cur)
      }

      if (geoList) {
        setGeofences(geoList)
        setSelectedGeoId((prev) => {
          if (prev) return prev
          const firstConfigured = geoList.find((g) => (rules[String(g.id)]?.length ?? 0) > 0)
          return firstConfigured ? String(firstConfigured.id) : geoList[0] ? String(geoList[0].id) : ''
        })
      }
    },
    [applyPreferencesSnapshot]
  )

  const loadAll = useCallback(async () => {
    try {
      const [settingsRes, geoRes] = await Promise.all([
        fetch(withBasePath('/api/settings')),
        fetch(withBasePath('/api/geofences')),
      ])
      if (settingsRes.ok) {
        const data = await settingsRes.json()
        const geoList = geoRes.ok ? ((await geoRes.json()) as GeofenceItem[]) : null
        applyLoadedSettings(data, Array.isArray(geoList) ? geoList : null)
      }
    } catch {
      showToastKey('settings.loadFailed')
    }
  }, [applyLoadedSettings, showToastKey])

  useEffect(() => {
    let cancelled = false
    Promise.all([fetch(withBasePath('/api/settings')), fetch(withBasePath('/api/geofences'))])
      .then(async ([settingsRes, geoRes]) => {
        if (cancelled || !settingsRes.ok) return
        const data = await settingsRes.json()
        const geoList = geoRes.ok ? ((await geoRes.json()) as GeofenceItem[]) : null
        if (cancelled) return
        applyLoadedSettings(data, Array.isArray(geoList) ? geoList : null)
      })
      .catch(() => {
        if (!cancelled) {
          setAmapLoaded(true)
          showToastKey('settings.loadFailed')
        }
      })
      .finally(() => {
        if (!cancelled) setAmapLoaded(true)
      })

    return () => {
      cancelled = true
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [applyLoadedSettings, showToastKey])

  async function savePayload(
    body: Record<string, unknown>,
    success: string | { key: string }
  ): Promise<{ ok: boolean; data?: any }> {
    setSaving(true)
    try {
      const response = await fetch(withBasePath('/api/settings'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        showToast(translateApiError(data.errorCode, data.error, 'common.saveFailed'))
        return { ok: false }
      }
      if (data.resolvedPreferences) {
        await applyPreferencesSnapshot(data.resolvedPreferences as PreferencesSnapshot)
        router.refresh()
      }
      if (typeof success === 'string') {
        showToast(success)
      } else {
        showToastKey(success.key)
      }
      return { ok: true, data }
    } catch {
      showToastKey('common.saveFailedNetwork')
      return { ok: false }
    } finally {
      setSaving(false)
    }
  }

  async function handleUpdatePreference(
    patch: Partial<StoredPreferencesConfig>,
    toastKey = 'settings.prefsSaved'
  ) {
    const { ok } = await savePayload({ preferences: patch }, { key: toastKey })
    if (ok && patch.locale !== undefined) {
      await loadAll()
    }
  }

  const currentGeoRules: TariffSegment[] = selectedGeoId ? tariffRules[selectedGeoId] || [] : []

  function updateCurrentGeoRules(nextList: TariffSegment[]) {
    if (!selectedGeoId) return
    setTariffRules((prev) => {
      const next = { ...prev }
      if (nextList.length === 0) {
        delete next[selectedGeoId]
      } else {
        next[selectedGeoId] = nextList
      }
      return next
    })
  }

  function handleAddSegment() {
    if (!selectedGeoId) return
    if (currentGeoRules.length === 0) {
      updateCurrentGeoRules([
        {
          id: `r-${Date.now()}`,
          label: t('settings.tariffValley'),
          start: '22:00',
          end: '08:00',
          price: 0.35,
        },
      ])
      return
    }
    if (currentGeoRules.length === 1) {
      updateCurrentGeoRules([
        ...currentGeoRules,
        {
          id: `r-${Date.now()}`,
          label: t('settings.tariffPeak'),
          start: '08:00',
          end: '22:00',
          price: 0.65,
        },
      ])
      return
    }
    const nextList = currentGeoRules.map((seg) =>
      seg.start === '08:00' && seg.end === '22:00' ? { ...seg, end: '12:00' } : seg
    )
    nextList.push({
      id: `r-${Date.now()}`,
      label: t('settings.tariffFlat'),
      start: '12:00',
      end: '18:00',
      price: 0.5,
    })
    updateCurrentGeoRules(nextList)
  }

  async function handleSaveTariff() {
    const merged: TariffRulesMap = {}
    for (const [geoId, list] of Object.entries(tariffRules)) {
      const nextList: TariffSegment[] = []
      for (const seg of list) {
        const draftKey = `${geoId}:${seg.id}`
        const raw = priceDrafts[draftKey]
        const parsedPrice = raw !== undefined ? Number(raw.trim()) : seg.price
        const segLabel = seg.label || t('settings.tariffSegmentFallback')
        if (raw !== undefined && raw.trim() === '') {
          showToast(t('settings.tariffPriceRequired', { label: segLabel }))
          return
        }
        if (!Number.isFinite(parsedPrice) || parsedPrice < 0 || parsedPrice > 100) {
          showToast(t('settings.tariffPriceRange', { label: segLabel, currency }))
          return
        }
        nextList.push({ ...seg, price: Number(parsedPrice.toFixed(4)) })
      }
      if (nextList.length > 0) merged[geoId] = nextList
    }
    setTariffRules(merged)
    const { ok } = await savePayload({ tariffRules: merged }, t('settings.tariffSaved'))
    if (ok) {
      clearClientCaches()
      await loadAll()
    }
  }

  async function handleSaveAmap(event: FormEvent) {
    event.preventDefault()
    if (!jsKey.trim() && !security.trim() && !webKey.trim()) {
      showToast(t('settings.amapNeedOne'))
      return
    }
    const { ok } = await savePayload(
      { amap: { jsKey, security, webKey } },
      t('settings.amapSaved')
    )
    if (ok) {
      setJsKey('')
      setSecurity('')
      setWebKey('')
      setAmapEditing(false)
      await loadAll()
    }
  }

  async function handleClearAmap() {
    const { ok } = await savePayload(
      { amap: { clearJs: true, clearSecurity: true, clearWeb: true } },
      t('settings.amapCleared')
    )
    if (ok) {
      setJsKey('')
      setSecurity('')
      setWebKey('')
      setAmapEditing(true)
      await loadAll()
    }
  }

  async function handleTestDb() {
    setDbTesting(true)
    try {
      const response = await fetch(withBasePath('/api/setup/test-db'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: dbHost.trim(),
          port: Number(dbPort) || 5432,
          database: dbName.trim(),
          user: dbUser.trim(),
          password: dbPassword,
          keepExistingPassword: true,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.ok) {
        showToast(data.error || t('settings.dbTestFailed'))
        return
      }
      showToast(t('setup.testSuccess', { count: data.carCount ?? 0 }))
    } catch {
      showToast(t('settings.dbTestNetworkError'))
    } finally {
      setDbTesting(false)
    }
  }

  async function handleSaveDb(event: FormEvent) {
    event.preventDefault()
    const { ok } = await savePayload(
      {
        db: {
          host: dbHost.trim(),
          port: Number(dbPort) || 5432,
          database: dbName.trim(),
          user: dbUser.trim(),
          password: dbPassword,
          keepExistingPassword: true,
        },
      },
      t('settings.dbSaved')
    )
    if (ok) {
      setDbPassword('')
      setDbEditing(false)
      clearClientCaches()
      await loadAll()
    }
  }

  async function handleSavePassword(event: FormEvent) {
    event.preventDefault()
    const { ok } = await savePayload(
      { password: { current: currentPassword, next: nextPassword } },
      t('settings.pwdUpdated')
    )
    if (ok) {
      setCurrentPassword('')
      setNextPassword('')
      setPwdExpanded(false)
    }
  }

  async function handleModelOverrideChange(carId: number, modelId: string) {
    const previous = modelOverrides
    const next = { ...modelOverrides }
    if (!modelId) {
      delete next[String(carId)]
    } else {
      next[String(carId)] = modelId
    }
    setModelOverrides(next)
    const { ok } = await savePayload({ carModelOverrides: next }, t('settings.carModelSaved'))
    if (ok) {
      clearClientCaches()
    } else {
      setModelOverrides(previous)
    }
  }

  const amapConfigured = Boolean(amap.jsKeyMask && amap.securityConfigured)
  const showAmapForm = !amapLoaded ? false : !amapConfigured || amapEditing
  const localeDefaultCurrency = getLocaleMeta(locale).defaultCurrency
  const selectClass =
    'min-h-[42px] max-w-[60%] truncate rounded-lg px-3 py-2 text-[15px] outline-none ink-primary disabled:opacity-50'
  const toastMessage = toast ? (toast.key ? t(toast.key) : toast.raw || '') : ''

  return (
    <div className="page-enter">
      <SecondaryTopBar title={t('settings.title')} fallbackHref="/" />

      {toastMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-14 z-50 -translate-x-1/2 whitespace-nowrap rounded-full px-4 py-1.5 text-[13px] font-medium"
          style={{ background: 'var(--toast-bg)', color: 'var(--toast-ink)' }}
        >
          {toastMessage}
        </div>
      ) : null}

      <div className="px-6 pb-12 pt-2">
        {/* 1. 语言与单位（持久化于 /app/data/config.json，保存后即时生效） */}
        <section className="py-5 hairline-b">
          <div className="mb-4">
            <h2 className="text-[16px] font-semibold ink-primary">{t('settings.prefsTitle')}</h2>
            <p className="mt-1 text-[13px] ink-muted">{t('settings.prefsDesc')}</p>
          </div>

          <div className="space-y-4 text-[15px]">
            {/* 界面语言 */}
            <div className="flex min-h-[44px] items-center justify-between gap-3">
              <label htmlFor="pref-locale" className="ink-secondary">
                {t('settings.language')}
              </label>
              <select
                id="pref-locale"
                disabled={saving}
                value={preferences.locale}
                onChange={(event) => handleUpdatePreference({ locale: event.target.value })}
                className={selectClass}
                style={{ background: 'var(--surface-tint)' }}
              >
                <option value="auto">{t('settings.languageAuto')}</option>
                {SUPPORTED_LOCALES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            {/* 里程与能耗 */}
            <div className="flex min-h-[44px] items-center justify-between gap-3">
              <label htmlFor="pref-distance" className="ink-secondary">
                {t('settings.distanceUnit')}
              </label>
              <select
                id="pref-distance"
                disabled={saving}
                value={preferences.distanceUnit}
                onChange={(event) =>
                  handleUpdatePreference({ distanceUnit: event.target.value as LengthUnitPref })
                }
                className={selectClass}
                style={{ background: 'var(--surface-tint)' }}
              >
                <option value="auto">
                  {t('settings.distanceAuto', { unit: teslamateDefaults.unitOfLength })}
                </option>
                <option value="km">{t('settings.distanceKm')}</option>
                <option value="mi">{t('settings.distanceMi')}</option>
              </select>
            </div>

            {/* 温度 */}
            <div className="flex min-h-[44px] items-center justify-between gap-3">
              <label htmlFor="pref-temp" className="ink-secondary">
                {t('settings.tempUnit')}
              </label>
              <select
                id="pref-temp"
                disabled={saving}
                value={preferences.temperatureUnit}
                onChange={(event) =>
                  handleUpdatePreference({ temperatureUnit: event.target.value as TempUnitPref })
                }
                className={selectClass}
                style={{ background: 'var(--surface-tint)' }}
              >
                <option value="auto">
                  {t('settings.tempAuto', { unit: teslamateDefaults.unitOfTemperature })}
                </option>
                <option value="C">°C</option>
                <option value="F">°F</option>
              </select>
            </div>

            {/* 货币符号 */}
            <div className="space-y-2.5">
              <div className="flex min-h-[44px] items-center justify-between gap-3">
                <label htmlFor="pref-currency" className="ink-secondary">
                  {t('settings.currency')}
                </label>
                <select
                  id="pref-currency"
                  disabled={saving}
                  value={customCurrencyMode ? '__custom__' : preferences.currency}
                  onChange={(event) => {
                    const nextVal = event.target.value
                    if (nextVal === '__custom__') {
                      setCustomCurrencyMode(true)
                      setCustomCurrencyDraft(
                        isPresetOrAutoCurrency(preferences.currency) ? '' : preferences.currency
                      )
                      return
                    }
                    setCustomCurrencyMode(false)
                    void handleUpdatePreference({ currency: nextVal })
                  }}
                  className={selectClass}
                  style={{ background: 'var(--surface-tint)' }}
                >
                  <option value="auto">
                    {t('settings.currencyAuto', { symbol: localeDefaultCurrency })}
                  </option>
                  {PRESET_CURRENCIES.map((sym) => (
                    <option key={sym} value={sym}>
                      {sym}
                    </option>
                  ))}
                  <option value="__custom__">{t('settings.currencyCustom')}</option>
                </select>
              </div>
              {customCurrencyMode ? (
                <div className="flex items-center justify-end gap-2">
                  <input
                    type="text"
                    maxLength={8}
                    value={customCurrencyDraft}
                    onChange={(event) => setCustomCurrencyDraft(event.target.value)}
                    placeholder={t('settings.currencyCustomPlaceholder')}
                    className="min-h-[40px] w-32 rounded-lg px-3 py-1.5 text-[15px] outline-none ink-primary"
                    style={{ background: 'var(--surface-tint)' }}
                  />
                  <button
                    type="button"
                    disabled={saving || !customCurrencyDraft.trim()}
                    onClick={() =>
                      handleUpdatePreference({ currency: customCurrencyDraft.trim() })
                    }
                    className="btn-primary min-h-[40px] rounded-full px-4 py-1.5 text-[14px] font-medium active:opacity-80 disabled:opacity-50"
                  >
                    {t('common.save')}
                  </button>
                </div>
              ) : null}
            </div>

            {/* 日期与时间 */}
            <div className="flex min-h-[44px] items-center justify-between gap-3">
              <label htmlFor="pref-time" className="ink-secondary">
                {t('settings.timeFormat')}
              </label>
              <select
                id="pref-time"
                disabled={saving}
                value={preferences.timeFormat}
                onChange={(event) =>
                  handleUpdatePreference({ timeFormat: event.target.value as TimeFormatPref })
                }
                className={selectClass}
                style={{ background: 'var(--surface-tint)' }}
              >
                <option value="auto">{t('settings.timeAuto')}</option>
                <option value="24h">{t('settings.time24h')}</option>
                <option value="12h">{t('settings.time12h')}</option>
              </select>
            </div>
          </div>
        </section>

        {/* 2. 地图源切换（全球免费 OpenStreetMap / 高德地图） */}
        <section className="py-5 hairline-b">
          <div className="mb-3.5">
            <h2 className="text-[16px] font-semibold ink-primary">
              {t('settings.mapSourceTitle')}
            </h2>
            <p className="mt-1 text-[13px] ink-muted">{t('settings.mapSourceDesc')}</p>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {(
              [
                { value: 'osm' as MapProvider, label: t('settings.mapOsm') },
                { value: 'amap' as MapProvider, label: t('settings.mapAmap') },
              ] as const
            ).map((opt) => {
              const active = preferences.mapProvider === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={saving}
                  aria-pressed={active}
                  onClick={() => {
                    if (active) return
                    void handleUpdatePreference(
                      { mapProvider: opt.value },
                      'settings.mapSourceSaved'
                    )
                  }}
                  className={`min-h-[46px] rounded-lg border px-3.5 py-2.5 text-left text-[15px] font-medium transition-colors active:opacity-70 ${
                    active ? 'ink-primary' : 'ink-secondary'
                  }`}
                  style={{
                    background: active ? 'var(--surface-tint)' : 'transparent',
                    borderColor: active ? 'var(--ink-primary)' : 'var(--hairline)',
                  }}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </section>

        {/* 3. 高德地图密钥（当选择高德或已配置时显示） */}
        {preferences.mapProvider === 'amap' || amapConfigured ? (
          <section className="py-5 hairline-b">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold ink-primary">{t('settings.amapTitle')}</h2>
                <p
                  className="mt-1 text-[13px]"
                  style={{ color: amapConfigured ? 'var(--accent-green-text)' : 'var(--ink-muted)' }}
                >
                  {amapConfigured
                    ? `${t('settings.amapStatusConfigured', { mask: amap.jsKeyMask || '' })}${
                        amap.webConfigured ? t('settings.amapStatusWeb') : ''
                      }`
                    : t('settings.amapStatusEmpty')}
                </p>
              </div>
              {amapConfigured ? (
                <button
                  type="button"
                  onClick={() => setAmapEditing((open) => !open)}
                  className="min-h-[38px] shrink-0 rounded-full px-3.5 py-1 text-[13px] font-medium ink-primary active:opacity-70"
                  style={{ background: 'var(--surface-tint)' }}
                >
                  {amapEditing ? t('common.collapse') : t('common.edit')}
                </button>
              ) : null}
            </div>

            {showAmapForm ? (
              <form className="mt-3.5 space-y-3 text-[13px]" onSubmit={handleSaveAmap}>
                <div>
                  <label htmlFor="settings-amap-js-key" className="mb-1 block text-[13px] ink-muted">
                    {t('setup.amapJsKey')}
                  </label>
                  <input
                    id="settings-amap-js-key"
                    aria-label={t('setup.amapJsKey')}
                    value={jsKey}
                    onChange={(event) => setJsKey(event.target.value)}
                    placeholder={
                      amap.jsKeyMask
                        ? t('settings.amapJsKeepPlaceholder', { mask: amap.jsKeyMask })
                        : t('setup.amapJsKeyPlaceholder')
                    }
                    autoComplete="off"
                    className="w-full rounded-lg px-3 py-2 text-[14px] outline-none ink-primary"
                    style={{ background: 'var(--surface-tint)' }}
                  />
                </div>
                <div>
                  <label htmlFor="settings-amap-security" className="mb-1 block text-[13px] ink-muted">
                    {t('setup.amapSecurity')}
                  </label>
                  <input
                    id="settings-amap-security"
                    aria-label={t('setup.amapSecurity')}
                    value={security}
                    onChange={(event) => setSecurity(event.target.value)}
                    placeholder={
                      amap.securityConfigured
                        ? t('settings.amapKeepPlaceholder')
                        : t('setup.amapSecurityPlaceholder')
                    }
                    autoComplete="off"
                    className="w-full rounded-lg px-3 py-2 text-[14px] outline-none ink-primary"
                    style={{ background: 'var(--surface-tint)' }}
                  />
                </div>
                <div>
                  <label htmlFor="settings-amap-web-key" className="mb-1 block text-[13px] ink-muted">
                    {t('setup.amapWebKey')}
                  </label>
                  <input
                    id="settings-amap-web-key"
                    aria-label={t('setup.amapWebKey')}
                    value={webKey}
                    onChange={(event) => setWebKey(event.target.value)}
                    placeholder={
                      amap.webConfigured
                        ? t('settings.amapKeepPlaceholder')
                        : t('setup.amapWebKeyPlaceholder')
                    }
                    autoComplete="off"
                    className="w-full rounded-lg px-3 py-2 text-[14px] outline-none ink-primary"
                    style={{ background: 'var(--surface-tint)' }}
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn-primary min-h-[38px] flex-1 rounded-full py-2 text-[13px] font-medium active:opacity-80"
                  >
                    {t('settings.amapSaveBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleClearAmap}
                    className="min-h-[38px] rounded-full px-4 py-2 text-[13px] ink-muted active:opacity-60"
                  >
                    {t('common.clear')}
                  </button>
                </div>
              </form>
            ) : null}
          </section>
        ) : null}

        {/* 4. 峰谷电价规则（基于 TeslaMate 原库 geofences 表） */}
        <section className="py-5 hairline-b">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold ink-primary">{t('settings.tariffTitle')}</h2>
              <p className="mt-1 text-[13px] ink-muted">{t('settings.tariffDesc')}</p>
            </div>
            {geofences.length > 0 ? (
              <select
                aria-label={t('settings.tariffSelectGeoAria')}
                value={selectedGeoId}
                onChange={(event) => setSelectedGeoId(event.target.value)}
                className="min-h-[40px] max-w-[164px] truncate rounded-full px-3.5 py-1.5 text-[14px] font-medium outline-none ink-primary"
                style={{ background: 'var(--surface-tint)' }}
              >
                {geofences.map((geo) => {
                  const hasRule = (tariffRules[String(geo.id)]?.length ?? 0) > 0
                  return (
                    <option key={geo.id} value={String(geo.id)}>
                      {geo.name}
                      {hasRule ? ' ✓' : ''}
                    </option>
                  )
                })}
              </select>
            ) : null}
          </div>

          {geofences.length === 0 ? (
            <p className="text-[13px] ink-muted">{t('settings.tariffNoGeo')}</p>
          ) : (
            <div className="space-y-2.5 text-[13px] tabular-nums">
              {currentGeoRules.length === 0 ? (
                <p className="py-1 text-[13px] ink-muted">{t('settings.tariffEmpty')}</p>
              ) : (
                currentGeoRules.map((rule, idx) => (
                  <div key={rule.id} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={rule.label}
                      aria-label={t('settings.tariffLabelAria')}
                      onChange={(event) => {
                        const copy = [...currentGeoRules]
                        copy[idx] = { ...copy[idx], label: event.target.value }
                        updateCurrentGeoRules(copy)
                      }}
                      className="w-12 rounded-lg px-1.5 py-1.5 text-center outline-none ink-primary"
                      style={{ background: 'var(--surface-tint)' }}
                    />
                    <input
                      type="time"
                      value={rule.start}
                      aria-label={t('settings.tariffStartAria')}
                      onChange={(event) => {
                        const copy = [...currentGeoRules]
                        copy[idx] = { ...copy[idx], start: event.target.value }
                        updateCurrentGeoRules(copy)
                      }}
                      className="min-w-0 flex-1 rounded-lg px-1.5 py-1.5 outline-none ink-primary"
                      style={{ background: 'var(--surface-tint)' }}
                    />
                    <span className="ink-muted">-</span>
                    <input
                      type="time"
                      value={rule.end}
                      aria-label={t('settings.tariffEndAria')}
                      onChange={(event) => {
                        const copy = [...currentGeoRules]
                        copy[idx] = { ...copy[idx], end: event.target.value }
                        updateCurrentGeoRules(copy)
                      }}
                      className="min-w-0 flex-1 rounded-lg px-1.5 py-1.5 outline-none ink-primary"
                      style={{ background: 'var(--surface-tint)' }}
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      value={priceDrafts[`${selectedGeoId}:${rule.id}`] ?? String(rule.price)}
                      aria-label={t('settings.tariffPriceAria', { currency })}
                      onChange={(event) => {
                        const raw = event.target.value
                        if (raw !== '' && !/^\d*\.?\d{0,4}$/.test(raw)) return
                        const draftKey = `${selectedGeoId}:${rule.id}`
                        setPriceDrafts((prev) => ({ ...prev, [draftKey]: raw }))
                        const parsed = Number(raw)
                        if (raw !== '' && Number.isFinite(parsed)) {
                          const copy = [...currentGeoRules]
                          copy[idx] = { ...copy[idx], price: parsed }
                          updateCurrentGeoRules(copy)
                        }
                      }}
                      className="w-16 rounded-lg px-2 py-1.5 text-right outline-none ink-primary"
                      style={{ background: 'var(--surface-tint)' }}
                    />
                    <button
                      type="button"
                      aria-label={t('settings.tariffDeleteAria')}
                      onClick={() => {
                        const copy = currentGeoRules.filter((_, i) => i !== idx)
                        updateCurrentGeoRules(copy)
                      }}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md ink-muted active:opacity-60"
                    >
                      ✕
                    </button>
                  </div>
                ))
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={handleAddSegment}
                  className="inline-flex min-h-[38px] items-center text-[13px] font-medium active:opacity-60"
                  style={{ color: 'var(--accent-sky)' }}
                >
                  {t('settings.tariffAdd')}
                </button>
                <div className="flex items-center gap-2.5">
                  <span className="text-[13px] ink-muted">{currency}/kWh</span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveTariff}
                    className="btn-primary min-h-[38px] rounded-full px-4 py-1.5 text-[13px] font-medium active:opacity-80"
                  >
                    {t('settings.tariffSave')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 5. TeslaMate 数据库连接（支持热重载，无需重启容器） */}
        <section className="py-5 hairline-b">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold ink-primary">{t('settings.dbTitle')}</h2>
              <p
                className="mt-1 truncate text-[13px] tabular-nums"
                style={{ color: dbInfo.configured ? 'var(--accent-green-text)' : 'var(--ink-muted)' }}
              >
                {dbInfo.configured
                  ? `${dbInfo.host}:${dbInfo.port} / ${dbInfo.database} · ${
                      dbInfo.source === 'env'
                        ? t('settings.dbSourceEnv')
                        : t('settings.dbSourceConfig')
                    }`
                  : t('settings.dbNotConfigured')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDbEditing((open) => !open)}
              className="min-h-[38px] shrink-0 rounded-full px-3.5 py-1 text-[13px] font-medium ink-primary active:opacity-70"
              style={{ background: 'var(--surface-tint)' }}
            >
              {dbEditing ? t('common.collapse') : t('common.edit')}
            </button>
          </div>

          {dbEditing ? (
            <form className="mt-3.5 space-y-3 text-[13px]" onSubmit={handleSaveDb}>
              <div>
                <label htmlFor="settings-db-host" className="mb-1 block text-[13px] ink-muted">
                  {t('setup.dbHost')}
                </label>
                <input
                  id="settings-db-host"
                  aria-label={t('setup.dbHost')}
                  value={dbHost}
                  onChange={(event) => setDbHost(event.target.value)}
                  placeholder={t('setup.dbHostPlaceholder')}
                  className="w-full rounded-lg px-3 py-2 text-[14px] outline-none ink-primary"
                  style={{ background: 'var(--surface-tint)' }}
                />
                <p className="mt-1.5 text-[13px] leading-relaxed ink-muted">
                  {t('setup.dbHostHint')}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="settings-db-port" className="mb-1 block text-[13px] ink-muted">
                    {t('setup.dbPort')}
                  </label>
                  <input
                    id="settings-db-port"
                    aria-label={t('setup.dbPort')}
                    type="number"
                    min="1"
                    max="65535"
                    value={dbPort}
                    onChange={(event) => setDbPort(event.target.value)}
                    placeholder="5432"
                    className="w-full rounded-lg px-3 py-2 text-[14px] tabular-nums outline-none ink-primary"
                    style={{ background: 'var(--surface-tint)' }}
                  />
                </div>
                <div>
                  <label htmlFor="settings-db-name" className="mb-1 block text-[13px] ink-muted">
                    {t('setup.dbName')}
                  </label>
                  <input
                    id="settings-db-name"
                    aria-label={t('setup.dbName')}
                    value={dbName}
                    onChange={(event) => setDbName(event.target.value)}
                    placeholder="teslamate"
                    className="w-full rounded-lg px-3 py-2 text-[14px] outline-none ink-primary"
                    style={{ background: 'var(--surface-tint)' }}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="settings-db-user" className="mb-1 block text-[13px] ink-muted">
                    {t('setup.dbUser')}
                  </label>
                  <input
                    id="settings-db-user"
                    aria-label={t('setup.dbUser')}
                    value={dbUser}
                    onChange={(event) => setDbUser(event.target.value)}
                    placeholder="teslamate"
                    className="w-full rounded-lg px-3 py-2 text-[14px] outline-none ink-primary"
                    style={{ background: 'var(--surface-tint)' }}
                  />
                </div>
                <div>
                  <label htmlFor="settings-db-password" className="mb-1 block text-[13px] ink-muted">
                    {t('setup.dbPassword')}
                  </label>
                  <input
                    id="settings-db-password"
                    aria-label={t('setup.dbPassword')}
                    type="password"
                    value={dbPassword}
                    onChange={(event) => setDbPassword(event.target.value)}
                    placeholder={
                      dbInfo.hasPassword
                        ? t('settings.dbKeepPasswordPlaceholder')
                        : t('settings.dbPasswordPlaceholder')
                    }
                    autoComplete="off"
                    className="w-full rounded-lg px-3 py-2 text-[14px] outline-none ink-primary"
                    style={{ background: 'var(--surface-tint)' }}
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={dbTesting || saving}
                  onClick={handleTestDb}
                  className="btn-secondary inline-grid min-h-[38px] shrink-0 place-items-center rounded-full px-4 py-2 text-[13px] font-medium active:opacity-70"
                >
                  <span className={`col-start-1 row-start-1 whitespace-nowrap ${dbTesting ? 'invisible' : ''}`}>
                    {t('setup.testBtn')}
                  </span>
                  <span
                    aria-hidden={!dbTesting}
                    className={`col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap ${dbTesting ? '' : 'invisible'}`}
                  >
                    <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-current border-t-transparent" />
                    <span>{t('setup.testing')}</span>
                  </span>
                </button>
                <button
                  type="submit"
                  disabled={saving || dbTesting}
                  className="btn-primary min-h-[38px] flex-1 rounded-full py-2 text-[13px] font-medium active:opacity-80"
                >
                  {t('settings.dbSaveReload')}
                </button>
              </div>
            </form>
          ) : null}
        </section>

        {/* 6. 车型底图版本指定 */}
        {cars.length > 0 ? (
          <section className="py-4 text-[15px] hairline-b">
            <button
              type="button"
              onClick={() => setModelExpanded((open) => !open)}
              className="flex min-h-[44px] w-full items-center justify-between py-1.5 text-left"
            >
              <span className="font-medium ink-primary">{t('settings.carModelTitle')}</span>
              <span className="text-[13px] ink-muted">
                {modelExpanded ? t('common.collapse') : t('settings.carModelAdjust')}
              </span>
            </button>
            {modelExpanded ? (
              <div className="space-y-3.5 pt-3 text-[15px]">
                {cars.map((car) => {
                  const currentOverride = modelOverrides[String(car.id)] || ''
                  const inferred = inferCarModel(
                    car.model,
                    car.marketing_name,
                    car.trim_badging,
                    null,
                    car.exterior_color
                  )
                  const carName = car.name || t('common.vehicleFallback', { id: car.id })
                  return (
                    <div key={car.id} className="flex min-h-[42px] items-center justify-between gap-3">
                      <span className="truncate ink-secondary">{carName}</span>
                      <select
                        value={currentOverride}
                        disabled={saving}
                        aria-label={t('settings.carModelAria', { car: carName })}
                        onChange={(event) => handleModelOverrideChange(car.id, event.target.value)}
                        className="min-h-[40px] rounded-lg px-3 py-1.5 text-[15px] outline-none ink-primary disabled:opacity-50"
                        style={{ background: 'var(--surface-tint)' }}
                      >
                        <option value="">
                          {t('settings.carModelAuto', { model: carModelLabel(inferred, t) })}
                        </option>
                        {CAR_MODELS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {carModelLabel(m.id, t)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )
                })}
              </div>
            ) : null}
          </section>
        ) : null}

        {/* 7. AI Agent 接入（只读 API 令牌，默认折叠） */}
        <ApiTokensSection cars={cars} onToast={showToast} />

        {/* 7b. MateDrive Pro 离线授权管理（仅官方 Pro 镜像挂载，纯社区版静默零 DOM） */}
        <ProSlot name="settings.pro" slotProps={{ onToast: showToast }} />

        {/* 8. 修改登录密码（可折叠） */}
        <section className="py-4 text-[15px] hairline-b">
          <button
            type="button"
            onClick={() => setPwdExpanded((open) => !open)}
            className="flex min-h-[44px] w-full items-center justify-between py-1.5 text-left"
          >
            <span className="font-medium ink-primary">{t('settings.pwdTitle')}</span>
            <span className="text-[13px] ink-muted">
              {pwdExpanded ? t('common.collapse') : t('settings.pwdAction')}
            </span>
          </button>
          {pwdExpanded ? (
            <form className="space-y-3 pt-3 text-[13px]" onSubmit={handleSavePassword}>
              <div>
                <label htmlFor="settings-current-pwd" className="mb-1 block text-[13px] ink-muted">
                  {t('settings.pwdCurrentLabel')}
                </label>
                <input
                  id="settings-current-pwd"
                  aria-label={t('settings.pwdCurrentLabel')}
                  type="password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  placeholder={t('settings.pwdCurrentPlaceholder')}
                  className="w-full rounded-lg px-3 py-2 text-[14px] outline-none ink-primary"
                  style={{ background: 'var(--surface-tint)' }}
                />
              </div>
              <div>
                <label htmlFor="settings-next-pwd" className="mb-1 block text-[13px] ink-muted">
                  {t('settings.pwdNextLabel')}
                </label>
                <input
                  id="settings-next-pwd"
                  aria-label={t('settings.pwdNextLabel')}
                  type="password"
                  value={nextPassword}
                  onChange={(event) => setNextPassword(event.target.value)}
                  placeholder={t('settings.pwdNextPlaceholder')}
                  className="w-full rounded-lg px-3 py-2 text-[14px] outline-none ink-primary"
                  style={{ background: 'var(--surface-tint)' }}
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="btn-secondary min-h-[38px] w-full rounded-full py-2 text-[13px] font-medium active:opacity-70"
              >
                {t('settings.pwdUpdateBtn')}
              </button>
            </form>
          ) : null}
        </section>

        {/* 8. PWA 安装引导 */}
        <InstallPrompt onGuide={showToast} />

        {/* 9. 退出登录 */}
        <section className="py-4 hairline-b">
          {!logoutConfirm ? (
            <button
              type="button"
              onClick={() => setLogoutConfirm(true)}
              className="min-h-[40px] w-full py-2.5 text-center text-[14px] font-medium active:opacity-70"
              style={{ color: 'var(--accent-red-text)' }}
            >
              {t('settings.logout')}
            </button>
          ) : (
            <div className="flex items-center justify-between py-2">
              <span className="text-[13px] ink-secondary">{t('settings.logoutConfirm')}</span>
              <div className="flex gap-2 text-[13px]">
                <button
                  type="button"
                  onClick={() => setLogoutConfirm(false)}
                  className="min-h-[36px] rounded-full px-3 py-1 ink-muted"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    clearClientCaches()
                    try {
                      window.localStorage.removeItem('selectedCarId')
                    } catch {
                      // ignore
                    }
                    await fetch(withBasePath('/api/auth/logout'), { method: 'POST' })
                    router.replace('/login')
                    router.refresh()
                  }}
                  className="min-h-[36px] rounded-full px-3.5 py-1 font-medium active:opacity-70"
                  style={{ background: 'var(--accent-red-soft)', color: 'var(--accent-red-text)' }}
                >
                  {t('settings.logoutConfirmBtn')}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* 10. 关于 */}
        <section aria-label={t('settings.aboutAria')} className="pt-6 pb-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <BrandLogo size={28} />
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[15px] font-semibold ink-primary">MateDrive</span>
                  <span className="text-[13px] tabular-nums ink-muted">v{APP_VERSION}</span>
                </div>
                <div className="mt-0.5 text-[13px] tabular-nums">
                  {versionInfo?.hasUpdate && versionInfo.latestVersion ? (
                    <a
                      href={versionInfo.releaseUrl || versionInfo.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium active:opacity-60"
                      style={{ color: 'var(--accent-sky)' }}
                    >
                      {t('settings.aboutUpdate', { version: versionInfo.latestVersion })}
                    </a>
                  ) : versionInfo?.status === 'up_to_date' ? (
                    <span style={{ color: 'var(--accent-green-text)' }}>
                      {t('settings.aboutUpToDate')}
                    </span>
                  ) : (
                    <span className="ink-muted">{t('settings.aboutTagline')}</span>
                  )}
                </div>
              </div>
            </div>

            <a
              href={versionInfo?.repoUrl || getGithubRepoUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-medium ink-secondary transition-opacity active:opacity-60"
              style={{ background: 'var(--surface-tint)' }}
            >
              <span>GitHub</span>
              <span aria-hidden="true">↗</span>
            </a>
          </div>
        </section>
      </div>
    </div>
  )
}
