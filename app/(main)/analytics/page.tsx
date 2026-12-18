'use client'

import { useState } from 'react'
import Link from 'next/link'
import DateFilterSheet from '@/components/DateFilterSheet'
import { usePreferences } from '@/components/PreferencesProvider'
import Stat from '@/components/Stat'
import { useCachedFetch } from '@/hooks/use-cached-fetch'
import { useGlobalDateRange } from '@/hooks/use-date-range'
import { useSelectedCar } from '@/hooks/use-selected-car'
import type { AnalyticsResponse } from '@/app/api/analytics/route'

function scoreTagKey(score: number | null): string {
  if (score == null) return 'analytics.tagPending'
  if (score >= 90) return 'analytics.tagSmooth'
  if (score >= 80) return 'analytics.tagGood'
  if (score >= 70) return 'analytics.tagFair'
  return 'analytics.tagAggressive'
}

function scoreBarColor(score: number | null): string {
  if (score == null) return 'var(--surface-tint)'
  if (score >= 80) return 'var(--accent-green)'
  if (score >= 60) return 'var(--accent-amber)'
  return 'var(--accent-red)'
}

function scoreTextColor(score: number | null): string {
  if (score == null) return 'var(--ink-muted)'
  if (score >= 80) return 'var(--accent-green-text)'
  if (score >= 60) return 'var(--accent-amber-text)'
  return 'var(--accent-red-text)'
}

function topRoundedBarPath(x: number, y: number, w: number, h: number, r = 5): string {
  const radius = Math.min(r, w / 2, h)
  const bottom = y + h
  return `M${x},${bottom} L${x},${y + radius} Q${x},${y} ${x + radius},${y} L${x + w - radius},${y} Q${x + w},${y} ${x + w},${y + radius} L${x + w},${bottom} Z`
}

