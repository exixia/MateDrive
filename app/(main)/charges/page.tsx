'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import DateFilterSheet from '@/components/DateFilterSheet'
import SegmentedControl from '@/components/SegmentedControl'
import Stat, { DurationValue } from '@/components/Stat'
import { useCachedFetch } from '@/hooks/use-cached-fetch'
import { useGlobalDateRange } from '@/hooks/use-date-range'
import { useSelectedCar } from '@/hooks/use-selected-car'
import { formatDuration } from '@/lib/utils'
import type { BatteryHealthSummary, ChargesResponse } from '@/lib/vehicle-data'

const CHARGE_SUB_TABS = [
  { value: 'records', label: '充电记录' },
  { value: 'health', label: '电池健康' },
] as const

function formatChargeTime(iso: string): string {
  const shifted = new Date(new Date(iso).getTime() + 8 * 60 * 60 * 1000)
  const y = shifted.getUTCFullYear()
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const d = String(shifted.getUTCDate()).padStart(2, '0')
  const hh = String(shifted.getUTCHours()).padStart(2, '0')
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0')
  return `${y}-${m}-${d} ${hh}:${mm}`
}

function formatYearMonth(iso: string): string {
  const shifted = new Date(new Date(iso).getTime() + 8 * 60 * 60 * 1000)
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`
}

function ChargesPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { carId } = useSelectedCar()
  const { preset, from, to } = useGlobalDateRange()

  const subTab: 'records' | 'health' = searchParams.get('tab') === 'health' ? 'health' : 'records'

  const [selectedBarState, setSelectedBarState] = useState<{ key: string; idx: number | null }>({
    key: '',
    idx: null,
  })
  const [selectedHealthState, setSelectedHealthState] = useState<{ key: string; idx: number | null }>({
    key: '',
    idx: null,
  })

  const chargesKey = carId != null ? `charges-v2:${carId}:${preset}:${from}:${to}` : null
  const chargesUrl =
    carId != null && subTab === 'records'
      ? `/api/charges?${new URLSearchParams({ carId: String(carId), preset, from, to })}`
      : null
  const healthKey = carId != null ? `battery-health:${carId}` : null
  const healthUrl = carId != null && subTab === 'health' ? `/api/battery-health?carId=${carId}` : null

  const {
    data: chargesData,
    error: chargesError,
    retry: retryCharges,
  } = useCachedFetch<ChargesResponse>(chargesKey, chargesUrl, 20_000)

  const {
    data: healthData,
    error: healthError,
    retry: retryHealth,
  } = useCachedFetch<BatteryHealthSummary>(healthKey, healthUrl, 60_000)

  const selectedBarIdx = selectedBarState.key === (chargesKey ?? '') ? selectedBarState.idx : null
  const selectedHealthIdx = selectedHealthState.key === (healthKey ?? '') ? selectedHealthState.idx : null

  function switchSubTab(next: 'records' | 'health') {
    if (next === 'health') {
      router.replace('/charges?tab=health', { scroll: false })
    } else {
      router.replace('/charges', { scroll: false })
    }
  }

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

    return (
      <div className="page-enter pt-5">
        <div className="flex items-center justify-between">
          <SegmentedControl
            options={CHARGE_SUB_TABS}
            value="health"
            onChange={switchSubTab}
            ariaLabel="充电页面视图切换"
          />
        </div>

        {/* 电池健康三列摘要 */}
        <div className="mt-6 grid grid-cols-3 gap-2 pb-1 tabular-nums">
          <Stat
            label="电池健康度"
            value={healthData?.healthPct != null ? healthData.healthPct.toFixed(1) : '—'}
            unit={healthData?.healthPct != null ? '%' : undefined}
            accentColor="var(--accent-green-text)"
            inheritUnitColor
          />
          <Stat
            label="满电预估"
            value={healthData?.currentFullRangeKm != null ? Math.round(healthData.currentFullRangeKm) : '—'}
            unit="km"
            sub={`基准 ${healthData?.baselineFullRangeKm != null ? `${Math.round(healthData.baselineFullRangeKm)} km` : '—'}`}
            align="center"
          />
          <Stat
            label="累计衰减"
            value={healthData?.degradationPct != null ? `-${healthData.degradationPct.toFixed(1)}` : '—'}
            unit={healthData?.degradationPct != null ? '%' : undefined}
            sub={lastOdo > 0 ? `${(lastOdo / 10000).toFixed(1)} 万公里` : '—'}
            align="right"
            accentColor="var(--ink-secondary)"
          />
        </div>

        {/* 交互式衰减曲线 */}
        <div className="mt-5 pb-5 hairline-b">
          {healthError && !healthData ? (
            <div className="py-10 text-center">
              <button
                type="button"
                onClick={retryHealth}
                className="inline-flex min-h-[36px] items-center gap-1 px-3 text-[14px] ink-secondary active:opacity-60"
              >
                <span>加载失败 ·</span>
                <span style={{ color: 'var(--accent-sky)' }}>点击重试</span>
              </button>
            </div>
          ) : points.length < 2 ? (
            <p className="py-10 text-center text-[14px] ink-muted">
              {healthData ? '高电量有效充电样本不足，暂无法绘制衰减趋势' : '正在加载电池健康趋势…'}
            </p>
          ) : (
            <>
              <div className="mb-2 flex items-center justify-between text-[12px] tabular-nums">
                <span className="font-medium ink-secondary">
                  {activePt
                    ? `${formatYearMonth(activePt.date)}${activePt.odometerKm != null ? ` · ${(activePt.odometerKm / 10000).toFixed(1)} 万 km` : ''}`
                    : ''}
                </span>
                <span className="font-semibold" style={{ color: 'var(--accent-green-text)' }}>
                  {activePt ? `健康度 ${activePt.healthPct.toFixed(1)}% · ${Math.round(activePt.fullRangeKm)} km` : ''}
                </span>
              </div>
              <svg viewBox="0 0 320 116" className="w-full" fill="none" role="img" aria-label="电池健康衰减趋势图">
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
                  const label = `${formatYearMonth(c.date)} 健康度 ${c.healthPct.toFixed(1)}% 满电预估 ${Math.round(c.fullRangeKm)} km`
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
                <span>{firstOdo.toLocaleString('zh-CN')} km</span>
                <span>{midOdo.toLocaleString('zh-CN')} km</span>
                <span>{lastOdo.toLocaleString('zh-CN')} km</span>
              </div>
            </>
          )}
        </div>

        {/* 近期高电量校准样本 */}
        <div className="mt-4">
          <div className="mb-2 text-[12px] font-medium ink-secondary">近期高电量校准样本（≥75%）</div>
          <div className="divide-y" style={{ borderColor: 'var(--hairline)' }}>
            {(healthData?.recentSamples ?? []).length === 0 ? (
              <p className="py-6 text-center text-[14px] ink-muted">暂无高电量充电样本</p>
            ) : (
              (healthData?.recentSamples ?? []).map((sample, idx) => (
                <div
                  key={`${sample.date}-${idx}`}
                  className="flex items-center justify-between py-3 text-[14px] tabular-nums"
                  style={{ borderColor: 'var(--hairline)' }}
                >
                  <div>
                    <span className="font-medium ink-primary">{formatYearMonth(sample.date)}</span>
                    <span className="ml-2 text-[12px] ink-muted">
                      {sample.odometerKm != null ? `${sample.odometerKm.toLocaleString('zh-CN')} km` : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="font-medium ink-primary">{sample.healthPct.toFixed(1)}%</span>
                    <span className="ml-2 text-[12px] ink-muted">{Math.round(sample.fullRangeKm)} km</span>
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
  const records = chargesData?.records ?? []
  const totalKwh = chargesData?.totalKwh ?? 0
  const sessionCount = chargesData?.sessionCount ?? 0
  const totalDurationMin = chargesData?.totalDurationMin ?? 0
  const acKwh = chargesData?.acKwh ?? 0
  const dcKwh = chargesData?.dcKwh ?? 0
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

  return (
    <div className="page-enter pt-5">
      {/* 顶部分段切换 + 全局日期筛选胶囊 */}
      <div className="flex items-center justify-between gap-2">
        <SegmentedControl
          options={CHARGE_SUB_TABS}
          value="records"
          onChange={switchSubTab}
          ariaLabel="充电页面视图切换"
        />
        <DateFilterSheet onSelect={() => setSelectedBarState({ key: '', idx: null })} />
      </div>

      {/* 100% 原生准确三列汇总 */}
      <div className="mt-6 grid grid-cols-3 gap-2 pb-1 tabular-nums">
        <Stat
          label="总充入电量"
          value={isLoaded ? totalKwh.toFixed(1).replace(/\.0$/, '') : '—'}
          unit="kWh"
        />
        <Stat
          label="充电次数"
          value={isLoaded ? sessionCount : '—'}
          unit="次"
          align="center"
        />
        <Stat
          label="总充电时长"
          value={isLoaded ? <DurationValue minutes={totalDurationMin} allowZero /> : '—'}
          align="right"
        />
      </div>

      {/* AC / DC 电量占比条 */}
      <div className="mt-5 pb-1">
        <div className="mb-2 flex items-center justify-between text-[12px] tabular-nums">
          <span className="ink-secondary">
            AC 慢充 <strong className="font-medium ink-primary">{acPct}%</strong>
            {acKwh > 0 ? <span className="ml-1 ink-muted">({acKwh.toFixed(1)} kWh)</span> : null}
          </span>
          <span className="ink-secondary">
            DC 快充 <strong className="font-medium ink-primary">{dcPct}%</strong>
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
              ? `${activeBar.label} · ${activeBar.totalKwh.toFixed(1)} kWh · ${activeBar.count} 次`
              : '暂无充入数据'}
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
              <span>加载失败 ·</span>
              <span style={{ color: 'var(--accent-sky)' }}>点击重试</span>
            </button>
          </div>
        ) : buckets.length === 0 ? (
          <div className="flex h-[96px] items-center justify-center text-[12px] ink-muted">
            {isLoaded ? '该时间段暂无充电记录' : '正在加载充电数据…'}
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

      {/* 充电记录列表（细线分隔） */}
      <div className="mt-1 divide-y" style={{ borderColor: 'var(--hairline)' }}>
        {chargesError && !isLoaded ? (
          <div className="py-10 text-center">
            <button
              type="button"
              onClick={retryCharges}
              className="inline-flex min-h-[36px] items-center gap-1 px-3 text-[14px] ink-secondary active:opacity-60"
            >
              <span>加载失败 ·</span>
              <span style={{ color: 'var(--accent-sky)' }}>点击重试</span>
            </button>
          </div>
        ) : records.length === 0 ? (
          <p className="py-10 text-center text-[14px] ink-muted">
            {isLoaded ? '该时间段暂无充电记录' : '正在加载充电记录…'}
          </p>
        ) : (
          records.map((record) => {
            const isAc = record.chargeType === 'AC'
            return (
              <Link
                key={record.id}
                href={`/charges/${record.id}`}
                className="flex items-center justify-between gap-3 py-3.5 transition-opacity active:opacity-60"
                style={{ borderColor: 'var(--hairline)' }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-medium ink-primary">
                      {record.place || '未知地点'}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[12px] tracking-[0.02em] ink-secondary">
                      <i
                        className="inline-block h-1.5 w-1.5 rounded-full"
                        style={{ background: isAc ? 'var(--accent-green)' : 'var(--accent-amber)' }}
                        aria-hidden="true"
                      />
                      {record.chargeType}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[12px] tabular-nums ink-muted">
                    {formatChargeTime(record.startDate)} · {record.startBattery ?? '—'}% → {record.endBattery ?? '—'}% ·{' '}
                    {formatDuration(record.durationMin)}
                  </div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <div className="text-[14px] font-medium ink-primary">
                    +{record.energyKwh != null ? record.energyKwh.toFixed(1) : '—'} kWh
                  </div>
                  <div className="mt-0.5 text-[12px] ink-muted">
                    {record.cost != null
                      ? `¥${record.cost.toFixed(2)}`
                      : record.powerKw != null
                        ? `${Math.round(record.powerKw)} kW`
                        : '—'}
                  </div>
                </div>
              </Link>
            )
          })
        )}
      </div>
    </div>
  )
}

export default function ChargesPage() {
  return (
    <Suspense fallback={<div className="py-16 text-center text-[12px] ink-muted">正在加载充电数据…</div>}>
      <ChargesPageInner />
    </Suspense>
  )
}
