'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import BatteryBar from '@/components/BatteryBar'
import CarIllustration from '@/components/CarIllustration'
import { HomeSkeleton } from '@/components/PageSkeletons'
import { usePreferences } from '@/components/PreferencesProvider'
import { useTheme } from '@/components/ThemeProvider'
import VehicleSelector from '@/components/VehicleSelector'
import { useAnimatedNumber } from '@/hooks/use-animated-number'
import { useCachedFetch } from '@/hooks/use-cached-fetch'
import { useSelectedCar } from '@/hooks/use-selected-car'
import { useVersionCheck } from '@/hooks/use-version-check'
import { withBasePath } from '@/lib/base-path'
import { carModelLabel, inferCarModel } from '@/lib/car-models'
import { readStatusSnapshot, writeStatusSnapshot } from '@/lib/home-snapshot'
import { colorTitle, trimTitle } from '@/lib/tesla-image'
import type { VehicleStatus } from '@/lib/vehicle-data'

const LOW_TIRE_THRESHOLD_BAR = 2.4
const DISMISSED_VERSION_KEY = 'matedrive_dismissed_version'

function subscribeDismissedVersion(callback: () => void) {
  window.addEventListener('matedrive-dismiss-version', callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener('matedrive-dismiss-version', callback)
    window.removeEventListener('storage', callback)
  }
}

function getDismissedVersionSnapshot(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_VERSION_KEY)
  } catch {
    return null
  }
}

function getDismissedVersionServerSnapshot(): string | null {
  return null
}

function getLowTireAlert(
  tires: VehicleStatus['tires'] | undefined,
  t: (key: string) => string
) {
  if (!tires) return null
  const entries = [
    { key: 'fl', label: t('home.tireFl'), value: tires.fl },
    { key: 'fr', label: t('home.tireFr'), value: tires.fr },
    { key: 'rl', label: t('home.tireRl'), value: tires.rl },
    { key: 'rr', label: t('home.tireRr'), value: tires.rr },
  ]
  const low = entries.filter((item) => item.value != null && item.value < LOW_TIRE_THRESHOLD_BAR)
  if (low.length === 0) return null
  low.sort((a, b) => (a.value ?? 99) - (b.value ?? 99))
  return {
    primary: low[0],
    count: low.length,
    entries,
  }
}

