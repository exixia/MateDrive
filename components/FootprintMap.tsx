'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import DateFilterSheet from '@/components/DateFilterSheet'
import FootprintMapCanvas, { type CityPinItem } from '@/components/FootprintMapCanvas'
import { usePreferences } from '@/components/PreferencesProvider'
import SegmentedControl from '@/components/SegmentedControl'
import { getClientCache, setClientCache } from '@/lib/client-cache'
import type { PaginatedTrips, Position, Trip } from '@/lib/database'
import { formatDuration } from '@/lib/utils'

interface FootprintPayload {
  cities: CityPinItem[]
  positions: Position[]
  totalCount: number
  hasNextPage: boolean
  summary?: {
    cityCount: number
    tripCount: number
    totalDistanceKm: number
  }
}

interface FootprintMapProps {
  selectedCarId: number | null
  preset?: string
  from?: string
  to?: string
}

const FOOTPRINT_STALE_MS = 30_000

function emptyFootprint(): FootprintPayload {
  return {
    cities: [],
    positions: [],
    totalCount: 0,
    hasNextPage: false,
    summary: { cityCount: 0, tripCount: 0, totalDistanceKm: 0 },
  }
}

function computeTripWhPerKm(trip: Trip): number | null {
  const dist = Number(trip.distance || 0)
  if (dist <= 0.2 || trip.start_rated_range_km == null || trip.end_rated_range_km == null) return null
  const usedRange = Number(trip.start_rated_range_km) - Number(trip.end_rated_range_km)
  if (usedRange <= 0) return null
  const eff = trip.car_efficiency != null ? Number(trip.car_efficiency) : 0.15
  return Math.round((usedRange * eff * 1000) / dist)
}

