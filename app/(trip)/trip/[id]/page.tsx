import { notFound } from 'next/navigation'
import DrivingScoreCard from '@/components/DrivingScoreCard'
import SecondaryTopBar from '@/components/SecondaryTopBar'
import Stat, { DurationValue } from '@/components/Stat'
import TripMap from '@/components/TripMap'
import { getTripById, getTripPositions, type Position } from '@/lib/database'
import { parsePositiveInt32 } from '@/lib/server-cache'
import { calculateDistance } from '@/lib/utils'

export const dynamic = 'force-dynamic'

function num(value: unknown): number | null {
  if (value == null || value === '') return null
  const parsed = globalThis.Number(value)
  return globalThis.Number.isFinite(parsed) ? parsed : null
}

function formatDateDay(value: Date | string | null): string {
  if (!value) return ''
  const shifted = new Date(new Date(value).getTime() + 8 * 60 * 60 * 1000)
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`
}

function formatClock(value: Date | string | null): string {
  if (!value) return ''
  return new Date(value).toLocaleTimeString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  })
}

function computeElevationChange(
  dbAscent: number | null,
  dbDescent: number | null,
  positions: Position[]
): { ascent: number; descent: number } {
  if (dbAscent != null && dbDescent != null && (dbAscent > 0 || dbDescent > 0)) {
    return { ascent: Math.round(dbAscent), descent: Math.round(dbDescent) }
  }
  let ascent = 0
  let descent = 0
  let prev: number | null = null
  for (const pos of positions) {
    const elev = num(pos.elevation)
    if (elev == null) continue
    if (prev != null) {
      const diff = elev - prev
      if (diff >= 2) ascent += diff
      else if (diff <= -2) descent += Math.abs(diff)
    }
    prev = elev
  }
  return { ascent: Math.round(ascent), descent: Math.round(descent) }
}

export default async function TripDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const tripId = parsePositiveInt32(id)
  if (tripId == null) notFound()

  const trip = await getTripById(tripId)
  if (!trip) notFound()

  const positions = await getTripPositions(tripId, Boolean(trip.end_date))
  const distance = num(trip.distance) ?? calculateDistance(trip.start_km, trip.end_km) ?? 0
  const durationMin = num(trip.duration_min)
  const avgSpeed = distance > 0 && durationMin != null && durationMin > 0 ? Math.round(distance / (durationMin / 60)) : null
  const maxSpeed = num(trip.speed_max)
  const outTemp = num(trip.outside_temp_avg)
  const maxPower = num(trip.power_max)
  const rawMinPower = num(trip.power_min)
  // 峰值回收功率去掉负号显示为正数
  const regenPower = rawMinPower != null ? Math.abs(Math.round(rawMinPower)) : null

  const startRange = num(trip.start_rated_range_km)
  const endRange = num(trip.end_rated_range_km)
  const usedRangeKm = startRange != null && endRange != null ? startRange - endRange : null
  const rangeEfficiencyPct =
    distance >= 1 && usedRangeKm != null && usedRangeKm > 0.5
      ? Math.round((distance / usedRangeKm) * 100)
      : null
  const efficiency = num(trip.car_efficiency) ?? 0.15
  const kwhUsed = usedRangeKm != null ? Number((usedRangeKm * efficiency).toFixed(1)) : null
  const whPerKm = distance > 0 && kwhUsed != null && kwhUsed > 0 ? Math.round((kwhUsed * 1000) / distance) : null

  const startSoc = num(trip.start_battery_level) ?? num(positions[0]?.battery_level)
  const endSoc = num(trip.end_battery_level) ?? num(positions[positions.length - 1]?.battery_level)
  const socDelta = startSoc != null && endSoc != null ? Math.round(startSoc - endSoc) : null

  const { ascent, descent } = computeElevationChange(num(trip.ascent), num(trip.descent), positions)
  const showElevation = ascent > 50 || descent > 50

  const secondaryMetrics: Array<[string, string]> = [
    ['平均速度', avgSpeed != null ? `${avgSpeed} km/h` : '—'],
    ['最高极速', maxSpeed != null ? `${Math.round(maxSpeed)} km/h` : '—'],
    ['最大输出功率', maxPower != null ? `${Math.round(maxPower)} kW` : '—'],
    ['峰值回收功率', regenPower != null ? `${regenPower} kW` : '—'],
    ['续航达成率', rangeEfficiencyPct != null ? `${rangeEfficiencyPct}%` : '—'],
    ['车外温度', outTemp != null ? `${outTemp.toFixed(1)}°C` : '—'],
  ]
  if (showElevation) {
    const usedRangeLabel =
      usedRangeKm == null
        ? '—'
        : usedRangeKm < 0
          ? `+${Math.abs(usedRangeKm).toFixed(1)} km`
          : `${usedRangeKm.toFixed(1)} km`
    secondaryMetrics.push(['表显消耗', usedRangeLabel], ['海拔变化', `↑ ${ascent}m · ↓ ${descent}m`])
  }

  const clampedStartSoc = startSoc != null ? Math.max(0, Math.min(100, startSoc)) : null
  const clampedEndSoc = endSoc != null ? Math.max(0, Math.min(100, endSoc)) : null
  const baseSocPct =
    clampedStartSoc != null && clampedEndSoc != null
      ? Math.min(clampedStartSoc, clampedEndSoc)
      : 0
  const deltaSocPct =
    clampedStartSoc != null && clampedEndSoc != null
      ? Math.abs(clampedStartSoc - clampedEndSoc)
      : 0
  const isRegenGain = socDelta != null && socDelta < 0

  const startDay = formatDateDay(trip.start_date)
  const endDay = trip.end_date ? formatDateDay(trip.end_date) : ''
  const startClock = formatClock(trip.start_date)
  const endTimeText = !trip.end_date
    ? '进行中'
    : endDay && endDay !== startDay
      ? `${endDay} ${formatClock(trip.end_date)}`
      : formatClock(trip.end_date)

  return (
    <div className="page-enter">
      {/* 顶部统一返回栏（返回按钮不悬浮在地图上） */}
      <SecondaryTopBar title="行程详情" fallbackHref="/footprint" />

      <main className="pb-12">
        {/* 嵌入式高德轨迹地图（底部柔和渐隐衔接画布） */}
        <div className="relative h-[232px] w-full overflow-hidden">
          <TripMap positions={positions} />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-8"
            style={{
              background: 'linear-gradient(to top, var(--canvas-bg) 0%, transparent 100%)',
            }}
          />
        </div>

        <div className="px-6 pt-4">
          {/* 起终点与起止时间（左右对称 + 正中箭头，跨日自动展示结束日期） */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 pb-5 hairline-b">
            <div className="min-w-0">
              <div className="flex items-start gap-1.5 text-[14px] font-semibold leading-snug ink-primary">
                <span
                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                  style={{ background: 'var(--accent-green)' }}
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words">{trip.start_address || '出发地'}</span>
              </div>
              <div className="mt-1 pl-3.5 text-[12px] tabular-nums ink-muted">
                {startDay} {startClock}
              </div>
            </div>

            <svg
              className="h-4 w-4 shrink-0 ink-muted"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12h14" />
              <path d="m13 6 6 6-6 6" />
            </svg>

            <div className="min-w-0 text-right">
              <div className="inline-flex max-w-full items-start justify-end gap-1.5 text-[14px] font-semibold leading-snug ink-primary">
                <span
                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                  style={{ background: 'var(--accent-red)' }}
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words text-left">{trip.end_address || '目的地'}</span>
              </div>
              <div className="mt-1 text-[12px] tabular-nums ink-muted">{endTimeText}</div>
            </div>
          </div>

          {/* 电量消耗图示（实绿剩余段 + 琥珀斜纹消耗段 + 矢量箭头） */}
          {clampedStartSoc != null && clampedEndSoc != null ? (
            <div className="mt-5 pb-5 tabular-nums hairline-b">
              <div className="mb-2.5 flex items-center justify-between text-[14px]">
                <span className="inline-flex items-center gap-1.5 font-medium ink-primary">
                  <span>{Math.round(clampedStartSoc)}%</span>
                  <svg
                    className="h-3.5 w-3.5 ink-muted"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 12h14" />
                    <path d="m13 6 6 6-6 6" />
                  </svg>
                  <span>{Math.round(clampedEndSoc)}%</span>
                </span>
                <span className="text-[12px] ink-secondary">
                  {isRegenGain
                    ? `回收 ${Math.abs(socDelta ?? 0)}%`
                    : `消耗 ${Math.max(0, socDelta ?? 0)}%`}
                  {kwhUsed != null ? ` · ${Math.abs(kwhUsed).toFixed(1)} kWh` : ''}
                </span>
              </div>
              <div
                className="relative h-2 w-full overflow-hidden rounded-full"
                style={{ background: 'var(--surface-tint)' }}
              >
                <div
                  className="absolute left-0 top-0 h-full rounded-l-full"
                  style={{
                    width: `${baseSocPct}%`,
                    background: 'var(--accent-green)',
                    borderRadius: deltaSocPct === 0 ? '9999px' : undefined,
                  }}
                />
                {deltaSocPct > 0 ? (
                  <div
                    className={`absolute top-0 h-full rounded-r-full ${
                      isRegenGain ? '' : 'soc-consumed-hatch'
                    }`}
                    style={{
                      left: `${baseSocPct}%`,
                      width: `${deltaSocPct}%`,
                      backgroundColor: isRegenGain ? 'var(--accent-green)' : undefined,
                      opacity: isRegenGain ? 0.5 : 1,
                    }}
                  />
                ) : null}
              </div>
            </div>
          ) : null}

          {/* 核心三项 KPI（距离 / 时长 / 能耗，无卡片纯细线分隔） */}
          <div className="mt-5 grid grid-cols-3 gap-3 pb-5 tabular-nums hairline-b">
            <Stat label="行驶距离" value={distance.toFixed(1)} unit="km" />
            <Stat label="行驶时长" value={<DurationValue minutes={trip.duration_min} />} align="center" />
            <Stat
              label="平均能耗"
              value={whPerKm != null ? whPerKm : '—'}
              unit={whPerKm != null ? 'Wh/km' : undefined}
              align="right"
            />
          </div>

          {/* 次级遥测网格 */}
          <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 tabular-nums">
            {secondaryMetrics.map(([label, value]) => (
              <div key={label}>
                <div className="text-[12px] ink-muted">{label}</div>
                <div className="mt-0.5 text-[14px] font-medium ink-primary">{value}</div>
              </div>
            ))}
          </div>

          {/* 驾驶评分 */}
          <DrivingScoreCard tripId={tripId} />
        </div>
      </main>
    </div>
  )
}
