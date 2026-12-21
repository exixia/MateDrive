'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import DateFilterSheet from '@/components/DateFilterSheet'
import FootprintMapCanvas, {
  type CityConnectionItem,
  type CityPinItem,
} from '@/components/FootprintMapCanvas'
import { formatCityDisplayName } from '@/components/maps/shared'
import { usePreferences } from '@/components/PreferencesProvider'
import SegmentedControl from '@/components/SegmentedControl'
import { useAnimatedNumber } from '@/hooks/use-animated-number'
import { withBasePath } from '@/lib/base-path'
import { getClientCache, setClientCache } from '@/lib/client-cache'
import type { PaginatedTrips, Position, Trip, TripSortOrder } from '@/lib/database'
import { formatDuration } from '@/lib/utils'

interface FootprintPayload {
  cities: CityPinItem[]
  connections: CityConnectionItem[]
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
    connections: [],
    positions: [],
    totalCount: 0,
    hasNextPage: false,
    summary: { cityCount: 0, tripCount: 0, totalDistanceKm: 0 },
  }
}

function formatProvinceLabel(raw: string | undefined): string {
  const trimmed = (raw || '').trim()
  if (!trimmed) return ''
  if (/[\u4e00-\u9fa5]/.test(trimmed)) {
    return trimmed.replace(/(回族|壮族|维吾尔)?自治区$|特别行政区$|[省市]$/, '') || trimmed
  }
  return trimmed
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
    locale,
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
  const sortOptions: ReadonlyArray<{ value: TripSortOrder; label: string }> = [
    { value: 'newest', label: t('footprint.sortNewest') },
    { value: 'longest', label: t('footprint.sortLongest') },
    { value: 'oldest', label: t('footprint.sortOldest') },
  ]
  const scopeKey = `${selectedCarId ?? ''}|${preset}|${from}|${to}`
  const [viewMode, setViewMode] = useState<'cities' | 'heat'>('cities')
  const [citySelection, setCitySelection] = useState<{ scope: string; city: string | null }>({
    scope: scopeKey,
    city: null,
  })
  const [provinceSelection, setProvinceSelection] = useState<{
    scope: string
    province: string | null
  }>({
    scope: scopeKey,
    province: null,
  })
  const [sortOrder, setSortOrder] = useState<TripSortOrder>('newest')
  const [sortMenuOpen, setSortMenuOpen] = useState(false)
  const [sortMenuPos, setSortMenuPos] = useState<{ top: number; right: number }>({
    top: 120,
    right: 24,
  })
  const [sheetExpanded, setSheetExpanded] = useState(false)
  const [pageState, setPageState] = useState<{
    scope: string
    city: string | null
    sort: TripSortOrder
    page: number
  }>({
    scope: scopeKey,
    city: null,
    sort: 'newest',
    page: 1,
  })
  const [loadingMore, setLoadingMore] = useState(false)
  const dragStartYRef = useRef<number | null>(null)
  const swipedRef = useRef(false)
  const cityStripRef = useRef<HTMLDivElement>(null)
  const cityChipRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const sortTriggerRef = useRef<HTMLButtonElement>(null)

  const selectedCity = citySelection.scope === scopeKey ? citySelection.city : null
  const selectedProvince =
    provinceSelection.scope === scopeKey ? provinceSelection.province : null
  const page =
    pageState.scope === scopeKey && pageState.city === selectedCity && pageState.sort === sortOrder
      ? pageState.page
      : 1

  const updateSortMenuPos = useCallback(() => {
    const el = sortTriggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const right = Math.max(12, Math.round(window.innerWidth - rect.right))
    const top = Math.round(rect.bottom + 8)
    setSortMenuPos({ top, right })
  }, [])

  useEffect(() => {
    if (!sortMenuOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSortMenuOpen(false)
    }
    const onReposition = () => updateSortMenuPos()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onReposition)
    window.addEventListener('scroll', onReposition, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onReposition)
      window.removeEventListener('scroll', onReposition, true)
    }
  }, [sortMenuOpen, updateSortMenuPos])

  const fpKey = `footprint-v7:${locale}:${scopeKey}`
  const cachedFp = getClientCache<FootprintPayload>(fpKey)?.data
  const [fpState, setFpState] = useState<{ key: string; data: FootprintPayload; error: string | null }>(() => ({
    key: fpKey,
    data: cachedFp ?? emptyFootprint(),
    error: null,
  }))

  const tripsKey = `fp-trips-v3:${locale}:${scopeKey}|${selectedCity ?? ''}|${sortOrder}`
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
    const url = new URL(withBasePath('/api/footprint'), window.location.origin)
    url.searchParams.set('type', 'full')
    url.searchParams.set('page', '1')
    url.searchParams.set('limit', '1500')
    url.searchParams.set('preset', preset)
    if (from) url.searchParams.set('from', from)
    if (to) url.searchParams.set('to', to)
    url.searchParams.set('carId', String(selectedCarId))

    fetch(url.toString(), { cache: 'no-store', signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('获取足迹数据失败')
        return response.json()
      })
      .then((data: FootprintPayload) => {
        const next: FootprintPayload = {
          cities: data.cities || [],
          connections: data.connections || [],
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
    const url = new URL(withBasePath('/api/trips'), window.location.origin)
    url.searchParams.set('carId', String(selectedCarId))
    url.searchParams.set('preset', preset)
    if (from) url.searchParams.set('from', from)
    if (to) url.searchParams.set('to', to)
    if (selectedCity) url.searchParams.set('city', selectedCity)
    url.searchParams.set('sort', sortOrder)
    url.searchParams.set('page', String(page))
    url.searchParams.set('limit', '20')

    fetch(url.toString(), { cache: 'no-store', signal: controller.signal })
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
  }, [tripsKey, selectedCarId, preset, from, to, selectedCity, sortOrder, page])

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

  const provinceOptions = useMemo(() => {
    const map = new Map<string, { label: string; cityCount: number; visitCount: number }>()
    for (const c of cities) {
      const label = formatProvinceLabel(c.province)
      if (!label) continue
      const prev = map.get(label)
      if (!prev) {
        map.set(label, { label, cityCount: 1, visitCount: c.visit_count })
      } else {
        prev.cityCount += 1
        prev.visitCount += c.visit_count
      }
    }
    return Array.from(map.values()).sort((a, b) => b.visitCount - a.visitCount)
  }, [cities])

  const showProvinceStrip = provinceOptions.length > 1
  const effectiveProvince =
    showProvinceStrip &&
    selectedProvince &&
    provinceOptions.some((p) => p.label === selectedProvince)
      ? selectedProvince
      : null

  const visibleCities = useMemo(() => {
    if (!effectiveProvince) return cities
    return cities.filter((c) => formatProvinceLabel(c.province) === effectiveProvince)
  }, [cities, effectiveProvince])

  // 选中省份时：飞线/走廊保留所有「进出该省」及省内直连路线，点位保留本省城市与直连外省端点（防止飞线悬空），
  // 但地图视野聚焦与热力核心严格锁定在本省城市（mapFocusCities）避免被跨省长飞线拉回全国。
  const { mapCities, mapFocusCities, mapConnections, mapFitKey } = useMemo(() => {
    if (!effectiveProvince) {
      return {
        mapCities: cities,
        mapFocusCities: cities,
        mapConnections: fpData.connections,
        mapFitKey: scopeKey,
      }
    }
    const provinceCitySet = new Set(visibleCities.map((c) => c.city))
    const filteredConnections = (fpData.connections || []).filter(
      (conn) => provinceCitySet.has(conn.from) || provinceCitySet.has(conn.to)
    )
    const neededCitySet = new Set(provinceCitySet)
    for (const conn of filteredConnections) {
      neededCitySet.add(conn.from)
      neededCitySet.add(conn.to)
    }
    // 本省城市排在前（优先获得标签与中心枢纽权重），直连外省端点跟在后（仅承接跨省飞线落地）
    const linkedOutsideCities = cities.filter(
      (c) => !provinceCitySet.has(c.city) && neededCitySet.has(c.city)
    )
    return {
      mapCities: [...visibleCities, ...linkedOutsideCities],
      mapFocusCities: visibleCities,
      mapConnections: filteredConnections,
      mapFitKey: `${scopeKey}:p:${effectiveProvince}`,
    }
  }, [effectiveProvince, cities, visibleCities, fpData.connections, scopeKey])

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
  const animatedTripCount = useAnimatedNumber(fpLoaded ? totalTripCount : null, 220)
  const animatedTotalKm = useAnimatedNumber(fpLoaded ? totalKm : null, 220)
  const displayTripCount = animatedTripCount != null ? Math.round(animatedTripCount) : totalTripCount
  const displayTotalKm = animatedTotalKm != null ? animatedTotalKm : totalKm

  function handleSelectProvince(nextProvince: string | null) {
    const resolved = effectiveProvince === nextProvince ? null : nextProvince
    setProvinceSelection({ scope: scopeKey, province: resolved })
    if (resolved && selectedCity) {
      const curCityObj = cities.find((c) => c.city === selectedCity)
      if (!curCityObj || formatProvinceLabel(curCityObj.province) !== resolved) {
        setCitySelection({ scope: scopeKey, city: null })
        setPageState({ scope: scopeKey, city: null, sort: sortOrder, page: 1 })
        setLoadingMore(false)
      }
    }
  }

  function handleSelectCity(cityName: string) {
    const normalized = cityName.trim()
    const nextCity = selectedCity === normalized ? null : normalized
    if (nextCity && effectiveProvince) {
      const target = cities.find((c) => c.city === nextCity)
      const targetProv = formatProvinceLabel(target?.province)
      if (targetProv && targetProv !== effectiveProvince) {
        setProvinceSelection({ scope: scopeKey, province: targetProv })
      }
    }
    setCitySelection({ scope: scopeKey, city: nextCity })
    setPageState({ scope: scopeKey, city: nextCity, sort: sortOrder, page: 1 })
    setLoadingMore(false)
  }

  function handleSelectSort(nextSort: TripSortOrder) {
    setSortMenuOpen(false)
    if (nextSort === sortOrder) return
    setSortOrder(nextSort)
    setPageState({ scope: scopeKey, city: selectedCity, sort: nextSort, page: 1 })
    setLoadingMore(false)
  }

  function handleDateChange() {
    setCitySelection({ scope: scopeKey, city: null })
    setPageState({ scope: scopeKey, city: null, sort: sortOrder, page: 1 })
    setLoadingMore(false)
  }

  const activeSortLabel =
    sortOptions.find((option) => option.value === sortOrder)?.label ?? t('footprint.sortNewest')

  const sortPopover =
    sheetExpanded && sortMenuOpen && typeof document !== 'undefined'
      ? createPortal(
          <div className="fixed inset-0 z-[100]" role="presentation">
            <div
              className="fixed inset-0"
              aria-hidden="true"
              onClick={() => setSortMenuOpen(false)}
            />
            <div
              role="menu"
              aria-label={t('footprint.sortAria')}
              className="fixed w-[156px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl py-1"
              style={{
                top: `${sortMenuPos.top}px`,
                right: `${sortMenuPos.right}px`,
                background: 'var(--dock-bg)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
                border: '1px solid var(--dock-border)',
                boxShadow: 'var(--dock-shadow)',
              }}
            >
              <div className="divide-y" style={{ borderColor: 'var(--hairline)' }}>
                {sortOptions.map((option) => {
                  const selected = sortOrder === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      onClick={() => handleSelectSort(option.value)}
                      className={`flex min-h-[38px] w-full items-center justify-between px-3.5 py-2 text-left text-[13px] transition-colors hover:bg-[var(--surface-tint)]/60 active:bg-[var(--surface-tint)] ${
                        selected ? 'font-semibold ink-primary' : 'font-normal ink-secondary'
                      }`}
                      style={{ borderColor: 'var(--hairline)' }}
                    >
                      <span>{option.label}</span>
                      {selected ? (
                        <svg
                          className="h-3.5 w-3.5 shrink-0"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="var(--accent-sky)"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M20 6 9 17l-5-5" />
                        </svg>
                      ) : null}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>,
          document.body
        )
      : null

  return (
    <div className="relative h-dvh w-full overflow-hidden" style={{ backgroundColor: 'var(--canvas-bg)' }}>
      {/* 1. 全屏地图铺底（isolate z-0 约束 Leaflet 内部 pane 层级不遮挡悬浮控件） */}
      <div className="absolute inset-0 z-0 isolate">
        <FootprintMapCanvas
          positions={positions}
          cities={mapCities}
          focusCities={mapFocusCities}
          connections={mapConnections}
          viewMode={viewMode}
          selectedCity={selectedCity}
          onSelectCity={handleSelectCity}
          loaded={fpLoaded}
          fitKey={mapFitKey}
        />
      </div>

      {/* 2. 顶部悬浮控制栏：左侧视图切换（城市足迹 | 轨迹热力）+ 右侧全局日期筛选胶囊 */}
      <div className="pointer-events-none relative z-10 mx-auto flex max-w-xl flex-col gap-2 px-4 pt-[max(16px,calc(env(safe-area-inset-top)+8px))]">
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
            className="pointer-events-auto inline-flex items-center gap-2 self-start rounded-full py-1.5 pl-3.5 pr-1.5 text-[13px] tabular-nums"
            style={{
              background: 'var(--dock-bg)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              border: '1px solid var(--dock-border)',
            }}
          >
            <span className="font-semibold ink-primary">{formatCityDisplayName(selectedCity)}</span>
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
                setPageState({ scope: scopeKey, city: null, sort: sortOrder, page: 1 })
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
          className="pointer-events-auto flex w-full max-w-xl flex-col rounded-t-2xl transition-transform hairline-t"
          style={{
            height: '74dvh',
            transform: sheetExpanded
              ? 'translateY(0)'
              : 'translateY(calc(74dvh - max(36dvh, 260px)))',
            willChange: 'transform',
            background: 'var(--sheet-bg)',
            boxShadow: 'var(--sheet-highlight)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            transitionDuration: 'var(--dur-sheet)',
            transitionTimingFunction: 'var(--ease-spring-soft)',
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
              setSheetExpanded((open) => {
                if (open) setSortMenuOpen(false)
                return !open
              })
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
                setSortMenuOpen(false)
                setSheetExpanded(false)
              }
            }}
            className="w-full shrink-0 px-6 pb-2.5 pt-2.5 text-left focus:outline-none"
          >
            <div className="mx-auto mb-3 h-1 w-9 rounded-full" style={{ background: 'var(--hairline)' }} />
            <div className="flex items-center justify-between gap-2">
              <div className="truncate text-[14px] font-semibold tabular-nums ink-primary">
                {selectedCity
                  ? t('footprint.cityTripsHeader', { city: formatCityDisplayName(selectedCity) })
                  : tPlural('footprint.citiesCount', cityCount)}{' '}
                · {tPlural('footprint.tripsCount', displayTripCount)} ·{' '}
                {formatDistanceWithUnit(displayTotalKm, 0)}
              </div>
              <span className="-my-1 inline-flex shrink-0 items-center gap-1 py-1.5 pl-3 text-sm font-medium ink-secondary">
                <span>{sheetExpanded ? t('common.collapse') : t('common.expand')}</span>
                <svg
                  className="h-3.5 w-3.5 shrink-0 transition-transform duration-200"
                  style={{
                    transform: sheetExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                    transitionTimingFunction: 'var(--ease-spring-snappy)',
                  }}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m18 15-6-6-6 6" />
                </svg>
              </span>
            </div>
          </button>

          {/* 两级筛选条：多省/州时显示「省/州 → 市/县」轻量横向胶囊 + 展开态排序切换 */}
          {cities.length > 0 || sheetExpanded ? (
            <div
              onTouchStart={(event) => event.stopPropagation()}
              onTouchMove={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
              className={`flex shrink-0 flex-col gap-2 px-6 ${
                sheetExpanded ? 'pb-2.5 hairline-b' : 'pb-2'
              }`}
            >
              {showProvinceStrip ? (
                <div
                  className="no-scrollbar flex flex-nowrap items-center gap-4 overflow-x-auto"
                  style={{ touchAction: 'pan-x', WebkitOverflowScrolling: 'touch' }}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectProvince(null)}
                    className={`relative shrink-0 whitespace-nowrap pb-1.5 text-[14px] leading-5 transition-colors active:opacity-70 ${
                      effectiveProvince == null ? 'font-semibold ink-primary' : 'font-normal ink-muted'
                    }`}
                  >
                    {t('date.all')}
                    {effectiveProvince == null ? (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full"
                        style={{ background: 'var(--accent-sky)' }}
                      />
                    ) : null}
                  </button>
                  {provinceOptions.map((prov) => {
                    const isProvSel = effectiveProvince === prov.label
                    return (
                      <button
                        key={prov.label}
                        type="button"
                        onClick={() => handleSelectProvince(prov.label)}
                        className={`relative shrink-0 whitespace-nowrap pb-1.5 text-[14px] leading-5 tabular-nums transition-colors active:opacity-70 ${
                          isProvSel ? 'font-semibold ink-primary' : 'font-normal ink-muted'
                        }`}
                      >
                        {prov.label}
                        {isProvSel ? (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-0 left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full"
                            style={{ background: 'var(--accent-sky)' }}
                          />
                        ) : null}
                      </button>
                    )
                  })}
                </div>
              ) : null}

              <div className="flex items-center gap-2">
                {visibleCities.length > 0 ? (
                  <div
                    ref={cityStripRef}
                    className="no-scrollbar flex min-w-0 flex-1 flex-nowrap items-center gap-4 overflow-x-auto"
                    style={{ touchAction: 'pan-x', WebkitOverflowScrolling: 'touch' }}
                  >
                    {visibleCities.map((city) => {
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
                          className={`inline-flex shrink-0 items-baseline whitespace-nowrap text-[13.5px] leading-5 tabular-nums transition-colors active:opacity-70 ${
                            isSel ? 'font-semibold ink-primary' : 'font-normal ink-secondary'
                          }`}
                        >
                          <span className="relative inline-block pb-1.5">
                            {formatCityDisplayName(city.city)}
                            {isSel ? (
                              <span
                                aria-hidden="true"
                                className="absolute bottom-0 left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full"
                                style={{ background: '#F97316' }}
                              />
                            ) : null}
                          </span>
                          <span className="ml-1 pb-1.5 text-[12px] ink-muted">
                            {city.visit_count}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                ) : null}

                {sheetExpanded ? (
                  <button
                    ref={sortTriggerRef}
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={sortMenuOpen}
                    aria-label={t('footprint.sortAria')}
                    onClick={() => {
                      if (!sortMenuOpen) updateSortMenuPos()
                      setSortMenuOpen((open) => !open)
                    }}
                    className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap border-l pl-2.5 pb-1.5 text-[13px] font-medium leading-5 ink-secondary transition-colors hover:ink-primary active:opacity-70"
                    style={{ borderColor: 'var(--hairline)' }}
                  >
                    <span>{activeSortLabel}</span>
                    <span className="text-[10px] ink-muted" aria-hidden="true">
                      {sortMenuOpen ? '▴' : '▾'}
                    </span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* 行程列表 */}
          <div
            className="no-scrollbar flex-1 divide-y overflow-y-auto overscroll-contain px-6 pt-2 scroll-pt-2 pb-[calc(7rem+env(safe-area-inset-bottom))]"
            style={{ borderColor: 'var(--hairline)' }}
          >
            {activeTrips.length === 0 ? (
              <p className="py-8 text-center text-[13px] ink-muted">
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
                      className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3.5 transition-[background-color,opacity,transform] duration-150 hover:bg-[var(--surface-tint)]/60 active:scale-[0.99] active:opacity-75"
                      style={{ borderColor: 'var(--hairline)' }}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-medium ink-primary">{title}</div>
                        <div className="mt-1 truncate text-[13px] tabular-nums ink-muted">
                          {formatDateTime(trip.start_date, { includeYear: true })} ·{' '}
                          {formatDuration(trip.duration_min)}
                          {wh != null ? ` · ${formatEfficiencyWithUnit(wh)}` : ''}
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <div className="text-[15px] font-medium ink-primary">
                          {formatDistanceWithUnit(Number(trip.distance || 0), 1)}
                        </div>
                        {score != null ? (
                          <div className="mt-1 text-[13px] ink-muted">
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
                        setPageState({
                          scope: scopeKey,
                          city: selectedCity,
                          sort: sortOrder,
                          page: page + 1,
                        })
                      }}
                      className="btn-secondary min-h-[38px] rounded-full px-4 py-1.5 text-[13px] font-medium active:opacity-70"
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
      {sortPopover}
    </div>
  )
}
