import { notFound } from 'next/navigation'
import ChargeCostSection from '@/components/ChargeCostSection'
import ChargeCurve from '@/components/ChargeCurve'
import SecondaryTopBar from '@/components/SecondaryTopBar'
import { parsePositiveInt32 } from '@/lib/server-cache'
import { formatDuration } from '@/lib/utils'
import { getChargeById, getChargeSamples } from '@/lib/vehicle-data'

export const dynamic = 'force-dynamic'

function one(value: number | null) {
  if (value == null) return '—'
  return value.toFixed(1).replace(/\.0$/, '')
}

function formatDateDay(value: string): string {
  const shifted = new Date(new Date(value).getTime() + 8 * 60 * 60 * 1000)
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`
}

function formatClock(value: string | null): string {
  if (!value) return '进行中'
  return new Date(value).toLocaleTimeString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default async function ChargeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const chargeId = parsePositiveInt32(id)
  if (chargeId == null) notFound()

  const charge = await getChargeById(chargeId)
  if (!charge) notFound()
  const samples = await getChargeSamples(chargeId, Boolean(charge.endDate))

  const rangeGain =
    charge.startRangeKm != null && charge.endRangeKm != null
      ? charge.endRangeKm - charge.startRangeKm
      : null

  const isAc = charge.chargeType === 'AC'
  const metrics: Array<[string, string]> = [
    ['充入电量', `${one(charge.energyKwh)} kWh`],
    ['起止电量', `${charge.startBattery ?? '—'}% → ${charge.endBattery ?? '—'}%`],
    ['充电时长', formatDuration(charge.durationMin)],
    ['峰值功率', `${one(charge.powerKw)} kW`],
    ['电表用电', `${one(charge.energyUsedKwh)} kWh`],
    ['续航增加', rangeGain == null ? '—' : `+${one(rangeGain)} km`],
    ['车外温度', charge.outsideTemp == null ? '—' : `${charge.outsideTemp.toFixed(1)}°C`],
  ]

  const startDay = formatDateDay(charge.startDate)
  const endDay = charge.endDate ? formatDateDay(charge.endDate) : ''
  const chargeTimeText = !charge.endDate
    ? `${startDay} · ${formatClock(charge.startDate)} – 进行中`
    : endDay !== startDay
      ? `${startDay} ${formatClock(charge.startDate)} – ${endDay} ${formatClock(charge.endDate)}`
      : `${startDay} · ${formatClock(charge.startDate)} – ${formatClock(charge.endDate)}`

  return (
    <div className="page-enter">
      <SecondaryTopBar title="充电详情" fallbackHref="/charges" />
      <main className="px-6 pb-12 pt-5">
        <div className="flex items-center gap-2">
          <h2 className="truncate text-[16px] font-semibold ink-primary">
            {charge.place || '未知地点'}
          </h2>
          <span className="inline-flex shrink-0 items-center gap-1 text-[12px] tracking-[0.02em] ink-secondary">
            <i
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ background: isAc ? 'var(--accent-green)' : 'var(--accent-amber)' }}
              aria-hidden="true"
            />
            {isAc ? 'AC 慢充' : 'DC 快充'}
          </span>
        </div>

        {charge.address ? (
          <p className="mt-1 text-[12px] leading-relaxed ink-muted">{charge.address}</p>
        ) : null}
        <p className="mt-0.5 text-[12px] tabular-nums ink-muted">{chargeTimeText}</p>

        {/* 交互式双轴双曲线（左轴功率 / 右轴电量 / X轴时间刻度） */}
        <ChargeCurve samples={samples} />

        {/* 核心指标网格 */}
        <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 pb-5 tabular-nums hairline-b">
          {metrics.map(([label, value]) => (
            <div key={label}>
              <div className="text-[12px] ink-muted">{label}</div>
              <div className="mt-0.5 text-[14px] font-medium ink-primary">{value}</div>
            </div>
          ))}
        </div>

        {/* 底部唯一电费区块 */}
        <ChargeCostSection
          chargeId={charge.id}
          initialBreakdown={
            charge.costBreakdown ?? { hasCost: false, source: null, total: null, lines: [] }
          }
        />
      </main>
    </div>
  )
}