export default function HomePage() {
  const { cars, car, carId, loading: carsLoading, selectCar, refreshCars } = useSelectedCar()
  const { toggleTheme } = useTheme()
  const {
    locale,
    t,
    isHKRegion,
    distanceUnit,
    pressureUnit,
    convertDistance,
    formatDistanceWithUnit,
    formatTempWithUnit,
    formatPressure,
    formatTime,
    formatDateTime,
  } = usePreferences()
  const [bouncing, setBouncing] = useState(false)
  const [batteryAnimKey, setBatteryAnimKey] = useState(0)
  const [tireStripOpenCarId, setTireStripOpenCarId] = useState<number | null>(null)
  const [toast, setToast] = useState('')
  const [bootPhase, setBootPhase] = useState<'normal' | 'slow' | 'timeout'>('normal')
  const [bootRetryTick, setBootRetryTick] = useState(0)
  const [backgroundSyncFailed, setBackgroundSyncFailed] = useState(false)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const refreshAbortRef = useRef<AbortController | null>(null)
  const lastStatusSyncAtRef = useRef<number>(0)

  const persistedSnapshot = useMemo(() => readStatusSnapshot(carId, locale), [carId, locale])
  const handleStatusSuccess = useCallback(
    (fresh: VehicleStatus) => {
      writeStatusSnapshot(carId, fresh, locale)
      lastStatusSyncAtRef.current = Date.now()
      setBackgroundSyncFailed(false)
    },
    [carId, locale]
  )

  const statusKey = carId != null ? `status:${locale}:${carId}` : null
  const statusUrl = carId != null ? `/api/status?carId=${carId}` : null
  const {
    data: status,
    error: statusError,
    isRevalidating,
    isSlow: statusIsSlow,
    isTimedOut: statusIsTimedOut,
    retry: retryStatus,
    setData: setStatusData,
  } = useCachedFetch<VehicleStatus>(statusKey, statusUrl, 8_000, {
    initialData: persistedSnapshot,
    slowThresholdMs: 1_200,
    timeoutMs: 6_500,
    onSuccess: handleStatusSuccess,
  })

  // 首次无车辆列表缓存时的慢网(1.2s)与超时(6.5s)阶段计时
  const waitingForCarList = !car && carsLoading
  useEffect(() => {
    if (!waitingForCarList) return
    const resetTimer = setTimeout(() => setBootPhase('normal'), 0)
    const slowTimer = setTimeout(() => setBootPhase('slow'), 1_200)
    const timeoutTimer = setTimeout(() => setBootPhase('timeout'), 6_500)
    return () => {
      clearTimeout(resetTimer)
      clearTimeout(slowTimer)
      clearTimeout(timeoutTimer)
    }
  }, [waitingForCarList, bootRetryTick])

  // 前台可见时按状态自适应静默轮询：行驶/充电 8s，停放/休眠 120s（减少 NAS 心跳）；切后台自动暂停，切回前台 15s 防抖静默刷新
  const isActiveTelemetryState = status?.state === 'driving' || status?.state === 'charging'
  useEffect(() => {
    if (carId == null) {
      const onVisibleNoCar = () => {
        if (document.visibilityState === 'visible') {
          void refreshCars()
        }
      }
      document.addEventListener('visibilitychange', onVisibleNoCar)
      return () => document.removeEventListener('visibilitychange', onVisibleNoCar)
    }
    const pollIntervalMs = isActiveTelemetryState ? 8_000 : 120_000
    const foregroundDebounceMs = 15_000
    let timerId: ReturnType<typeof setTimeout> | null = null
    let controller: AbortController | null = null
    let disposed = false

    const scheduleNext = () => {
      if (disposed || document.visibilityState !== 'visible') return
      if (timerId) clearTimeout(timerId)
      timerId = setTimeout(() => {
        void pollOnce(false)
      }, pollIntervalMs)
    }

    const pollOnce = async (fromForegroundResume: boolean) => {
      if (disposed || document.visibilityState !== 'visible') return
      controller?.abort()
      const nextController = new AbortController()
      controller = nextController
      const timeoutTimer = setTimeout(() => nextController.abort(), 6_500)
      try {
        const response = await fetch(withBasePath(`/api/status?carId=${carId}`), {
          cache: 'no-store',
          signal: nextController.signal,
        })
        if (!response.ok) {
          if (fromForegroundResume && !disposed) {
            setBackgroundSyncFailed(true)
          }
          return
        }
        const fresh = (await response.json()) as VehicleStatus
        if (!disposed && !nextController.signal.aborted) {
          writeStatusSnapshot(carId, fresh, locale)
          lastStatusSyncAtRef.current = Date.now()
          setStatusData(fresh)
          setBackgroundSyncFailed(false)
        }
      } catch {
        // 后台静默刷新超时或网络波动时保留上次缓存快照，切回前台触发失败时给出轻量非阻塞提示
        if (fromForegroundResume && !disposed) {
          setBackgroundSyncFailed(true)
        }
      } finally {
        clearTimeout(timeoutTimer)
        if (!disposed && document.visibilityState === 'visible') {
          scheduleNext()
        }
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (Date.now() - lastStatusSyncAtRef.current < foregroundDebounceMs) {
          scheduleNext()
          return
        }
        void pollOnce(true)
      } else {
        if (timerId) clearTimeout(timerId)
        timerId = null
        controller?.abort()
      }
    }

    scheduleNext()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      disposed = true
      if (timerId) clearTimeout(timerId)
      controller?.abort()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [carId, isActiveTelemetryState, locale, refreshCars, setStatusData])

  const versionInfo = useVersionCheck()
  const dismissedVersion = useSyncExternalStore(
    subscribeDismissedVersion,
    getDismissedVersionSnapshot,
    getDismissedVersionServerSnapshot
  )

  function dismissUpdateVersion(version: string) {
    try {
      window.localStorage.setItem(DISMISSED_VERSION_KEY, version)
    } catch {
      // 无痕模式忽略存储异常
    }
    window.dispatchEvent(new Event('matedrive-dismiss-version'))
  }

  const showUpdatePill = Boolean(
    versionInfo?.hasUpdate &&
      versionInfo.latestVersion &&
      dismissedVersion !== versionInfo.latestVersion
  )

  const tireStripOpen = carId != null && tireStripOpenCarId === carId

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
      if (bounceTimerRef.current) clearTimeout(bounceTimerRef.current)
      refreshAbortRef.current?.abort()
    }
  }, [])

  function showToast(message: string) {
    setToast(message)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(''), 2200)
  }

  function handleSelectCar(nextId: number) {
    if (nextId === carId) return
    refreshAbortRef.current?.abort()
    selectCar(nextId)
    const target = cars.find((item) => item.id === nextId)
    const displayName =
      target?.name?.trim() || t('common.vehicleFallback', { id: nextId })
    showToast(t('home.switchedVehicle', { name: displayName }))
  }

  async function handleRefreshStatus() {
    if (carId == null) return
    setBouncing(false)
    setBatteryAnimKey((k) => k + 1)
    requestAnimationFrame(() => setBouncing(true))
    if (bounceTimerRef.current) clearTimeout(bounceTimerRef.current)
    bounceTimerRef.current = setTimeout(() => setBouncing(false), 360)

    refreshAbortRef.current?.abort()
    const controller = new AbortController()
    refreshAbortRef.current = controller
    const timeoutTimer = setTimeout(() => controller.abort(), 6_500)

    try {
      const response = await fetch(withBasePath(`/api/status?carId=${carId}&refresh=1`), {
        cache: 'no-store',
        signal: controller.signal,
      })
      if (!response.ok) throw new Error('同步失败')
      const data = (await response.json()) as VehicleStatus
      if (controller.signal.aborted) return
      writeStatusSnapshot(carId, data, locale)
      lastStatusSyncAtRef.current = Date.now()
      setStatusData(data)
      setBackgroundSyncFailed(false)
      showToast(t('home.syncedJustNow'))
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        // 仅当不是被新请求替换而是超时触发时提示
        if (refreshAbortRef.current === controller) {
          setBackgroundSyncFailed(true)
          showToast(t('home.syncFailed'))
        }
        return
      }
      setBackgroundSyncFailed(true)
      showToast(t('home.syncFailed'))
    } finally {
      clearTimeout(timeoutTimer)
    }
  }

  const formatParked = (minutes: number | null): string => {
    if (minutes == null || minutes < 1) return t('home.parkedJustNow')
    if (minutes < 60) return t('home.parkedMinutes', { m: minutes })
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60
    if (hours < 48) {
      return mins > 0
        ? t('home.parkedHoursMinutes', { h: hours, m: mins })
        : t('home.parkedHours', { h: hours })
    }
    const days = Math.floor(hours / 24)
    const remHours = hours % 24
    return remHours > 0
      ? t('home.parkedDaysHours', { d: days, h: remHours })
      : t('home.parkedDays', { d: days })
  }

  const formatPrimaryStatus = (s: VehicleStatus | null): string => {
    if (!s) return t('home.syncing')
    const place = s.place || t('common.unknownPlace')
    if (s.state === 'charging') {
      const powerText =
        s.chargerPowerKw != null && s.chargerPowerKw > 0
          ? t('home.chargingWithPower', { kw: Math.round(s.chargerPowerKw) })
          : t('home.charging')
      return `${place} · ${powerText}`
    }
    if (s.state === 'driving') return s.place ? `${s.place} · ${t('home.driving')}` : t('home.driving')
    if (s.state === 'updating') return `${place} · ${t('home.updating')}`
    const parts = [place]
    if (s.parkedMinutes != null) {
      parts.push(formatParked(s.parkedMinutes))
    }
    if (s.parkedDrainPct != null) {
      if (s.parkedDrainPct === 0 && (!s.parkedDrainKwh || s.parkedDrainKwh === 0)) {
        parts.push(t('home.noDrain'))
      } else if (s.parkedDrainKwh != null && s.parkedDrainKwh > 0) {
        parts.push(
          t('home.drainWithKwh', {
            pct: s.parkedDrainPct,
            kwh: s.parkedDrainKwh.toFixed(1),
          })
        )
      } else {
        parts.push(t('home.drainPct', { pct: s.parkedDrainPct }))
      }
    }
    return parts.join(' · ')
  }

  const modelId = inferCarModel(
    car?.model ?? null,
    car?.marketing_name ?? null,
    car?.trim_badging ?? null,
    car?.model_override ?? null,
    car?.exterior_color ?? null
  )
  const subtitleParts = [
    carModelLabel(modelId, t),
    car?.exterior_color ? colorTitle(car.exterior_color, t, { isHKRegion }) : null,
    car ? trimTitle(car.marketing_name, car.trim_badging, t) : null,
  ].filter((part): part is string => Boolean(part && part !== '—'))

  const isCharging = status?.state === 'charging'
  const lowTire = getLowTireAlert(status?.tires, t)
  const rangeDisplay = status?.rangeKm != null ? Math.round(convertDistance(status.rangeKm)) : null
  const animatedRange = useAnimatedNumber(rangeDisplay, 220)
  const rangeShown = animatedRange == null ? null : Math.round(animatedRange)
  const updatedClock = (() => {
    if (!status?.date) return null
    const target = new Date(status.date)
    if (Number.isNaN(target.getTime())) return null
    const now = new Date()
    const isSameDay =
      target.getFullYear() === now.getFullYear() &&
      target.getMonth() === now.getMonth() &&
      target.getDate() === now.getDate()
    if (isSameDay) return formatTime(target)
    return formatDateTime(target, { includeYear: target.getFullYear() !== now.getFullYear() })
  })()
  const tempLine = [
    t('home.outsideTemp', { temp: formatTempWithUnit(status?.outsideTemp, 1) }),
    t('home.insideTemp', { temp: formatTempWithUnit(status?.insideTemp, 1) }),
    status?.isClimateOn ? t('home.climateOn') : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const isFirstBootSkeleton = !car || (!status && !statusError)
  if (isFirstBootSkeleton && (carsLoading || (!status && !statusError))) {
    const timedOut = (waitingForCarList && bootPhase === 'timeout') || statusIsTimedOut
    const slow = (waitingForCarList && bootPhase === 'slow') || statusIsSlow
    const handleSkeletonRetry = () => {
      if (!car) {
        setBootPhase('normal')
        setBootRetryTick((n) => n + 1)
        void refreshCars()
      }
      if (carId != null) {
        retryStatus()
      }
    }

    const statusHint = timedOut ? (
      <div className="flex flex-col items-center gap-1.5 text-center">
        <p className="text-[13px] ink-muted">{t('home.syncTimeout')}</p>
        <button
          type="button"
          onClick={handleSkeletonRetry}
          className="inline-flex min-h-[36px] items-center px-3 text-[13px] font-medium active:opacity-60"
          style={{ color: 'var(--accent-sky)' }}
        >
          {t('common.tapToRetry')}
        </button>
      </div>
    ) : slow ? (
      <p className="text-[13px] ink-muted">{t('home.syncingVehicleData')}</p>
    ) : null

    return <HomeSkeleton statusHint={statusHint} />
  }

  return (
    <div className="page-enter relative flex min-h-[calc(100dvh-7.5rem)] flex-col pt-5">
      {/* 顶部轻提示 Toast */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-5 z-50 -translate-x-1/2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium"
          style={{ background: 'var(--toast-bg)', color: 'var(--toast-ink)' }}
        >
          {toast}
        </div>
      ) : null}

      {/* 顶部栏：左侧车名 + 副标题，右侧 44px 触控热区的主题切换与设置 */}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {cars.length > 1 ? (
              <VehicleSelector cars={cars} selectedCarId={carId} onSelect={handleSelectCar} />
            ) : (
              <h1 className="truncate text-[22px] font-semibold leading-snug tracking-[-0.02em] ink-primary">
                {car?.name || 'MateDrive'}
              </h1>
            )}
            {status && isRevalidating ? (
              <span
                className="inline-flex shrink-0 items-center gap-1 text-[12px] ink-muted"
                role="status"
                aria-live="polite"
              >
                <span
                  className="h-1.5 w-1.5 animate-pulse rounded-full"
                  style={{ background: 'var(--accent-sky)' }}
                />
                <span>{t('home.syncingLive')}</span>
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[13px] ink-muted">
            {subtitleParts.length > 0 ? subtitleParts.join(' · ') : t('home.loadingCar')}
          </p>
        </div>

        <div className="-mr-2.5 -mt-1.5 flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={t('home.toggleTheme')}
            className="flex h-11 w-11 items-center justify-center rounded-full ink-secondary transition-colors hover:bg-[var(--surface-tint)] active:opacity-60"
          >
            <svg className="hidden h-[19px] w-[19px] dark:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2" />
              <path d="M12 20v2" />
              <path d="m4.93 4.93 1.41 1.41" />
              <path d="m17.66 17.66 1.41 1.41" />
              <path d="M2 12h2" />
              <path d="M20 12h2" />
              <path d="m6.34 17.66-1.41 1.41" />
              <path d="m19.07 4.93-1.41 1.41" />
            </svg>
            <svg className="block h-[19px] w-[19px] dark:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
          </button>

          <Link
            href="/settings"
            aria-label={t('home.openSettings')}
            className="flex h-11 w-11 items-center justify-center rounded-full ink-secondary transition-colors hover:bg-[var(--surface-tint)] active:opacity-60"
          >
            <svg className="h-[19px] w-[19px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </Link>
        </div>
      </header>

      {/* 中部独立主体容器：my-auto pb-4 让其自然落在顶栏与页脚间的视觉黄金中心（略偏上） */}
      <section className="my-auto flex flex-col pb-4 pt-2">
        {/* 电量与续航行 */}
        <div className="mb-5 flex items-start justify-between">
          <BatteryBar
            key={batteryAnimKey}
            level={status?.batteryLevel ?? null}
            charging={isCharging}
            animate
          />
          <div className="text-right">
            <div className="tabular-nums text-[32px] font-semibold leading-none tracking-[-0.03em] ink-primary">
              {rangeShown == null ? '—' : rangeShown}
              <span className="ml-1 text-[13px] font-normal ink-secondary">{distanceUnit}</span>
            </div>
            <Link
              href="/charges?tab=health"
              className="mt-1.5 inline-flex items-center gap-1 text-[13px] leading-none tabular-nums ink-muted transition-opacity duration-150 active:opacity-60"
            >
              <span>
                {status?.batteryHealthPct != null
                  ? t('home.rangeAndHealth', { pct: status.batteryHealthPct.toFixed(1) })
                  : t('home.rangeAndHealthFallback')}
              </span>
              <svg
                className="h-3 w-3 shrink-0 opacity-70"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4.5 2.5 8 6l-3.5 3.5" />
              </svg>
            </Link>
          </div>
        </div>

        {/* 车辆主体（本地去底 + 动态车漆着色；未加载前占位避免白车闪烁） */}
        {car ? (
          <CarIllustration
            modelId={modelId}
            exteriorColor={car.exterior_color ?? null}
            bouncing={bouncing}
            onClick={handleRefreshStatus}
          />
        ) : (
          <div className="mx-auto w-[90%] max-w-[460px] py-2" aria-hidden="true">
            <div className="aspect-[1000/520] w-full animate-pulse rounded-2xl opacity-40" style={{ background: 'var(--surface-tint)' }} />
          </div>
        )}

        {/* 车图下方两行纯文本状态（无卡片、无胶囊底色） */}
        <div className="mt-6 text-center">
          {statusError && !status ? (
            <button
              type="button"
              onClick={retryStatus}
              className="inline-flex min-h-[36px] items-center gap-1 px-2 text-[14px] font-medium ink-secondary active:opacity-60"
            >
              <span>{t('common.loadFailed')} ·</span>
              <span style={{ color: 'var(--accent-sky)' }}>{t('common.tapToRetry')}</span>
            </button>
          ) : (
            <p className="text-[14px] font-medium tracking-tight tabular-nums ink-primary">
              {formatPrimaryStatus(status)}
            </p>
          )}
          <p className="mt-1.5 text-[14px] tabular-nums ink-secondary">{tempLine}</p>

          {/* 胎压方案 B：正常隐藏，仅低于阈值时以矢量图标柔和红字提醒 */}
          {lowTire ? (
            <div className="mt-3 flex flex-col items-center">
              <button
                type="button"
                onClick={() =>
                  setTireStripOpenCarId((prev) => (prev === carId ? null : carId))
                }
                className="inline-flex min-h-[36px] items-center gap-1.5 px-2 text-[13px] font-medium tabular-nums active:opacity-70"
                style={{ color: 'var(--accent-red-text)' }}
              >
                <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                  <path d="M12 9v4" />
                  <path d="M12 17h.01" />
                </svg>
                <span>
                  {t('home.lowTire', {
                    tire: lowTire.primary.label,
                    value: formatPressure(lowTire.primary.value),
                    unit: pressureUnit,
                  })}
                  {lowTire.count > 1 ? t('home.lowTireMulti', { count: lowTire.count }) : ''}
                </span>
                <svg
                  className={`h-3 w-3 shrink-0 opacity-75 transition-transform duration-150 ${tireStripOpen ? '-rotate-90' : ''}`}
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M4.5 2.5 8 6l-3.5 3.5" />
                </svg>
              </button>

              {tireStripOpen ? (
                <div className="mt-3 grid w-full max-w-[300px] grid-cols-4 pt-3 text-center tabular-nums hairline-t">
                  {lowTire.entries.map((tire) => {
                    const isLow = tire.value != null && tire.value < LOW_TIRE_THRESHOLD_BAR
                    return (
                      <div key={tire.key}>
                        <div
                          className="text-[14px] font-semibold"
                          style={{ color: isLow ? 'var(--accent-red-text)' : 'var(--ink-secondary)' }}
                        >
                          {formatPressure(tire.value)}
                        </div>
                        <div className="mt-0.5 text-[13px] ink-muted">
                          {tire.label} {pressureUnit}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {/* 页脚元数据：贴在底部悬浮 Dock 上方 */}
      <footer className="pt-2">
        {showUpdatePill && versionInfo?.latestVersion ? (
          <div className="mb-2.5 flex justify-center">
            <div
              className="inline-flex max-w-full items-center gap-1 rounded-full py-1 pl-3.5 pr-1 text-[13px] tabular-nums"
              style={{ background: 'var(--surface-tint)' }}
            >
              <a
                href={versionInfo.releaseUrl || versionInfo.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[28px] min-w-0 items-center gap-1.5 font-medium ink-primary transition-opacity active:opacity-60"
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ background: 'var(--accent-sky)' }}
                />
                <span className="truncate">
                  {t('home.updateAvailable', { version: versionInfo.latestVersion })}
                </span>
              </a>
              <button
                type="button"
                aria-label={t('home.dismissUpdateAria', { version: versionInfo.latestVersion })}
                onClick={() => dismissUpdateVersion(versionInfo.latestVersion!)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ink-muted transition-opacity active:opacity-60"
              >
                ✕
              </button>
            </div>
          </div>
        ) : null}
        {status && !isRevalidating && (statusError || statusIsTimedOut || backgroundSyncFailed) ? (
          <div className="mb-2 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setBackgroundSyncFailed(false)
                void handleRefreshStatus()
              }}
              className="inline-flex min-h-[28px] items-center gap-1.5 rounded-full px-3 py-1 text-[12px] ink-secondary transition-opacity active:opacity-60"
              style={{ background: 'var(--surface-tint)' }}
              role="status"
              aria-live="polite"
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: '#F59E0B' }}
              />
              <span>{t('home.cachedOfflineHint')}</span>
              <span style={{ color: 'var(--accent-sky)' }}>{t('common.tapToRetry')}</span>
            </button>
          </div>
        ) : null}
        <p className="mb-2.5 text-center text-[13px] tabular-nums ink-muted opacity-80">
          {updatedClock && updatedClock !== '—'
            ? t('home.updatedAt', { time: updatedClock })
            : t('home.tapToRefresh')}
        </p>
        <div className="flex items-center justify-between pt-3.5 text-[13px] tabular-nums ink-muted hairline-t">
          <span>
            {t('home.odometer', {
              value:
                status?.odometerKm == null
                  ? '—'
                  : formatDistanceWithUnit(status.odometerKm, 0),
            })}
          </span>
          <span>{t('home.software', { version: status?.softwareVersion || '—' })}</span>
        </div>
      </footer>
    </div>
  )
}
