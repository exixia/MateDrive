'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import DateFilters from '@/components/DateFilters'
import TireDiagram from '@/components/TireDiagram'
import VehicleSelector from '@/components/VehicleSelector'
import { useSelectedCar } from '@/components/use-selected-car'
import { carImageSrc, carModelLabel, inferCarModel } from '@/lib/car-models'
import { colorSwatch, colorTitle, modelTitle, teslaCutoutUrl, trimTitle } from '@/lib/tesla-image'
import { formatDuration } from '@/lib/utils'
import type { Trip } from '@/lib/database'
import type { PeriodStats, VehicleStatus } from '@/lib/vehicle-data'

const PRESETS = [
  { id: 'today', label: '今日' },
  { id: 'yesterday', label: '昨日' },
  { id: '7d', label: '近7日' },
  { id: 'month', label: '本月' },
  { id: 'lastMonth', label: '上月' },
  { id: 'all', label: '全部' },
  { id: 'custom', label: '自定义' },
]

function stateLabel(state: string | null) {
  if (state === 'charging') return '充电'
  if (state === 'driving') return '行驶'
  if (state === 'asleep') return '休眠'
  if (state === 'offline') return '离线'
  if (state === 'updating') return '更新'
  return '停车'
}

function ageLabel(iso: string | null) {
  if (!iso) return ''
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  return `${Math.round(hours / 24)} 天前`
}

function one(value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return '—'
  return Math.abs(value).toFixed(1).replace(/\.0$/, '')
}

