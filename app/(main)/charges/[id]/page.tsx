import { notFound } from 'next/navigation'
import BackLink from '@/components/BackLink'
import ChargeCurve from '@/components/ChargeCurve'
import { getChargeById, getChargeSamples } from '@/lib/vehicle-data'
import { formatDuration } from '@/lib/utils'

export const dynamic = 'force-dynamic'

function one(value: number | null) {
  if (value == null) return '—'
  return value.toFixed(1).replace(/\.0$/, '')
}

function when(value: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour12: false,
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default async function ChargeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const chargeId = Number(id)
  if (!Number.isInteger(chargeId)) notFound()
  const [charge, samples] = await Promise.all([
    getChargeById(chargeId),
    getChargeSamples(chargeId),
  ])
  if (!charge) notFound()

  const rangeGain = charge.startRangeKm != null && charge.endRangeKm != null
    ? charge.endRangeKm - charge.startRangeKm
    : null

  return (
    <main className="pt-3">
      <BackLink href="/charges" />
      <h1 className="mt-1 text-2xl">{charge.place || '未知地点'}</h1>
      {charge.address ? <p className="mt-2 text-sm text-neutral-500">{charge.address}</p> : null}
      <p className="mt-2 text-sm text-neutral-400">
        {when(charge.startDate)} – {when(charge.endDate)}
      </p>

      <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 md:grid-cols-4">
        <Stat value={one(charge.energyKwh)} unit="kWh" label="充入电量" />
        <Stat value={`${charge.startBattery ?? '—'} → ${charge.endBattery ?? '—'}`} unit="%" label="电量" />
        <Stat value={formatDuration(charge.durationMin)} label="时长" />
        <Stat value={one(charge.powerKw)} unit="kW" label="最大功率" />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
        <Stat value={charge.cost == null ? '—' : `¥${one(charge.cost)}`} label="费用" small />
        <Stat value={one(charge.energyUsedKwh)} unit="kWh" label="电表用电" small />
        <Stat value={rangeGain == null ? '—' : one(rangeGain)} unit="km" label="续航增加" small />
        <Stat value={one(charge.outsideTemp)} unit="°" label="车外" small />
      </div>

      <ChargeCurve samples={samples} />
    </main>
  )
}

function Stat({ value, unit, label, small }: { value: string; unit?: string; label: string; small?: boolean }) {
  return (
    <div>
      <div className={`${small ? 'text-2xl' : 'text-4xl'} font-medium tabular-nums`}>
        {value}
        {unit ? <span className="ml-1 text-base font-normal text-neutral-400">{unit}</span> : null}
      </div>
      <div className="mt-1 text-xs text-neutral-400">{label}</div>
    </div>
  )
}
