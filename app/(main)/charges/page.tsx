'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import DateFilterSheet from '@/components/DateFilterSheet'
import { usePreferences } from '@/components/PreferencesProvider'
import SegmentedControl from '@/components/SegmentedControl'
import Stat, { DurationValue } from '@/components/Stat'
import { useAnimatedNumber } from '@/hooks/use-animated-number'
import { useCachedFetch } from '@/hooks/use-cached-fetch'
import type { GlobalDatePreset } from '@/hooks/use-date-range'
import { useSelectedCar } from '@/hooks/use-selected-car'
import { formatDuration } from '@/lib/utils'
import type { BatteryHealthSummary, ChargeRecord, ChargesResponse } from '@/lib/vehicle-data'

type ChargeSortOrder = 'newest' | 'energy' | 'oldest'

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value == null) return ''
  let str = String(value)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function ChargesPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { carId, car } = useSelectedCar()
  const [dateRange, setDateRange] = useState<{ preset: GlobalDatePreset; from: string; to: string }>({
    preset: 'all',
    from: '',
    to: '',
  })
  const { preset, from, to } = dateRange
  const [sortOrder, setSortOrder] = useState<ChargeSortOrder>('newest')
  const [sortMenuOpen, setSortMenuOpen] = useState(false)
  const [sortMenuPos, setSortMenuPos] = useState<{ top: number; right: number }>({
    top: 120,
    right: 24,
  })
  const sortTriggerRef = useRef<HTMLButtonElement>(null)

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
  const {
    t,
    tPlural,
    currency,
    distanceUnit,
    convertDistance,
    formatDistanceWithUnit,
    formatCurrency,
    formatDateTime,
    formatDate,
  } = usePreferences()

  const chargeSubTabs = [
    { value: 'records' as const, label: t('charges.tabRecords') },
    { value: 'health' as const, label: t('charges.tabHealth') },
  ]

  const subTab: 'records' | 'health' = searchParams.get('tab') === 'health' ? 'health' : 'records'

  const [selectedBarState, setSelectedBarState] = useState<{ key: string; idx: number | null }>({
    key: '',
    idx: null,
  })
  const [selectedHealthState, setSelectedHealthState] = useState<{ key: string; idx: number | null }>({
    key: '',
    idx: null,
  })

  const chargesKey = carId != null ? `charges-v3:${carId}:${preset}:${from}:${to}` : null
  const chargesUrl =
    carId != null && subTab === 'records'
      ? `/api/charges?${new URLSearchParams({ carId: String(carId), preset, from, to })}`
      : null
  const healthKey = carId != null ? `battery-health-v2:${carId}` : null
  const healthUrl =
    carId != null && subTab === 'health' ? `/api/battery-health?carId=${carId}` : null

  const {
    data: chargesData,
    error: chargesError,
    retry: retryCharges,
  } = useCachedFetch<ChargesResponse>(chargesKey, chargesUrl, 20_000)

  const animatedPricedCost = useAnimatedNumber(
    chargesData && chargesData.pricedCount > 0 ? chargesData.pricedCost : null,
    220
  )
  const animatedTotalKwh = useAnimatedNumber(chargesData ? chargesData.totalKwh : null, 220)
  const animatedAvgCostPerKwh = useAnimatedNumber(chargesData?.avgCostPerKwh ?? null, 220)

  const {
    data: healthData,
    error: healthError,
    retry: retryHealth,
  } = useCachedFetch<BatteryHealthSummary>(healthKey, healthUrl, 60_000)

  const animatedFullRangeKm = useAnimatedNumber(healthData?.currentFullRangeKm ?? null, 220)
  const animatedHealthPct = useAnimatedNumber(healthData?.healthPct ?? null, 220)
  const animatedDegradationPct = useAnimatedNumber(healthData?.degradationPct ?? null, 220)

  const selectedBarIdx = selectedBarState.key === (chargesKey ?? '') ? selectedBarState.idx : null
  const selectedHealthIdx = selectedHealthState.key === (healthKey ?? '') ? selectedHealthState.idx : null

  function switchSubTab(next: 'records' | 'health') {
    if (next === 'health') {
      router.replace('/charges?tab=health', { scroll: false })
    } else {
      router.replace('/charges', { scroll: false })
    }
  }

  const [listPage, setListPage] = useState<{ key: string; count: number }>({
    key: '',
    count: 40,
  })
  const records = useMemo(() => chargesData?.records ?? [], [chargesData?.records])
  const sortedRecords = useMemo(() => {
    if (sortOrder === 'newest') return records
    const copy = [...records]
    if (sortOrder === 'oldest') {
      copy.sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())
    } else if (sortOrder === 'energy') {
      copy.sort((a, b) => {
        const diff = (b.energyKwh ?? -1) - (a.energyKwh ?? -1)
        if (diff !== 0) return diff
        return new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
      })
    }
    return copy
  }, [records, sortOrder])
  const listPageKey = `${chargesKey ?? ''}:${sortOrder}`
  const visibleCount = listPage.key === listPageKey ? listPage.count : 40
  const visibleRecords = useMemo(
    () => sortedRecords.slice(0, visibleCount),
    [sortedRecords, visibleCount]
  )
  const remainingCount = Math.max(0, sortedRecords.length - visibleRecords.length)

  if (subTab === 'health') {
    const points = healthData?.points ?? []
    const activeIdx =
      selectedHealthIdx != null && selectedHealthIdx < points.length
        ? selectedHealthIdx
        : Math.max(0, points.length - 1)
    const activePt = points[activeIdx] ?? null

    const minSoh = points.length > 0 ? Math.max(60, Math.floor(Math.min(...points.map((p) => p.healthPct)) - 2)) : 90
    const maxSoh = points.length > 0 ? Math.min(101, Math.ceil(Math.max(...points.map((p) => p.healthPct)) + 0.5)) : 100.5
    const spanSoh = Math.max(2, maxSoh - minSoh)

    const coords = points.map((p, i) => {
      const x = points.length <= 1 ? 160 : 14 + (i / (points.length - 1)) * 292
      const y = 16 + ((maxSoh - p.healthPct) / spanSoh) * 84
      return { ...p, x, y, i }
    })
    const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
    const validOdos = points
      .map((p) => p.odometerKm)
      .filter((v): v is number => v != null && v > 0)
    const firstOdo = validOdos[0] ?? 0
    const lastOdo = validOdos[validOdos.length - 1] ?? healthData?.currentOdometerKm ?? 0
    const midOdo = Math.round((firstOdo + lastOdo) / 2)

    const formatYm = (iso: string) =>
      formatDate(iso, { year: 'numeric', month: '2-digit', day: undefined })

    return (
      <div className="page-enter pt-5">
        <div className="flex items-center justify-between">
          <SegmentedControl
            options={chargeSubTabs}
            value="health"
            onChange={switchSubTab}
            ariaLabel={t('charges.viewSwitchAria')}
          />
        </div>

        {/* 电池健康三列摘要 */}
        <div className="mt-6 grid grid-cols-3 gap-2 pb-1 tabular-nums">
          <Stat
            label={t('health.soh')}
            value={
              healthData?.healthPct != null
                ? (animatedHealthPct ?? healthData.healthPct).toFixed(1)
                : '—'
            }
            unit={healthData?.healthPct != null ? '%' : undefined}
            accentColor="var(--accent-green-text)"
            inheritUnitColor
          />
          <Stat
            label={t('health.estFullRange')}
            value={
              healthData?.currentFullRangeKm != null
                ? Math.round(convertDistance(animatedFullRangeKm ?? healthData.currentFullRangeKm))
                : '—'
            }
            unit={healthData?.currentFullRangeKm != null ? distanceUnit : undefined}
            sub={t('health.baseline', {
              value:
                healthData?.baselineFullRangeKm != null
                  ? formatDistanceWithUnit(healthData.baselineFullRangeKm, 0)
                  : '—',
            })}
            align="center"
          />
          <Stat
            label={t('health.degradation')}
            value={
              healthData?.degradationPct != null
                ? `\u2212${(animatedDegradationPct ?? healthData.degradationPct).toFixed(1)}`
                : '—'
            }
            unit={healthData?.degradationPct != null ? '%' : undefined}
            sub={lastOdo > 0 ? formatDistanceWithUnit(lastOdo, 0) : '—'}
            align="right"
            accentColor="var(--ink-secondary)"
          />
        </div>
        <p className="mt-2.5 text-[12px] leading-relaxed ink-muted">
          {t('health.estimationNote')}
        </p>

        {/* 交互式衰减曲线 */}
        <div className="mt-5 pb-5 hairline-b">
          {healthError && !healthData ? (
            <div className="py-10 text-center">
              <button
                type="button"
                onClick={retryHealth}
                className="inline-flex min-h-[36px] items-center gap-1 px-3 text-[14px] ink-secondary active:opacity-60"
              >
                <span>{t('common.loadFailed')} ·</span>
                <span style={{ color: 'var(--accent-sky)' }}>{t('common.tapToRetry')}</span>
              </button>
            </div>
          ) : points.length < 2 ? (
            <p className="py-10 text-center text-[14px] ink-muted">
              {healthData ? t('health.insufficientSamples') : t('health.loading')}
            </p>
          ) : (
            <>
              <div className="mb-2 flex items-center justify-between text-[12px] tabular-nums">
                <span className="font-medium ink-secondary">
                  {activePt
                    ? `${formatYm(activePt.date)}${
                        activePt.odometerKm != null
                          ? ` · ${formatDistanceWithUnit(activePt.odometerKm, 0)}`
                          : ''
                      }`
                    : ''}
                </span>
                <span className="font-semibold" style={{ color: 'var(--accent-green-text)' }}>
                  {activePt
                    ? t('health.pointSummary', {
                        pct: activePt.healthPct.toFixed(1),
                        range: formatDistanceWithUnit(activePt.fullRangeKm, 0),
                      })
                    : ''}
                </span>
              </div>
              <svg viewBox="0 0 320 116" className="w-full" fill="none" role="img" aria-label={t('health.chartAria')}>
                <line x1="14" y1="20" x2="306" y2="20" stroke="var(--hairline)" strokeDasharray="3 3" />
                <line x1="14" y1="58" x2="306" y2="58" stroke="var(--hairline)" strokeDasharray="3 3" />
                <line x1="14" y1="96" x2="306" y2="96" stroke="var(--hairline)" strokeDasharray="3 3" />
                <path
                  d={pathD}
                  stroke="var(--accent-green)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {coords.map((c) => {
                  const isSel = c.i === activeIdx
                  const label = t('health.pointAria', {
                    date: formatYm(c.date),
                    pct: c.healthPct.toFixed(1),
                    range: formatDistanceWithUnit(c.fullRangeKm, 0),
                  })
                  return (
                    <g
                      key={c.i}
                      role="button"
                      tabIndex={0}
                      aria-label={label}
                      aria-pressed={isSel}
                      className="cursor-pointer"
                      onClick={() => setSelectedHealthState({ key: healthKey ?? '', idx: c.i })}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          setSelectedHealthState({ key: healthKey ?? '', idx: c.i })
                        }
                      }}
                    >
                      <circle cx={c.x} cy={c.y} r="14" fill="transparent" />
                      <circle
                        cx={c.x}
                        cy={c.y}
                        r={isSel ? 4.5 : 3}
                        fill={isSel ? 'var(--accent-green)' : 'var(--canvas-bg)'}
                        stroke="var(--accent-green)"
                        strokeWidth="2"
                      />
                    </g>
                  )
                })}
              </svg>
              <div className="mt-1 flex justify-between text-[12px] tabular-nums ink-muted">
                <span>{formatDistanceWithUnit(firstOdo, 0)}</span>
                <span>{formatDistanceWithUnit(midOdo, 0)}</span>
                <span>{formatDistanceWithUnit(lastOdo, 0)}</span>
              </div>
            </>
          )}
        </div>

        {/* 近期高电量校准样本 */}
        <div className="mt-4">
          <div className="mb-2 text-[12px] font-medium ink-secondary">
            {t('health.recentSamplesTitle')}
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--hairline)' }}>
            {(healthData?.recentSamples ?? []).length === 0 ? (
              <p className="py-6 text-center text-[14px] ink-muted">{t('health.noSamples')}</p>
            ) : (
              (healthData?.recentSamples ?? []).map((sample, idx) => (
                <div
                  key={`${sample.date}-${idx}`}
                  className="flex items-center justify-between py-3 text-[14px] tabular-nums"
                  style={{ borderColor: 'var(--hairline)' }}
                >
                  <div>
                    <span className="font-medium ink-primary">{formatYm(sample.date)}</span>
                    <span className="ml-2 text-[12px] ink-muted">
                      {sample.odometerKm != null ? formatDistanceWithUnit(sample.odometerKm, 0) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="font-medium ink-primary">{sample.healthPct.toFixed(1)}%</span>
                    <span className="ml-2 text-[12px] ink-muted">
                      {formatDistanceWithUnit(sample.fullRangeKm, 0)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    )
  }

  // 充电记录子页
  const isLoaded = chargesData != null

  const sortOptions: ReadonlyArray<{ value: ChargeSortOrder; label: string }> = [
    { value: 'newest', label: t('charges.sortNewest') },
    { value: 'energy', label: t('charges.sortMostEnergy') },
    { value: 'oldest', label: t('charges.sortOldest') },
  ]
  const activeSortLabel =
    sortOptions.find((item) => item.value === sortOrder)?.label ?? t('charges.sortNewest')
  const totalKwh = chargesData?.totalKwh ?? 0
  const sessionCount = chargesData?.sessionCount ?? 0
  const totalDurationMin = chargesData?.totalDurationMin ?? 0
  const acKwh = chargesData?.acKwh ?? 0
  const dcKwh = chargesData?.dcKwh ?? 0
  const pricedCost = chargesData?.pricedCost ?? 0
  const pricedCount = chargesData?.pricedCount ?? 0
  const avgCostPerKwh = chargesData?.avgCostPerKwh ?? null
  const unpricedCount = chargesData?.unpricedCount ?? 0
  const unpricedEnergyKwh = chargesData?.unpricedEnergyKwh ?? 0
  const acDcSum = acKwh + dcKwh
  const acPct = acDcSum > 0 ? Math.round((acKwh / acDcSum) * 100) : 0
  const dcPct = acDcSum > 0 ? 100 - acPct : 0

  const buckets = chargesData?.chartBuckets ?? []
  const maxBucket = Math.max(10, ...buckets.map((b) => b.totalKwh))
  const activeBarIdx =
    selectedBarIdx != null && selectedBarIdx < buckets.length
      ? selectedBarIdx
      : Math.max(0, buckets.length - 1)
  const activeBar = buckets[activeBarIdx] ?? null
  const labelStep = buckets.length <= 6 ? 1 : Math.ceil(buckets.length / 5)

  function classifyChargeType(record: ChargeRecord): string {
    if (record.chargeType === 'DC') return t('charges.csvTypeDc')
    if (record.geofenceId != null) return t('charges.csvTypeHome')
    return t('charges.csvTypeAc')
  }

  function handleExportCsv() {
    if (sortedRecords.length === 0) return
    const headers = [
      t('charges.csvStartTime'),
      t('charges.csvEndTime'),
      t('charges.csvLocation'),
      t('charges.csvType'),
      t('charges.csvSocRange'),
      t('charges.csvEnergy'),
      t('charges.csvPeakPower'),
      t('charges.csvCost', { currency }),
      t('charges.csvPricingStatus'),
    ]

    const rows = sortedRecords.map((record) => {
      const startText = formatDateTime(record.startDate, { includeYear: true })
      const endText = record.endDate
        ? formatDateTime(record.endDate, { includeYear: true })
        : t('common.inProgress')
      const socRange = `${record.startBattery ?? '—'}% → ${record.endBattery ?? '—'}%`
      const energyText = record.energyKwh != null ? record.energyKwh.toFixed(2) : ''
      const powerText = record.powerKw != null ? Math.round(record.powerKw) : ''
      const isPriced = record.cost != null && record.costSource != null
      const costText = isPriced ? record.cost!.toFixed(2) : ''
      const statusText = isPriced ? t('charges.csvStatusPriced') : t('charges.unpriced')

      return [
        startText,
        endText,
        record.place || t('common.unknownPlace'),
        classifyChargeType(record),
        socRange,
        energyText,
        powerText,
        costText,
        statusText,
      ]
        .map(escapeCsvCell)
        .join(',')
    })

    const csvContent = `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\r\n')}\r\n`
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const objectUrl = URL.createObjectURL(blob)
    const now = new Date()
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}`
    const safeCarName = (car?.name || `car-${carId ?? 'default'}`)
      .trim()
      .replace(/[^\w\u4e00-\u9fa5-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'vehicle'
    const anchor = document.createElement('a')
    anchor.href = objectUrl
    const periodTag = preset === 'custom' && from && to ? `${from}_${to}` : preset
    anchor.download = `matedrive-charges-${safeCarName}-${periodTag}-${stamp}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500)
  }

  return (
    <div className="page-enter pt-5">
      {/* 顶部分段切换 + 充电周期筛选胶囊（支持全部 / 本月 / 近 3 个月 / 今年 / 自定义） */}
      <div className="flex items-center justify-between gap-2">
        <SegmentedControl
          options={chargeSubTabs}
          value="records"
          onChange={switchSubTab}
          ariaLabel={t('charges.viewSwitchAria')}
        />
        <DateFilterSheet
          preset={preset}
          from={from}
          to={to}
          onSelect={(nextPreset, nextFrom, nextTo) => {
            setDateRange({ preset: nextPreset, from: nextFrom, to: nextTo })
            setSelectedBarState({ key: '', idx: null })
          }}
        />
      </div>

      {/* 诚实计价三列汇总：已计价电费 / 总充入电量 / 有效度电均价 */}
      <div className="mt-6 grid grid-cols-3 gap-2 pb-1 tabular-nums">
        <Stat
          label={t('charges.pricedCost')}
          value={isLoaded && pricedCount > 0 ? formatCurrency(animatedPricedCost ?? pricedCost) : '—'}
        />
        <Stat
          label={t('charges.totalEnergy')}
          value={isLoaded ? (animatedTotalKwh ?? totalKwh).toFixed(1).replace(/\.0$/, '') : '—'}
          unit="kWh"
          align="center"
        />
        <Stat
          label={t('charges.avgCostPerKwh')}
          value={
            isLoaded && avgCostPerKwh != null
              ? formatCurrency(animatedAvgCostPerKwh ?? avgCostPerKwh, 2)
              : '—'
          }
          unit={isLoaded && avgCostPerKwh != null ? '/kWh' : undefined}
          align="right"
        />
      </div>

      {/* 未计价外部充电说明（仅存在未计价记录时显示，无记录时不占位） */}
      {isLoaded && unpricedCount > 0 ? (
        <p className="mt-2.5 text-[13px] leading-relaxed tabular-nums ink-muted">
          {t('charges.unpricedNote', {
            count: unpricedCount,
            kwh: unpricedEnergyKwh.toFixed(1),
          })}
        </p>
      ) : null}

      {/* 次级汇总行：充电次数 + 总时长 + 轻量导出 CSV */}
      <div className="mt-3.5 flex items-center justify-between gap-2 text-[13px] tabular-nums">
        <div className="min-w-0 truncate ink-secondary">
          {isLoaded ? (
            <>
              <span>
                {tPlural('charges.sessionSummary', sessionCount, { count: sessionCount })}
              </span>
              <span className="mx-1.5 ink-muted">·</span>
              <span>
                {t('charges.totalDurationShort')}{' '}
                <DurationValue minutes={totalDurationMin} allowZero />
              </span>
            </>
          ) : (
            '—'
          )}
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={!isLoaded || records.length === 0}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium ink-secondary transition-opacity hover:ink-primary active:opacity-60 disabled:pointer-events-none disabled:opacity-35"
        >
          <svg
            className="h-3.5 w-3.5 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" x2="12" y1="15" y2="3" />
          </svg>
          <span>{t('charges.exportCsv')}</span>
        </button>
      </div>

      {/* AC / DC 电量占比条 */}
      <div className="mt-5 pb-1">
        <div className="mb-2 flex items-center justify-between text-[12px] tabular-nums">
          <span className="ink-secondary">
            {t('charges.acSlow')} <strong className="font-medium ink-primary">{acPct}%</strong>
            {acKwh > 0 ? <span className="ml-1 ink-muted">({acKwh.toFixed(1)} kWh)</span> : null}
          </span>
          <span className="ink-secondary">
            {t('charges.dcFast')} <strong className="font-medium ink-primary">{dcPct}%</strong>
            {dcKwh > 0 ? <span className="ml-1 ink-muted">({dcKwh.toFixed(1)} kWh)</span> : null}
          </span>
        </div>
        <div className="flex h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--surface-tint)' }}>
          <div className="transition-[width] duration-300" style={{ width: `${acPct}%`, background: 'var(--accent-green)' }} />
          <div className="transition-[width] duration-300" style={{ width: `${dcPct}%`, background: 'var(--accent-amber)' }} />
        </div>
      </div>

      {/* 联动柱状图（顶部 4px 圆角 + 平底贴合基线） */}
      <div className="mt-5 pb-4 hairline-b">
        <div className="mb-3 flex items-center justify-between gap-2 text-[12px] tabular-nums">
          <span className="truncate font-medium ink-primary">
            {activeBar
              ? tPlural('charges.barSummary', activeBar.count, {
                  label: activeBar.label,
                  kwh: activeBar.totalKwh.toFixed(1),
                })
              : t('charges.noEnergyData')}
          </span>
          <div className="flex shrink-0 items-center gap-2.5 text-[12px] ink-muted">
            <span className="inline-flex items-center gap-1">
              <i className="inline-block h-2 w-2 rounded-full" style={{ background: 'var(--accent-green)' }} />
              AC
            </span>
            <span className="inline-flex items-center gap-1">
              <i className="inline-block h-2 w-2 rounded-full" style={{ background: 'var(--accent-amber)' }} />
              DC
            </span>
          </div>
        </div>

        {chargesError && !isLoaded ? (
          <div className="flex h-[96px] items-center justify-center">
            <button
              type="button"
              onClick={retryCharges}
              className="inline-flex min-h-[36px] items-center gap-1 px-3 text-[12px] ink-secondary active:opacity-60"
            >
              <span>{t('common.loadFailed')} ·</span>
              <span style={{ color: 'var(--accent-sky)' }}>{t('common.tapToRetry')}</span>
            </button>
          </div>
        ) : buckets.length === 0 ? (
          <div className="flex h-[96px] items-center justify-center text-[12px] ink-muted">
            {isLoaded ? t('charges.emptyPeriod') : t('charges.loadingData')}
          </div>
        ) : (
          <div>
            <div
              className="grid h-[84px] items-end gap-1.5 hairline-b"
              style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
            >
              {buckets.map((bucket, idx) => {
                const totalPct =
                  bucket.totalKwh > 0 ? Math.max(12, Math.round((bucket.totalKwh / maxBucket) * 100)) : 4
                const dcRatio = bucket.totalKwh > 0 ? (bucket.dcKwh / bucket.totalKwh) * 100 : 0
                const acRatio = 100 - dcRatio
                const isSel = idx === activeBarIdx
                return (
                  <button
                    key={bucket.key}
                    type="button"
                    aria-label={`${bucket.label} ${bucket.totalKwh.toFixed(1)} kWh`}
                    onClick={() => setSelectedBarState({ key: chargesKey ?? '', idx })}
                    className="flex h-full flex-col items-center justify-end focus:outline-none"
                  >
                    <div
                      className="bar-fill-transition flex w-full max-w-[24px] flex-col overflow-hidden"
                      style={{
                        height: `${totalPct}%`,
                        opacity: isSel ? 0.95 : 0.36,
                        borderRadius: '5px 5px 0 0',
                      }}
                    >
                      {dcRatio > 0 ? (
                        <div style={{ height: `${dcRatio}%`, background: 'var(--accent-amber)' }} />
                      ) : null}
                      {acRatio > 0 ? (
                        <div style={{ height: `${acRatio}%`, background: 'var(--accent-green)' }} />
                      ) : null}
                    </div>
                  </button>
                )
              })}
            </div>
            <div
              className="mt-1.5 grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
            >
              {buckets.map((bucket, idx) => {
                const isSel = idx === activeBarIdx
                const isEdge = idx === 0 || idx === buckets.length - 1
                const showLabel =
                  buckets.length <= 6 ||
                  isEdge ||
                  (idx % labelStep === 0 && buckets.length - 1 - idx >= Math.ceil(labelStep / 2))
                return (
                  <span
                    key={bucket.key}
                    className={`h-4 truncate text-center text-[11px] tabular-nums ${
                      isSel ? 'font-semibold ink-primary' : 'ink-muted'
                    }`}
                  >
                    {showLabel ? bucket.label : ''}
                  </span>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* 列表排序控制条（与足迹页同款轻量毛玻璃下拉，多于 1 条记录时展示） */}
      {isLoaded && sortedRecords.length > 1 ? (
        <div className="mt-3 flex items-center justify-end">
          <button
            ref={sortTriggerRef}
            type="button"
            onClick={() => {
              if (sortMenuOpen) {
                setSortMenuOpen(false)
                return
              }
              updateSortMenuPos()
              setSortMenuOpen(true)
            }}
            aria-haspopup="listbox"
            aria-expanded={sortMenuOpen}
            aria-label={t('charges.sortAria')}
            className="inline-flex min-h-[32px] items-center gap-1 px-1 py-1 text-[12.5px] font-medium ink-secondary transition-colors hover:ink-primary active:opacity-70"
          >
            <span>{activeSortLabel}</span>
            <span className="text-[10px] ink-muted" aria-hidden="true">
              {sortMenuOpen ? '▴' : '▾'}
            </span>
          </button>
          {sortMenuOpen && typeof document !== 'undefined'
            ? createPortal(
                <div className="fixed inset-0 z-[100]" role="presentation">
                  <div
                    className="fixed inset-0"
                    aria-hidden="true"
                    onClick={() => setSortMenuOpen(false)}
                  />
                  <div
                    role="listbox"
                    aria-label={t('charges.sortAria')}
                    className="fixed w-[156px] overflow-hidden rounded-2xl py-1"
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
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              setSortOrder(option.value)
                              setSortMenuOpen(false)
                            }}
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
            : null}
        </div>
      ) : null}

      {/* 充电记录列表（细线分隔） */}
      <div className="mt-1 divide-y" style={{ borderColor: 'var(--hairline)' }}>
        {chargesError && !isLoaded ? (
          <div className="py-10 text-center">
            <button
              type="button"
              onClick={retryCharges}
              className="inline-flex min-h-[36px] items-center gap-1 px-3 text-[14px] ink-secondary active:opacity-60"
            >
              <span>{t('common.loadFailed')} ·</span>
              <span style={{ color: 'var(--accent-sky)' }}>{t('common.tapToRetry')}</span>
            </button>
          </div>
        ) : sortedRecords.length === 0 ? (
          <p className="py-10 text-center text-[14px] ink-muted">
            {isLoaded ? t('charges.emptyPeriod') : t('charges.loadingRecords')}
          </p>
        ) : (
          <>
            {visibleRecords.map((record) => {
              const isAc = record.chargeType === 'AC'
              return (
                <Link
                  key={record.id}
                  href={`/charges/${record.id}`}
                  className="flex items-center justify-between gap-3 py-3.5 transition-[opacity,transform] duration-150 active:scale-[0.99] active:opacity-75"
                  style={{ borderColor: 'var(--hairline)' }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[15px] font-medium ink-primary">
                        {record.place || t('common.unknownPlace')}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 text-[13px] tracking-[0.02em] ink-secondary">
                        <i
                          className="inline-block h-1.5 w-1.5 rounded-full"
                          style={{ background: isAc ? 'var(--accent-green)' : 'var(--accent-amber)' }}
                          aria-hidden="true"
                        />
                        {record.chargeType}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-[13px] tabular-nums ink-muted">
                      {formatDateTime(record.startDate, { includeYear: true })} · {record.startBattery ?? '—'}% → {record.endBattery ?? '—'}% ·{' '}
                      {formatDuration(record.durationMin)}
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-[15px] font-medium ink-primary">
                      +{record.energyKwh != null ? record.energyKwh.toFixed(1) : '—'} kWh
                    </div>
                    <div className="mt-1 text-[13px] ink-muted">
                      {record.cost != null ? formatCurrency(record.cost) : t('charges.unpriced')}
                    </div>
                  </div>
                </Link>
              )
            })}
            {remainingCount > 0 ? (
              <div className="py-4 text-center" style={{ borderColor: 'var(--hairline)' }}>
                <button
                  type="button"
                  onClick={() =>
                    setListPage({ key: listPageKey, count: visibleCount + 40 })
                  }
                  className="inline-flex min-h-[40px] items-center justify-center rounded-full px-4 text-[13px] font-medium ink-secondary transition-opacity active:opacity-60"
                  style={{ background: 'var(--surface-tint)' }}
                >
                  {t('charges.loadMore', { count: remainingCount })}
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}

export default function ChargesPage() {
  return (
    <Suspense fallback={<div className="py-16 text-center text-[12px] ink-muted">…</div>}>
      <ChargesPageInner />
    </Suspense>
  )
}
