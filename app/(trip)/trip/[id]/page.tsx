import { notFound } from 'next/navigation'
import BackLink from '@/components/BackLink'
import { getTripById, getTripPositions } from '@/lib/database'
import TripMap from '@/components/TripMap'
import DrivingScoreCard from '@/components/DrivingScoreCard'
import { formatDuration, calculateDistance } from '@/lib/utils'

export const dynamic = 'force-dynamic'

function one(value: unknown) {
  const num = globalThis.Number(value)
  return globalThis.Number.isFinite(num) ? num.toFixed(1).replace(/\.0$/, '') : '—'
}

function shanghai(value: Date | string | null, options: Intl.DateTimeFormatOptions) {
  if (!value) return ''
  return new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false, ...options })
}

export default async function TripDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const tripId = parseInt(id)
  if (isNaN(tripId)) notFound()

  const trip = await getTripById(tripId)
  if (!trip) notFound()

  const positions = await getTripPositions(tripId)
  const distance = trip.distance || calculateDistance(trip.start_km, trip.end_km)
  const energy = trip.start_rated_range_km != null && trip.end_rated_range_km != null
    ? globalThis.Number(trip.start_rated_range_km) - globalThis.Number(trip.end_rated_range_km)
    : null
  const saved = energy != null && energy < 0

  return (
    <main className="pt-3 text-foreground">
      <div className="mb-2 flex items-center justify-between">
        <BackLink href="/" />
        <p className="text-sm text-neutral-400">
          {shanghai(trip.start_date, { month: 'numeric', day: 'numeric' })}
        </p>
      </div>

      <div className="h-72 overflow-hidden">
        <TripMap positions={positions} />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-6">
        <div>
          <div className="text-xs text-neutral-400">出发 {shanghai(trip.start_date, { hour: '2-digit', minute: '2-digit' })}</div>
          <div className="mt-1 text-lg">{trip.start_address || '出发地'}</div>
        </div>
        <div className="text-right">
          <div className="text-xs text-neutral-400">到达 {shanghai(trip.end_date, { hour: '2-digit', minute: '2-digit' })}</div>
          <div className="mt-1 text-lg">{trip.end_address || '到达地'}</div>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 md:grid-cols-4">
        <Stat value={distance ? `${one(distance)}` : '—'} unit="km" label="行驶距离" />
        <Stat value={formatDuration(trip.duration_min)} label="行驶时间" />
        <Stat value={trip.speed_max ? String(Math.round(globalThis.Number(trip.speed_max))) : '—'} unit="km/h" label="最高速度" />
        <Stat
          value={energy == null ? '—' : one(Math.abs(energy))}
          unit="km"
          label={saved ? '省电' : '耗电'}
          tone={energy == null ? undefined : saved ? 'good' : 'bad'}
        />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
        <Stat value={one(trip.outside_temp_avg)} unit="°" label="车外" small />
        <Stat value={one(trip.inside_temp_avg)} unit="°" label="车内" small />
        <Stat value={one(trip.power_max)} unit="kW" label="最大功率" small />
        <Stat value={one(trip.power_min)} unit="kW" label="最小功率" small />
      </div>

      <DrivingScoreCard tripId={tripId} />
    </main>
  )
}

function Stat({
  value,
  unit,
  label,
  small,
  tone,
}: {
  value: string
  unit?: string
  label: string
  small?: boolean
  tone?: 'good' | 'bad'
}) {
  const color = tone === 'good' ? 'text-green-600' : tone === 'bad' ? 'text-red-500' : ''
  return (
    <div>
      <div className={`${small ? 'text-2xl' : 'text-4xl'} font-medium tabular-nums ${color}`}>
        {value}
        {unit ? <span className="ml-1 text-base font-normal text-neutral-400">{unit}</span> : null}
      </div>
      <div className="mt-1 text-xs text-neutral-400">{label}</div>
    </div>
  )
}
