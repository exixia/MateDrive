'use client'

import ChargeCostSection from '@/components/ChargeCostSection'
import ChargeCurve from '@/components/ChargeCurve'
import { usePreferences } from '@/components/PreferencesProvider'
import SecondaryTopBar from '@/components/SecondaryTopBar'
import { formatDuration } from '@/lib/utils'
import type { ChargeRecord, ChargeSample } from '@/lib/vehicle-data'

function one(value: number | null) {
  if (value == null) return '—'
  return value.toFixed(1).replace(/\.0$/, '')
}

export default function ChargeDetailView({
  charge,
  samples,
}: {
  charge: ChargeRecord
  samples: ChargeSample[]
}) {
  const {
    t,
    formatDistanceWithUnit,
    formatTempWithUnit,
    formatDate,
    formatTime,
  } = usePreferences()

  const rangeGain =
    charge.startRangeKm != null && charge.endRangeKm != null
      ? charge.endRangeKm - charge.startRangeKm
      : null

  const isAc = charge.chargeType === 'AC'
  const metrics: Array<[string, string]> = [
    [t('chargeDetail.energyAdded'), `${one(charge.energyKwh)} kWh`],
    [t('chargeDetail.socRange'), `${charge.startBattery ?? '—'}% → ${charge.endBattery ?? '—'}%`],
    [t('chargeDetail.duration'), formatDuration(charge.durationMin)],
    [t('chargeDetail.peakPower'), `${one(charge.powerKw)} kW`],
    [t('chargeDetail.energyUsed'), `${one(charge.energyUsedKwh)} kWh`],
    [
      t('chargeDetail.rangeGain'),
      rangeGain == null ? '—' : `+${formatDistanceWithUnit(rangeGain, 1)}`,
    ],
    [
      t('chargeDetail.outsideTemp'),
      charge.outsideTemp == null ? '—' : formatTempWithUnit(charge.outsideTemp, 1),
    ],
  ]

  const startDay = formatDate(charge.startDate)
  const endDay = charge.endDate ? formatDate(charge.endDate) : ''
  const chargeTimeText = !charge.endDate
    ? `${startDay} · ${formatTime(charge.startDate)} – ${t('common.inProgress')}`
    : endDay !== startDay
      ? `${startDay} ${formatTime(charge.startDate)} – ${endDay} ${formatTime(charge.endDate)}`
      : `${startDay} · ${formatTime(charge.startDate)} – ${formatTime(charge.endDate)}`

  return (
    <div className="page-enter">
      <SecondaryTopBar title={t('chargeDetail.title')} fallbackHref="/charges" />
      <main className="px-6 pb-12 pt-5">
        <div className="flex items-center gap-2">
          <h2 className="truncate text-[16px] font-semibold ink-primary">
            {charge.place || t('common.unknownPlace')}
          </h2>
          <span className="inline-flex shrink-0 items-center gap-1 text-[13px] tracking-[0.02em] ink-secondary">
            <i
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ background: isAc ? 'var(--accent-green)' : 'var(--accent-amber)' }}
              aria-hidden="true"
            />
            {isAc ? t('charges.acSlow') : t('charges.dcFast')}
          </span>
        </div>

        {charge.address ? (
          <p className="mt-1 text-[13px] leading-relaxed ink-muted">{charge.address}</p>
        ) : null}
        <p className="mt-0.5 text-[13px] tabular-nums ink-muted">{chargeTimeText}</p>

        {/* 交互式双轴双曲线 */}
        <ChargeCurve samples={samples} />

        {/* 核心指标网格 */}
        <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 pb-5 tabular-nums hairline-b">
          {metrics.map(([label, value]) => (
            <div key={label}>
              <div className="text-[13px] ink-muted">{label}</div>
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