export default function HomePage() {
  const { cars, car, carId } = useSelectedCar()
  const [preset, setPreset] = useState('today')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [status, setStatus] = useState<VehicleStatus | null>(null)
  const [stats, setStats] = useState<PeriodStats | null>(null)
  const [trips, setTrips] = useState<Trip[]>([])
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)

  useEffect(() => {
    if (carId == null) return
    const params = new URLSearchParams({ carId: String(carId), preset, from, to })
    fetch(`/api/status?carId=${carId}`)
      .then((response) => response.json())
      .then((data) => setStatus(data && data.batteryLevel != null ? data : data))
      .catch(() => setStatus(null))
    fetch(`/api/stats?${params}`)
      .then((response) => response.json())
      .then(setStats)
      .catch(() => setStats(null))
    fetch(`/api/trips?${params}&limit=20`)
      .then((response) => response.json())
      .then((data) => setTrips(data.trips || []))
      .catch(() => setTrips([]))
  }, [carId, preset, from, to])

  const battery = status?.batteryLevel
  const range = status?.rangeKm
  const modelId = car ? inferCarModel(car.model, car.marketing_name) : null
  const remoteCutout = car ? teslaCutoutUrl(car.model, car.exterior_color, car.wheel_type) : ''
  const useFallbackImage = Boolean(remoteCutout && failedImageUrl === remoteCutout)
  const cutout = !useFallbackImage && remoteCutout ? remoteCutout : modelId ? carImageSrc(modelId) : ''
  const studio = !useFallbackImage && cutout.includes('/compositor')

  return (
    <div className="pt-6">
      <header className="flex items-center justify-between text-sm text-neutral-500">
        <div className="flex items-center gap-1.5">
          {cars.length > 1 ? (
            <>
              <VehicleSelector />
              {modelId ? <span>· {carModelLabel(modelId)}</span> : null}
            </>
          ) : (
            [car?.name || '车辆', modelId ? carModelLabel(modelId) : null].filter(Boolean).join(' · ')
          )}
        </div>
        <Link href="/settings" className="text-neutral-500">
          设置
        </Link>
      </header>

      <button
        type="button"
        className="relative mt-2 block aspect-[2/1] w-full overflow-hidden"
        aria-expanded={detailsOpen}
        onClick={() => setDetailsOpen((open) => !open)}
      >
        {cutout ? (
          // eslint-disable-next-line @next/next/no-img-element -- 动态外链车型图需配合 onError 本地回退
          <img
            src={cutout}
            alt={modelTitle(car?.model || null)}
            className={studio ? 'absolute h-auto max-w-none' : 'h-full w-full rounded-xl object-contain'}
            style={studio ? { width: '172%', left: '-36%', top: '-45%' } : undefined}
            onError={() => {
              if (!useFallbackImage && remoteCutout) setFailedImageUrl(remoteCutout)
            }}
          />
        ) : null}
      </button>

      {detailsOpen && car ? (
        <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-4">
          <Detail label="型号" value={modelTitle(car.model)} />
          <Detail label="版本" value={trimTitle(car.marketing_name, car.trim_badging)} />
          <Detail
            label="外观颜色"
            value={colorTitle(car.exterior_color)}
            swatch={colorSwatch(car.exterior_color)}
          />
          <Detail label="软件版本" value={status?.softwareVersion || '—'} />
          <Detail
            label="总里程"
            value={status?.odometerKm == null ? '—' : `${Math.round(status.odometerKm).toLocaleString('zh-CN')} km`}
          />
        </div>
      ) : null}

      <div className="mt-4 flex items-end justify-between gap-4">
        <div className="text-6xl font-medium leading-none tracking-tight text-[#3b6ff5]">
          {battery == null ? '—' : Math.round(battery)}
          <span className="text-3xl">%</span>
        </div>
        <div className="min-w-0 flex-1 pb-1">
          <div className="h-2 overflow-hidden rounded-full bg-neutral-200">
            <div className="h-full rounded-full bg-[#3b6ff5]" style={{ width: `${Math.max(0, Math.min(100, battery || 0))}%` }} />
          </div>
          <div className="mt-2 text-right">
            <div className="text-2xl tabular-nums">{range == null ? '—' : Math.round(range)} km</div>
            <div className="text-xs text-neutral-400">续航</div>
          </div>
        </div>
      </div>

      <p className="mt-5 text-center text-neutral-700">
        车外 {one(status?.outsideTemp)}° <span className="mx-3 text-neutral-300"> </span> 车内 {one(status?.insideTemp)}°
      </p>

      {status?.tires ? (
        <div className="mt-6">
          <TireDiagram fl={status.tires.fl} fr={status.tires.fr} rl={status.tires.rl} rr={status.tires.rr} />
        </div>
      ) : null}

      <p className="mt-5 text-center text-sm text-neutral-400">
        {[status?.place || '未知地点', stateLabel(status?.state ?? null), ageLabel(status?.date ?? null)].filter(Boolean).join(' · ')}
      </p>

      <div className="mt-8">
        <DateFilters
          presets={PRESETS}
          value={preset}
          from={from}
          to={to}
          onChange={(next, nextFrom, nextTo) => {
            setPreset(next)
            setFrom(nextFrom)
            setTo(nextTo)
          }}
        />
      </div>

      <div className="mt-5 grid grid-cols-4 gap-2">
        <Stat value={`${one(stats?.distanceKm)} km`} label="里程" />
        <Stat value={`${stats?.tripCount ?? 0} 次`} label="行程" />
        <Stat value={`${one(stats?.usedKm)} km`} label="行驶" />
        <Stat value={`${one(stats?.chargeKwh)} kWh`} label="充电" />
      </div>

      <div className="mt-6 divide-y divide-neutral-200">
        {trips.length === 0 ? <p className="py-8 text-sm text-neutral-400">这段时间没有行程</p> : null}
        {trips.map((trip) => {
          const distance = Number(trip.distance || 0)
          const used = trip.start_rated_range_km != null && trip.end_rated_range_km != null
            ? Number(trip.start_rated_range_km) - Number(trip.end_rated_range_km)
            : null
          const saved = used != null && used < 0
          return (
            <Link key={trip.id} href={`/trip/${trip.id}`} className="flex items-start justify-between gap-4 py-4">
              <div className="min-w-0">
                <div className="truncate">{trip.start_address || '出发'} → {trip.end_address || '到达'}</div>
                {used != null ? (
                  <div className={`mt-1 text-sm ${saved ? 'text-green-600' : 'text-red-500'}`}>
                    {saved ? '省' : '耗'} {one(used)} km
                  </div>
                ) : null}
              </div>
              <div className="shrink-0 text-right text-sm text-neutral-500">
                {one(distance)} km · {formatDuration(trip.duration_min)}
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

function Detail({ label, value, swatch }: { label: string; value: string; swatch?: string }) {
  return (
    <div>
      <div className="text-xs text-neutral-400">{label}</div>
      <div className="mt-1 flex items-center gap-2 text-lg">
        {swatch ? <span className="inline-block h-3 w-3 rounded-full border border-black/10" style={{ background: swatch }} /> : null}
        {value}
      </div>
    </div>
  )
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="text-lg tabular-nums">{value}</div>
      <div className="text-xs text-neutral-400">{label}</div>
    </div>
  )
}
