'use client'

import { useState } from 'react'
import Link from 'next/link'
import DateFilterSheet from '@/components/DateFilterSheet'
import Stat from '@/components/Stat'
import { useCachedFetch } from '@/hooks/use-cached-fetch'
import { useGlobalDateRange } from '@/hooks/use-date-range'
import { useSelectedCar } from '@/hooks/use-selected-car'
import type { AnalyticsResponse } from '@/app/api/analytics/route'

function scoreTag(score: number | null): string {
  if (score == null) return '待评分'
  if (score >= 90) return '平稳高效'
  if (score >= 80) return '良好'
  if (score >= 70) return '一般'
  return '偏激进'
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
    { id: 'lt_m10', label: '<-10°', trips: 0, avgWhPerKm: null, rangeEfficiencyPct: null },
    { id: 'm10_0', label: '-10~0°', trips: 0, avgWhPerKm: null, rangeEfficiencyPct: null },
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

  const activeTempIdx =
    selectedTempIdx != null && selectedTempIdx < buckets.length ? selectedTempIdx : defaultTempIdx
  const selBucket = buckets[activeTempIdx] ?? buckets[0]

  const maxWh = Math.max(200, Math.ceil(Math.max(160, ...buckets.map((b) => b.avgWhPerKm ?? 0)) / 40) * 40)
  const validRates = buckets.map((b) => b.rangeEfficiencyPct).filter((v): v is number => v != null)
  const minRate = validRates.length > 0 ? Math.max(40, Math.floor((Math.min(...validRates) - 10) / 10) * 10) : 50
  const maxRate = validRates.length > 0 ? Math.min(130, Math.ceil((Math.max(...validRates) + 8) / 10) * 10) : 110
  const rateSpan = Math.max(20, maxRate - minRate)

  const plotX0 = 32
  const plotX1 = 286
  const plotTop = 14
  const plotBottom = 96
  const plotH = plotBottom - plotTop
  const colWidth = (plotX1 - plotX0) / buckets.length
  const barWidth = 22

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
    { name: '加速', val: driving?.acceleration ?? null },
    { name: '刹车', val: driving?.braking ?? null },
    { name: '平稳度', val: driving?.smoothness ?? null },
    { name: '能效', val: driving?.efficiency ?? null },
  ]

  const mostEfficient = data?.highlights.mostEfficient ?? null
  const longest = data?.highlights.longest ?? null

  return (
    <div className="page-enter pt-5">
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] font-semibold ink-primary">分析</h1>
        <DateFilterSheet onSelect={() => setSelectedTempState({ key: '', idx: null })} />
      </div>

      {/* 100% 原生准确四项摘要（无卡片包裹，纯细线分隔） */}
      <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 pb-5 tabular-nums hairline-b">
        <Stat label="总里程" value={summary ? summary.totalDistanceKm.toFixed(1) : '—'} unit="km" />
        <Stat label="行程次数" value={summary ? summary.tripCount : '—'} unit="次" />
        <Stat label="综合能耗" value={summary?.avgWhPerKm != null ? summary.avgWhPerKm : '—'} unit="Wh/km" />
        <Stat
          label="续航达成率"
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
            <span>加载失败 ·</span>
            <span style={{ color: 'var(--accent-sky)' }}>点击重试</span>
          </button>
        </div>
      ) : null}

      {/* 模块一：温度与能耗关联分析 */}
      <section className="mt-5 pb-5 hairline-b">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold ink-primary">温度与能耗</h2>
          <div className="flex items-center gap-3 text-[12px] ink-muted">
            <span className="inline-flex items-center gap-1">
              <i className="inline-block h-2 w-2 rounded-full" style={{ background: 'var(--accent-sky)' }} />
              能耗 (左轴)
            </span>
            <span className="inline-flex items-center gap-1">
              <i className="inline-block h-0.5 w-3" style={{ background: 'var(--accent-green)' }} />
              达成率 (右轴)
            </span>
          </div>
        </div>

        <p className="mb-3 text-[12px] tabular-nums ink-secondary">
          {selBucket.trips > 0 ? (
            <>
              {selBucket.label} · {selBucket.trips} 次有效行程 ·{' '}
              <strong className="font-medium ink-primary">{selBucket.avgWhPerKm ?? '—'} Wh/km</strong> · 达成率{' '}
              <strong className="font-medium ink-primary">
                {selBucket.rangeEfficiencyPct != null ? `${selBucket.rangeEfficiencyPct}%` : '—'}
              </strong>
            </>
          ) : (
            `${selBucket.label} · 该温区暂无 ≥3km 有效行程`
          )}
        </p>

        <svg viewBox="0 0 320 120" className="w-full" fill="none" role="img" aria-label="温度与能耗关联图">
          {/* 左 Y 轴（能耗 Wh/km） */}
          <text x="27" y={plotTop + 4} textAnchor="end" fill="var(--ink-muted)" fontSize="10">
            {maxWh}
          </text>
          <text x="27" y={(plotTop + plotBottom) / 2 + 3} textAnchor="end" fill="var(--ink-muted)" fontSize="10">
            {Math.round(maxWh / 2)}
          </text>
          <text x="27" y={plotBottom + 2} textAnchor="end" fill="var(--ink-muted)" fontSize="10">
            0
          </text>

          {/* 右 Y 轴（续航达成率 %） */}
          <text x="291" y={plotTop + 4} textAnchor="start" fill="var(--accent-green-text)" fontSize="10">
            {maxRate}%
          </text>
          <text x="291" y={(plotTop + plotBottom) / 2 + 3} textAnchor="start" fill="var(--accent-green-text)" fontSize="10">
            {Math.round((minRate + maxRate) / 2)}%
          </text>
          <text x="291" y={plotBottom + 2} textAnchor="start" fill="var(--accent-green-text)" fontSize="10">
            {minRate}%
          </text>

          {/* 水平参考线与底基线 */}
          <line x1={plotX0} y1={plotTop} x2={plotX1} y2={plotTop} stroke="var(--hairline)" strokeDasharray="3 3" />
          <line x1={plotX0} y1={(plotTop + plotBottom) / 2} x2={plotX1} y2={(plotTop + plotBottom) / 2} stroke="var(--hairline)" strokeDasharray="3 3" />
          <line x1={plotX0} y1={plotBottom} x2={plotX1} y2={plotBottom} stroke="var(--hairline)" />

          {buckets.map((bucket, idx) => {
            const centerX = plotX0 + (idx + 0.5) * colWidth
            const barX = centerX - barWidth / 2
            const h =
              bucket.avgWhPerKm != null
                ? Math.max(8, Math.round((Math.min(bucket.avgWhPerKm, maxWh) / maxWh) * (plotH - 4)))
                : 4
            const y = plotBottom - h
            const isSel = idx === activeTempIdx
            return (
              <g
                key={bucket.id}
                role="button"
                tabIndex={0}
                aria-label={`${bucket.label}，${bucket.trips} 次行程${bucket.avgWhPerKm != null ? `，能耗 ${bucket.avgWhPerKm} Wh/km` : ''}${bucket.rangeEfficiencyPct != null ? `，达成率 ${bucket.rangeEfficiencyPct}%` : ''}`}
                aria-pressed={isSel}
                className="cursor-pointer"
                onClick={() => setSelectedTempState({ key: cacheKey ?? '', idx })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    setSelectedTempState({ key: cacheKey ?? '', idx })
                  }
                }}
              >
                <rect x={centerX - colWidth / 2} y="6" width={colWidth} height="110" fill="transparent" />
                <path
                  d={topRoundedBarPath(barX, y, barWidth, h, 5)}
                  fill="var(--accent-sky)"
                  opacity={bucket.avgWhPerKm == null ? 0.12 : isSel ? 0.88 : 0.28}
                />
                <text
                  x={centerX}
                  y="113"
                  textAnchor="middle"
                  fill={isSel ? 'var(--ink-primary)' : 'var(--ink-muted)'}
                  fontSize="10"
                  fontWeight={isSel ? '600' : '400'}
                >
                  {bucket.label}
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
            <h2 className="text-[16px] font-semibold ink-primary">驾驶分析</h2>
            {driving && driving.scoredTrips > 0 ? (
              <p className="mt-0.5 text-[12px] tabular-nums ink-muted">
                基于周期内 {driving.scoredTrips} 次已评行程聚合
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
            <span className="ml-1 text-[12px] ink-muted">
              {driving?.overall != null ? `分 · ${scoreTag(driving.overall)}` : '暂无评分样本'}
            </span>
          </div>
        </div>

        <div className="mb-2 space-y-3 pb-2">
          {scoreDims.map((dim) => (
            <div key={dim.name} className="flex items-center gap-3 text-[14px] tabular-nums">
              <span className="w-12 text-[12px] ink-secondary">{dim.name}</span>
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
              <span className="w-7 text-right text-[14px] font-medium ink-primary">{dim.val ?? '—'}</span>
            </div>
          ))}
          {driving && driving.scoredTrips === 0 ? (
            <p className="pt-1 text-[12px] ink-muted">
              打开任意行程详情页后会自动计算并缓存该次驾驶评分，随后自动汇总到此处。
            </p>
          ) : null}
        </div>

        {/* 周期亮点行程 */}
        <div className="mt-1 divide-y" style={{ borderColor: 'var(--hairline)' }}>
          {mostEfficient ? (
            <Link
              href={`/trip/${mostEfficient.id}`}
              className="flex items-center justify-between gap-3 py-3.5 transition-opacity active:opacity-60"
              style={{ borderColor: 'var(--hairline)' }}
            >
              <div className="min-w-0">
                <div className="text-[14px] font-medium ink-primary">最省电行程</div>
                <div className="mt-0.5 truncate text-[12px] tabular-nums ink-muted">
                  {mostEfficient.startAddress} → {mostEfficient.endAddress} · {mostEfficient.distanceKm} km
                </div>
              </div>
              <div className="shrink-0 text-[12px] font-medium tabular-nums ink-primary">
                {mostEfficient.whPerKm != null ? `${mostEfficient.whPerKm} Wh/km ›` : '查看 ›'}
              </div>
            </Link>
          ) : null}

          {longest ? (
            <Link
              href={`/trip/${longest.id}`}
              className="flex items-center justify-between gap-3 py-3.5 transition-opacity active:opacity-60"
              style={{ borderColor: 'var(--hairline)' }}
            >
              <div className="min-w-0">
                <div className="text-[14px] font-medium ink-primary">最长行程</div>
                <div className="mt-0.5 truncate text-[12px] tabular-nums ink-muted">
                  {longest.startAddress} → {longest.endAddress}
                  {longest.whPerKm != null ? ` · ${longest.whPerKm} Wh/km` : ''}
                </div>
              </div>
              <div className="shrink-0 text-[12px] font-medium tabular-nums ink-primary">
                {longest.distanceKm} km ›
              </div>
            </Link>
          ) : null}

          {!mostEfficient && !longest ? (
            <p className="py-8 text-center text-[14px] ink-muted">该时间段暂无亮点行程</p>
          ) : null}
        </div>
      </section>
    </div>
  )
}