export default function AnalyticsPage() {
  const { carId } = useSelectedCar()
  const { preset, from, to } = useGlobalDateRange()
  const {
    t,
    tPlural,
    distanceUnit,
    efficiencyUnit,
    formatDistance,
    formatDistanceWithUnit,
    formatEfficiency,
    formatEfficiencyWithUnit,
    formatTempBucket,
  } = usePreferences()
  const [selectedTempState, setSelectedTempState] = useState<{ key: string; idx: number | null }>({
    key: '',
    idx: null,
  })

  const cacheKey = carId != null ? `analytics:v2:${carId}:${preset}:${from}:${to}` : null
  const analyticsUrl =
    carId != null
      ? `/api/analytics?${new URLSearchParams({ carId: String(carId), preset, from, to })}`
      : null
  const { data, error: analyticsError, retry: retryAnalytics } = useCachedFetch<AnalyticsResponse>(
    cacheKey,
    analyticsUrl,
    20_000
  )

  const selectedTempIdx = selectedTempState.key === (cacheKey ?? '') ? selectedTempState.idx : null

  const summary = data?.summary
  const buckets = data?.tempBuckets ?? [
    { id: 'lt_m10', label: '<\u221210°', trips: 0, avgWhPerKm: null, rangeEfficiencyPct: null },
    { id: 'm10_0', label: '\u221210~0°', trips: 0, avgWhPerKm: null, rangeEfficiencyPct: null },
    { id: '0_10', label: '0~10°', trips: 0, avgWhPerKm: null, rangeEfficiencyPct: null },
    { id: '10_20', label: '10~20°', trips: 0, avgWhPerKm: null, rangeEfficiencyPct: null },
    { id: '20_30', label: '20~30°', trips: 0, avgWhPerKm: null, rangeEfficiencyPct: null },
    { id: 'gt30', label: '>30°', trips: 0, avgWhPerKm: null, rangeEfficiencyPct: null },
  ]

  // 默认选中行程数最多的有数据温区
  const defaultTempIdx = (() => {
    let bestIdx = 0
    let bestTrips = -1
    buckets.forEach((b, i) => {
      if (b.trips > bestTrips) {
        bestTrips = b.trips
        bestIdx = i
      }
    })
    return bestIdx
  })()

  const displayBuckets = buckets.map((b) => ({
    ...b,
    displayLabel: formatTempBucket(b.id),
    displayEff: formatEfficiency(b.avgWhPerKm),
  }))

  const activeTempIdx =
    selectedTempIdx != null && selectedTempIdx < displayBuckets.length
      ? selectedTempIdx
      : defaultTempIdx
  const selBucket = displayBuckets[activeTempIdx] ?? displayBuckets[0]

  const baseMaxEff = distanceUnit === 'mi' ? 320 : 200
  const stepEff = distanceUnit === 'mi' ? 60 : 40
  const maxWh = Math.max(
    baseMaxEff,
    Math.ceil(Math.max(baseMaxEff * 0.8, ...displayBuckets.map((b) => b.displayEff ?? 0)) / stepEff) *
      stepEff
  )
  const validRates = buckets.map((b) => b.rangeEfficiencyPct).filter((v): v is number => v != null)
  const minRate = validRates.length > 0 ? Math.max(40, Math.floor((Math.min(...validRates) - 10) / 10) * 10) : 50
  const maxRate = validRates.length > 0 ? Math.min(130, Math.ceil((Math.max(...validRates) + 8) / 10) * 10) : 110
  const rateSpan = Math.max(20, maxRate - minRate)

  const plotX0 = 34
  const plotX1 = 300
  const plotTop = 14
  const plotBottom = 96
  const plotH = plotBottom - plotTop
  const colWidth = (plotX1 - plotX0) / buckets.length
  const barWidth = 22
  const highlightWidth = colWidth - 4

  const linePts = buckets
    .map((b, i) => {
      if (b.rangeEfficiencyPct == null) return null
      const x = plotX0 + (i + 0.5) * colWidth
      const clampedRate = Math.min(maxRate, Math.max(minRate, b.rangeEfficiencyPct))
      const y = plotBottom - ((clampedRate - minRate) / rateSpan) * (plotH - 6) - 3
      return { x, y, rate: b.rangeEfficiencyPct, i }
    })
    .filter((pt): pt is NonNullable<typeof pt> => pt !== null)

  const ratePath = linePts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ')

  const driving = data?.driving
  const scoreDims = [
    { name: t('driving.acceleration'), val: driving?.acceleration ?? null },
    { name: t('driving.braking'), val: driving?.braking ?? null },
    { name: t('driving.smoothness'), val: driving?.smoothness ?? null },
    { name: t('driving.efficiency'), val: driving?.efficiency ?? null },
  ]

  const mostEfficient = data?.highlights.mostEfficient ?? null
  const longest = data?.highlights.longest ?? null
  const summaryAvgEff = formatEfficiency(summary?.avgWhPerKm)

  return (
    <div className="page-enter pt-5">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[22px] font-semibold ink-primary">{t('analytics.title')}</h1>
        <div className="flex items-center gap-2">
          <Link
            href="/recap"
            className="inline-flex min-h-[36px] items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium ink-primary transition-opacity active:opacity-70"
            style={{ background: 'var(--surface-tint)' }}
          >
            <span>{t('recap.entryLabel')}</span>
            <span className="text-[12px] ink-muted" aria-hidden="true">
              ›
            </span>
          </Link>
          <DateFilterSheet onSelect={() => setSelectedTempState({ key: '', idx: null })} />
        </div>
      </div>

      {/* 100% 原生准确四项摘要（无卡片包裹，纯细线分隔） */}
      <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 pb-5 tabular-nums hairline-b">
        <Stat
          label={t('analytics.totalDistance')}
          value={summary ? formatDistance(summary.totalDistanceKm, 1) : '—'}
          unit={distanceUnit}
        />
        <Stat
          label={t('analytics.tripCount')}
          value={summary ? summary.tripCount : '—'}
          unit={t('analytics.tripUnit') || undefined}
        />
        <Stat
          label={t('analytics.avgEfficiency')}
          value={summaryAvgEff != null ? summaryAvgEff : '—'}
          unit={efficiencyUnit}
        />
        <Stat
          label={t('analytics.rangeEfficiency')}
          value={summary?.rangeEfficiencyPct != null ? summary.rangeEfficiencyPct : '—'}
          unit="%"
          accentColor={summary?.rangeEfficiencyPct != null ? 'var(--accent-green-text)' : undefined}
          inheritUnitColor={summary?.rangeEfficiencyPct != null}
        />
      </div>

      {analyticsError && !data ? (
        <div className="py-4 text-center hairline-b">
          <button
            type="button"
            onClick={retryAnalytics}
            className="inline-flex min-h-[36px] items-center gap-1 px-3 text-[14px] ink-secondary active:opacity-60"
          >
            <span>{t('common.loadFailed')} ·</span>
            <span style={{ color: 'var(--accent-sky)' }}>{t('common.tapToRetry')}</span>
          </button>
        </div>
      ) : null}

      {/* 模块一：温度与能耗关联分析 */}
      <section className="mt-5 pb-5 hairline-b">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold ink-primary">{t('analytics.tempAndEff')}</h2>
          <div className="flex items-center gap-3 text-[13px] ink-muted">
            <span className="inline-flex items-center gap-1">
              <i className="inline-block h-2 w-2 rounded-full" style={{ background: 'var(--accent-sky)' }} />
              {t('analytics.legendEff')}
            </span>
            <span className="inline-flex items-center gap-1">
              <i className="inline-block h-0.5 w-3" style={{ background: 'var(--accent-green)' }} />
              {t('analytics.legendRate')}
            </span>
          </div>
        </div>

        <p className="mb-3 text-[13px] tabular-nums ink-secondary">
          {selBucket.trips > 0 ? (
            <>
              {tPlural('analytics.bucketSummary', selBucket.trips, { label: selBucket.displayLabel })}
              <strong className="font-medium ink-primary">
                {selBucket.displayEff != null ? `${selBucket.displayEff} ${efficiencyUnit}` : '—'}
              </strong>{' '}
              · {t('analytics.bucketRate')}{' '}
              <strong className="font-medium ink-primary">
                {selBucket.rangeEfficiencyPct != null ? `${selBucket.rangeEfficiencyPct}%` : '—'}
              </strong>
            </>
          ) : (
            t('analytics.bucketEmpty', {
              label: selBucket.displayLabel,
              minDist: formatDistanceWithUnit(3, 0),
            })
          )}
        </p>

        <svg viewBox="0 0 340 128" className="w-full" fill="none" role="img" aria-label={t('analytics.chartAria')}>
          {/* 选中温区柔和画廊风背景列高亮 */}
          {displayBuckets.map((bucket, idx) => {
            const centerX = plotX0 + (idx + 0.5) * colWidth
            const isSel = idx === activeTempIdx
            return (
              <rect
                key={`bg-${bucket.id}`}
                x={centerX - highlightWidth / 2}
                y="6"
                width={highlightWidth}
                height="116"
                rx="8"
                ry="8"
                fill="var(--chart-col-highlight)"
                opacity={isSel ? 1 : 0}
                className="transition-opacity duration-150"
                pointerEvents="none"
              />
            )
          })}

          {/* 左 Y 轴 */}
          <text x="28" y={plotTop + 3.5} textAnchor="end" fill="var(--ink-muted)" fontSize="10">
            {maxWh}
          </text>
          <text x="28" y={(plotTop + plotBottom) / 2 + 3.5} textAnchor="end" fill="var(--ink-muted)" fontSize="10">
            {Math.round(maxWh / 2)}
          </text>
          <text x="28" y={plotBottom + 2.5} textAnchor="end" fill="var(--ink-muted)" fontSize="10">
            0
          </text>

          {/* 右 Y 轴（续航达成率 %，右对齐留足边距避免 110% 裁切） */}
          <text x="338" y={plotTop + 3.5} textAnchor="end" fill="var(--accent-green-text)" fontSize="10">
            {maxRate}%
          </text>
          <text x="338" y={(plotTop + plotBottom) / 2 + 3.5} textAnchor="end" fill="var(--accent-green-text)" fontSize="10">
            {Math.round((minRate + maxRate) / 2)}%
          </text>
          <text x="338" y={plotBottom + 2.5} textAnchor="end" fill="var(--accent-green-text)" fontSize="10">
            {minRate}%
          </text>

          {/* 水平参考线与底基线 */}
          <line x1={plotX0} y1={plotTop} x2={plotX1} y2={plotTop} stroke="var(--hairline)" strokeDasharray="3 3" />
          <line x1={plotX0} y1={(plotTop + plotBottom) / 2} x2={plotX1} y2={(plotTop + plotBottom) / 2} stroke="var(--hairline)" strokeDasharray="3 3" />
          <line x1={plotX0} y1={plotBottom} x2={plotX1} y2={plotBottom} stroke="var(--hairline)" />

          {displayBuckets.map((bucket, idx) => {
            const centerX = plotX0 + (idx + 0.5) * colWidth
            const barX = centerX - barWidth / 2
            const h =
              bucket.displayEff != null
                ? Math.max(8, Math.round((Math.min(bucket.displayEff, maxWh) / maxWh) * (plotH - 4)))
                : 4
            const y = plotBottom - h
            const isSel = idx === activeTempIdx
            return (
              <g
                key={bucket.id}
                role="button"
                tabIndex={0}
                aria-label={`${bucket.displayLabel} ${bucket.trips} ${bucket.displayEff != null ? `${bucket.displayEff} ${efficiencyUnit}` : ''}`}
                aria-pressed={isSel}
                className="cursor-pointer outline-none focus:outline-none focus-visible:outline-none"
                onClick={() => setSelectedTempState({ key: cacheKey ?? '', idx })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    setSelectedTempState({ key: cacheKey ?? '', idx })
                  }
                }}
              >
                <rect x={centerX - colWidth / 2} y="6" width={colWidth} height="116" fill="transparent" />
                <path
                  d={topRoundedBarPath(barX, y, barWidth, h, 5)}
                  fill="var(--accent-sky)"
                  opacity={bucket.displayEff == null ? 0.12 : isSel ? 0.88 : 0.28}
                  className="transition-opacity duration-150"
                />
                <text
                  x={centerX}
                  y="114"
                  textAnchor="middle"
                  fill={isSel ? 'var(--ink-primary)' : 'var(--ink-muted)'}
                  fontSize="9.5"
                  fontWeight={isSel ? '600' : '400'}
                  letterSpacing="-0.02em"
                >
                  {bucket.displayLabel}
                </text>
              </g>
            )
          })}

          {ratePath ? (
            <path
              d={ratePath}
              stroke="var(--accent-green)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          ) : null}

          {linePts.map((pt) => (
            <circle
              key={pt.i}
              cx={pt.x}
              cy={pt.y}
              r={pt.i === activeTempIdx ? 4 : 2.8}
              fill={pt.i === activeTempIdx ? 'var(--accent-green)' : 'var(--canvas-bg)'}
              stroke="var(--accent-green)"
              strokeWidth="1.8"
              pointerEvents="none"
            />
          ))}
        </svg>
      </section>

      {/* 模块二：驾驶分析与亮点行程 */}
      <section className="mt-5">
        <div className="mb-4 flex items-baseline justify-between">
          <div>
            <h2 className="text-[16px] font-semibold ink-primary">{t('analytics.drivingTitle')}</h2>
            {driving && driving.scoredTrips > 0 ? (
              <p className="mt-0.5 text-[13px] tabular-nums ink-muted">
                {tPlural('analytics.scoredTrips', driving.scoredTrips)}
              </p>
            ) : null}
          </div>
          <div className="tabular-nums">
            <span
              className="text-[22px] font-semibold tracking-[-0.02em]"
              style={{ color: scoreTextColor(driving?.overall ?? null) }}
            >
              {driving?.overall != null ? driving.overall : '—'}
            </span>
            <span className="ml-1 text-[13px] ink-muted">
              {driving?.overall != null
                ? t('analytics.scoreSuffix', { tag: t(scoreTagKey(driving.overall)) })
                : t('analytics.noScoreSamples')}
            </span>
          </div>
        </div>

        <div className="mb-2 space-y-3.5 pb-2">
          {scoreDims.map((dim) => (
            <div key={dim.name} className="flex items-center gap-3 text-[15px] tabular-nums">
              <span className="w-20 shrink-0 text-[14px] ink-secondary">{dim.name}</span>
              <div
                className="h-1.5 flex-1 overflow-hidden rounded-full"
                style={{ background: 'var(--surface-tint)' }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${dim.val ?? 0}%`,
                    background: scoreBarColor(dim.val),
                    transitionTimingFunction: 'var(--ease-out-expo)',
                  }}
                />
              </div>
              <span className="w-8 text-right text-[15px] font-medium ink-primary">{dim.val ?? '—'}</span>
            </div>
          ))}
          {driving && driving.scoredTrips === 0 ? (
            <p className="pt-1 text-[13px] ink-muted">{t('analytics.scoreHint')}</p>
          ) : null}
        </div>

        {/* 周期亮点行程 */}
        <div className="mt-1 divide-y" style={{ borderColor: 'var(--hairline)' }}>
          {mostEfficient ? (
            <Link
              href={`/trip/${mostEfficient.id}`}
              className="flex items-center justify-between gap-3 py-3.5 transition-[opacity,transform] duration-150 active:scale-[0.99] active:opacity-75"
              style={{ borderColor: 'var(--hairline)' }}
            >
              <div className="min-w-0">
                <div className="text-[15px] font-medium ink-primary">
                  {t('analytics.mostEfficient')}
                </div>
                <div className="mt-0.5 truncate text-[13px] tabular-nums ink-muted">
                  {mostEfficient.startAddress} → {mostEfficient.endAddress} ·{' '}
                  {formatDistanceWithUnit(mostEfficient.distanceKm, 1)}
                </div>
              </div>
              <div className="shrink-0 text-[13px] font-medium tabular-nums ink-primary">
                {mostEfficient.whPerKm != null
                  ? `${formatEfficiencyWithUnit(mostEfficient.whPerKm)} ›`
                  : `${t('common.view')} ›`}
              </div>
            </Link>
          ) : null}

          {longest ? (
            <Link
              href={`/trip/${longest.id}`}
              className="flex items-center justify-between gap-3 py-3.5 transition-[opacity,transform] duration-150 active:scale-[0.99] active:opacity-75"
              style={{ borderColor: 'var(--hairline)' }}
            >
              <div className="min-w-0">
                <div className="text-[15px] font-medium ink-primary">{t('analytics.longest')}</div>
                <div className="mt-0.5 truncate text-[13px] tabular-nums ink-muted">
                  {longest.startAddress} → {longest.endAddress}
                  {longest.whPerKm != null ? ` · ${formatEfficiencyWithUnit(longest.whPerKm)}` : ''}
                </div>
              </div>
              <div className="shrink-0 text-[13px] font-medium tabular-nums ink-primary">
                {formatDistanceWithUnit(longest.distanceKm, 1)} ›
              </div>
            </Link>
          ) : null}

          {!mostEfficient && !longest ? (
            <p className="py-8 text-center text-[14px] ink-muted">{t('analytics.noHighlights')}</p>
          ) : null}
        </div>
      </section>
    </div>
  )
}