export default function FootprintMap({ selectedCarId, preset = 'month', from = '', to = '' }: FootprintMapProps) {
  const {
    t,
    tPlural,
    formatDistanceWithUnit,
    formatEfficiencyWithUnit,
    formatDateTime,
  } = usePreferences()
  const footprintViewModes = [
    { value: 'cities' as const, label: t('footprint.modeCities') },
    { value: 'heat' as const, label: t('footprint.modeHeat') },
  ]
  const scopeKey = `${selectedCarId ?? ''}|${preset}|${from}|${to}`
  const [viewMode, setViewMode] = useState<'cities' | 'heat'>('cities')
  const [citySelection, setCitySelection] = useState<{ scope: string; city: string | null }>({
    scope: scopeKey,
    city: null,
  })
  const [sheetExpanded, setSheetExpanded] = useState(false)
  const [pageState, setPageState] = useState<{ scope: string; city: string | null; page: number }>({
    scope: scopeKey,
    city: null,
    page: 1,
  })
  const [loadingMore, setLoadingMore] = useState(false)
  const dragStartYRef = useRef<number | null>(null)
  const swipedRef = useRef(false)
  const cityStripRef = useRef<HTMLDivElement>(null)
  const cityChipRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  const selectedCity = citySelection.scope === scopeKey ? citySelection.city : null
  const page = pageState.scope === scopeKey && pageState.city === selectedCity ? pageState.page : 1

  const fpKey = `footprint-v4:${scopeKey}`
  const cachedFp = getClientCache<FootprintPayload>(fpKey)?.data
  const [fpState, setFpState] = useState<{ key: string; data: FootprintPayload; error: string | null }>(() => ({
    key: fpKey,
    data: cachedFp ?? emptyFootprint(),
    error: null,
  }))

  const tripsKey = `fp-trips-v2:${scopeKey}|${selectedCity ?? ''}`
  const cachedTrips = getClientCache<{ trips: Trip[]; hasMore: boolean; total: number }>(tripsKey)?.data
  const [tripsState, setTripsState] = useState<{
    key: string
    trips: Trip[]
    hasMore: boolean
    total: number
  }>(() => ({
    key: tripsKey,
    trips: cachedTrips?.trips ?? [],
    hasMore: cachedTrips?.hasMore ?? false,
    total: cachedTrips?.total ?? 0,
  }))

  // 1. 拉取足迹地图数据（城市钉 + 轨迹点）
  useEffect(() => {
    if (selectedCarId == null) return
    const existing = getClientCache<FootprintPayload>(fpKey)
    if (existing && existing.ageMs < FOOTPRINT_STALE_MS) return

    const controller = new AbortController()
    const url = new URL('/api/footprint', window.location.origin)
    url.searchParams.set('type', 'full')
    url.searchParams.set('page', '1')
    url.searchParams.set('limit', '1500')
    url.searchParams.set('preset', preset)
    if (from) url.searchParams.set('from', from)
    if (to) url.searchParams.set('to', to)
    url.searchParams.set('carId', String(selectedCarId))

    fetch(url.toString(), { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('获取足迹数据失败')
        return response.json()
      })
      .then((data: FootprintPayload) => {
        const next: FootprintPayload = {
          cities: data.cities || [],
          positions: data.positions || [],
          totalCount: data.totalCount || 0,
          hasNextPage: Boolean(data.hasNextPage),
          summary: data.summary,
        }
        setClientCache(fpKey, next)
        setFpState({ key: fpKey, data: next, error: null })
      })
      .catch((err: Error) => {
        if (err.name === 'AbortError') return
        if (!existing) {
          setFpState({ key: fpKey, data: emptyFootprint(), error: '获取足迹数据失败' })
        }
      })

    return () => controller.abort()
  }, [fpKey, selectedCarId, preset, from, to])

  // 2. 拉取底部抽屉的行程列表（支持按城市过滤与分页加载更多）
  useEffect(() => {
    if (selectedCarId == null) return
    if (page === 1) {
      const existing = getClientCache<{ trips: Trip[]; hasMore: boolean; total: number }>(tripsKey)
      if (existing && existing.ageMs < 20_000) return
    }

    let cancelled = false
    const controller = new AbortController()
    const url = new URL('/api/trips', window.location.origin)
    url.searchParams.set('carId', String(selectedCarId))
    url.searchParams.set('preset', preset)
    if (from) url.searchParams.set('from', from)
    if (to) url.searchParams.set('to', to)
    if (selectedCity) url.searchParams.set('city', selectedCity)
    url.searchParams.set('page', String(page))
    url.searchParams.set('limit', '20')

    fetch(url.toString(), { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: PaginatedTrips | null) => {
        if (cancelled || !data) return
        setTripsState((prev) => {
          const merged =
            page === 1 || prev.key !== tripsKey ? data.trips : [...prev.trips, ...data.trips]
          const nextState = {
            key: tripsKey,
            trips: merged,
            hasMore: Boolean(data.hasMore),
            total: Number(data.total || 0),
          }
          if (page === 1) {
            setClientCache(tripsKey, {
              trips: merged,
              hasMore: nextState.hasMore,
              total: nextState.total,
            })
          }
          return nextState
        })
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingMore(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [tripsKey, selectedCarId, preset, from, to, selectedCity, page])

  const fpData = cachedFp ?? (fpState.key === fpKey ? fpState.data : emptyFootprint())
  const fpLoaded = selectedCarId != null && (Boolean(cachedFp) || fpState.key === fpKey)
  const { positions } = fpData

  // 防御性按城市名去重合并，确保同一城市绝对只渲染一个标签
  const cities = useMemo(() => {
    const map = new Map<string, CityPinItem>()
    for (const raw of fpData.cities || []) {
      const name = (raw.city || '').trim()
      if (!name) continue
      const existing = map.get(name)
      if (!existing) {
        map.set(name, { ...raw, city: name })
      } else {
        const totalVisits = existing.visit_count + raw.visit_count
        const w1 = existing.visit_count / Math.max(1, totalVisits)
        const w2 = raw.visit_count / Math.max(1, totalVisits)
        map.set(name, {
          ...existing,
          visit_count: totalVisits,
          total_km: Number((existing.total_km + raw.total_km).toFixed(1)),
          latitude: existing.latitude * w1 + raw.latitude * w2,
          longitude: existing.longitude * w1 + raw.longitude * w2,
        })
      }
    }
    return Array.from(map.values()).sort((a, b) => b.visit_count - a.visit_count)
  }, [fpData.cities])

  // 桌面端滚轮转横向滚动（非 passive 监听以阻止垂直页面抖动）
  useEffect(() => {
    const strip = cityStripRef.current
    if (!strip) return
    const handleWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && strip.scrollWidth > strip.clientWidth) {
        event.preventDefault()
        strip.scrollLeft += event.deltaY
      }
    }
    strip.addEventListener('wheel', handleWheel, { passive: false })
    return () => strip.removeEventListener('wheel', handleWheel)
  }, [cities.length])

  // 选中城市变化时，自动将对应标签滚入可见区域
  useEffect(() => {
    if (!selectedCity) return
    const chip = cityChipRefs.current.get(selectedCity)
    chip?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }, [selectedCity])

  const activeTrips = tripsState.key === tripsKey ? tripsState.trips : cachedTrips?.trips ?? []
  const activeHasMore = tripsState.key === tripsKey ? tripsState.hasMore : cachedTrips?.hasMore ?? false
  const activeTotal = tripsState.key === tripsKey ? tripsState.total : cachedTrips?.total ?? 0

  const selectedCityObj = selectedCity ? cities.find((c) => c.city === selectedCity) ?? null : null
  const cityCount = cities.length
  const totalTripCount = selectedCityObj ? selectedCityObj.visit_count : fpData.summary?.tripCount ?? activeTotal
  const totalKm = selectedCityObj
    ? selectedCityObj.total_km
    : fpData.summary?.totalDistanceKm ?? cities.reduce((sum, c) => sum + Number(c.total_km || 0), 0)

  function handleSelectCity(cityName: string) {
    const normalized = cityName.trim()
    const nextCity = selectedCity === normalized ? null : normalized
    setCitySelection({ scope: scopeKey, city: nextCity })
    setPageState({ scope: scopeKey, city: nextCity, page: 1 })
    setLoadingMore(false)
  }

  function handleDateChange() {
    setCitySelection({ scope: scopeKey, city: null })
    setPageState({ scope: scopeKey, city: null, page: 1 })
    setLoadingMore(false)
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden" style={{ backgroundColor: 'var(--canvas-bg)' }}>
      {/* 1. 全屏地图铺底（isolate z-0 约束 Leaflet 内部 pane 层级不遮挡悬浮控件） */}
      <div className="absolute inset-0 z-0 isolate">
        <FootprintMapCanvas
          positions={positions}
          cities={cities}
          viewMode={viewMode}
          selectedCity={selectedCity}
          onSelectCity={handleSelectCity}
          loaded={fpLoaded}
          fitKey={scopeKey}
        />
      </div>

      {/* 2. 顶部悬浮控制栏：左侧视图切换（城市足迹 | 轨迹热力）+ 右侧全局日期筛选胶囊 */}
      <div className="pointer-events-none relative z-10 mx-auto flex max-w-xl flex-col gap-2 px-4 pt-4">
        <div className="flex items-center justify-between gap-2">
          <div className="pointer-events-auto">
            <SegmentedControl
              options={footprintViewModes}
              value={viewMode}
              onChange={setViewMode}
              ariaLabel={t('footprint.modeAria')}
              glass
            />
          </div>

          <div className="pointer-events-auto">
            <DateFilterSheet glass onSelect={handleDateChange} />
          </div>
        </div>

        {/* 选中城市过滤胶囊（只要存在 selectedCity 即可一键清除） */}
        {selectedCity ? (
          <div
            className="pointer-events-auto inline-flex items-center gap-2 self-start rounded-full py-1.5 pl-3 pr-1.5 text-[12px] tabular-nums"
            style={{
              background: 'var(--dock-bg)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              border: '1px solid var(--dock-border)',
            }}
          >
            <span className="font-semibold ink-primary">{selectedCity}</span>
            {selectedCityObj ? (
              <span className="ink-secondary">
                {tPlural('footprint.cityChipStats', selectedCityObj.visit_count, {
                  dist: formatDistanceWithUnit(selectedCityObj.total_km, 0),
                })}
              </span>
            ) : null}
            <button
              type="button"
              aria-label={t('footprint.clearCityAria')}
              onClick={() => {
                setCitySelection({ scope: scopeKey, city: null })
                setPageState({ scope: scopeKey, city: null, page: 1 })
                setLoadingMore(false)
              }}
              className="-my-1 inline-flex h-8 w-8 items-center justify-center rounded-full ink-muted active:opacity-60"
            >
              ✕
            </button>
          </div>
        ) : null}
      </div>

      {/* 3. 底部可上拉行程抽屉（GPU translateY 合成动画，避免 height 重排） */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center">
        <section
          aria-label={t('footprint.drawerAria')}
          className="pointer-events-auto flex w-full max-w-xl flex-col rounded-t-2xl transition-transform duration-300 hairline-t"
          style={{
            height: '74dvh',
            transform: sheetExpanded
              ? 'translateY(0)'
              : 'translateY(calc(74dvh - max(36dvh, 260px)))',
            willChange: 'transform',
            background: 'var(--sheet-bg)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            transitionTimingFunction: 'var(--ease-out-expo)',
          }}
        >
          {/* 顶部拖拽把手与概览栏 */}
          <button
            type="button"
            onClick={() => {
              if (swipedRef.current) {
                swipedRef.current = false
                return
              }
              setSheetExpanded((open) => !open)
            }}
            onTouchStart={(event) => {
              dragStartYRef.current = event.touches[0]?.clientY ?? null
            }}
            onTouchEnd={(event) => {
              const startY = dragStartYRef.current
              const endY = event.changedTouches[0]?.clientY
              dragStartYRef.current = null
              if (startY == null || endY == null) return
              const delta = endY - startY
              if (delta < -28) {
                swipedRef.current = true
                setSheetExpanded(true)
              } else if (delta > 28) {
                swipedRef.current = true
                setSheetExpanded(false)
              }
            }}
            className="w-full shrink-0 px-6 pb-3 pt-2.5 text-left focus:outline-none"
          >
            <div className="mx-auto mb-3 h-1 w-9 rounded-full" style={{ background: 'var(--hairline)' }} />
            <div className="flex items-center justify-between gap-3">
              <div className="truncate text-[14px] font-semibold tabular-nums ink-primary">
                {selectedCity
                  ? t('footprint.cityTripsHeader', { city: selectedCity })
                  : tPlural('footprint.citiesCount', cityCount)}{' '}
                · {tPlural('footprint.tripsCount', totalTripCount)} ·{' '}
                {formatDistanceWithUnit(totalKm, 0)}
              </div>
              <span className="shrink-0 text-[12px] ink-muted">
                {sheetExpanded ? t('common.collapse') : t('common.expand')}
              </span>
            </div>
          </button>

          {/* 快捷城市标签条（横向流畅滚动、阻止抽屉拖拽冒泡、支持桌面滚轮与选中自动滚入视野） */}
          {cities.length > 0 ? (
            <div
              ref={cityStripRef}
              onTouchStart={(event) => event.stopPropagation()}
              onTouchMove={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
              className="no-scrollbar flex shrink-0 flex-nowrap items-center gap-2 overflow-x-auto px-6 pb-2.5"
              style={{ touchAction: 'pan-x', WebkitOverflowScrolling: 'touch' }}
            >
              {cities.map((city) => {
                const isSel = selectedCity === city.city
                return (
                  <button
                    key={city.city}
                    ref={(el) => {
                      if (el) cityChipRefs.current.set(city.city, el)
                      else cityChipRefs.current.delete(city.city)
                    }}
                    type="button"
                    onClick={() => handleSelectCity(city.city)}
                    className="shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-medium tabular-nums transition-opacity active:opacity-70"
                    style={
                      isSel
                        ? { background: 'var(--ink-primary)', color: 'var(--canvas-bg)' }
                        : { background: 'var(--surface-tint)', color: 'var(--ink-secondary)' }
                    }
                  >
                    {city.city} {city.visit_count}
                  </button>
                )
              })}
            </div>
          ) : null}

          {/* 行程列表 */}
          <div
            className="no-scrollbar flex-1 divide-y overflow-y-auto overscroll-y-contain px-6 pb-28"
            style={{ borderColor: 'var(--hairline)' }}
          >
            {activeTrips.length === 0 ? (
              <p className="py-8 text-center text-[12px] ink-muted">
                {fpLoaded ? t('footprint.noTrips') : t('footprint.loading')}
              </p>
            ) : (
              <>
                {activeTrips.map((trip) => {
                  const wh = computeTripWhPerKm(trip)
                  const score = trip.overall_score != null ? Math.round(Number(trip.overall_score)) : null
                  const title =
                    trip.trip_title ||
                    `${trip.start_address || t('common.origin')} → ${trip.end_address || t('common.destination')}`
                  return (
                    <Link
                      key={trip.id}
                      href={`/trip/${trip.id}`}
                      className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3.5 transition-colors hover:bg-[var(--surface-tint)]/60 active:opacity-60"
                      style={{ borderColor: 'var(--hairline)' }}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-medium ink-primary">{title}</div>
                        <div className="mt-0.5 truncate text-[12px] tabular-nums ink-muted">
                          {formatDateTime(trip.start_date, { includeYear: true })} ·{' '}
                          {formatDuration(trip.duration_min)}
                          {wh != null ? ` · ${formatEfficiencyWithUnit(wh)}` : ''}
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <div className="text-[14px] font-medium ink-primary">
                          {formatDistanceWithUnit(Number(trip.distance || 0), 1)}
                        </div>
                        {score != null ? (
                          <div className="mt-0.5 text-[12px] ink-muted">
                            {t('footprint.scoreShort', { score })}
                          </div>
                        ) : null}
                      </div>
                    </Link>
                  )
                })}

                {activeHasMore ? (
                  <div className="py-4 text-center">
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => {
                        if (loadingMore) return
                        setLoadingMore(true)
                        setPageState({ scope: scopeKey, city: selectedCity, page: page + 1 })
                      }}
                      className="btn-secondary min-h-[36px] rounded-full px-4 py-1.5 text-[12px] font-medium active:opacity-70"
                    >
                      {loadingMore ? t('common.loading') : t('footprint.loadMore')}
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
