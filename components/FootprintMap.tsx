'use client'

import { useState, useEffect } from 'react'
import FootprintMapCanvas from '@/components/FootprintMapCanvas'
import { Position } from '@/lib/database'

interface CityFootprint {
  city: string
  province: string
  latitude: number
  longitude: number
  visit_count: number
  first_visit: Date
  last_visit: Date
}

interface FootprintData {
  cities: CityFootprint[]
  positions: Position[]
  totalCount: number
  hasNextPage: boolean
}

interface FootprintMapProps {
  selectedCarId: number | null
  preset?: string
  from?: string
  to?: string
}

const footprintCache = new Map<string, FootprintData>()

function emptyFootprint(): FootprintData {
  return { cities: [], positions: [], totalCount: 0, hasNextPage: false }
}

export default function FootprintMap({ selectedCarId, preset = '7d', from = '', to = '' }: FootprintMapProps) {
  const cacheKey = `${selectedCarId ?? ''}|${preset}|${from}|${to}`
  const cached = footprintCache.get(cacheKey)
  const [state, setState] = useState<{ key: string; data: FootprintData; error: string | null }>(() => ({
    key: cacheKey,
    data: cached ?? emptyFootprint(),
    error: null,
  }))

  useEffect(() => {
    if (selectedCarId == null) return
    if (footprintCache.has(cacheKey)) return

    const controller = new AbortController()
    const url = new URL('/api/footprint', window.location.origin)
    url.searchParams.set('type', 'full')
    url.searchParams.set('page', '1')
    url.searchParams.set('limit', '1500')
    url.searchParams.set('preset', preset)
    if (from) url.searchParams.set('from', from)
    if (to) url.searchParams.set('to', to)
    url.searchParams.set('carId', selectedCarId.toString())

    fetch(url.toString(), { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('获取足迹数据失败')
        return response.json()
      })
      .then((data: FootprintData) => {
        const next = {
          cities: data.cities || [],
          positions: data.positions || [],
          totalCount: data.totalCount || 0,
          hasNextPage: false,
        }
        footprintCache.set(cacheKey, next)
        setState({ key: cacheKey, data: next, error: null })
      })
      .catch((err: any) => {
        if (err.name === 'AbortError') return
        setState({ key: cacheKey, data: emptyFootprint(), error: '获取足迹数据失败，请重试' })
      })

    return () => controller.abort()
  }, [cacheKey, selectedCarId, preset, from, to])

  const settled = Boolean(cached) || state.key === cacheKey
  const loading = selectedCarId != null && !settled
  const error = cached ? null : state.key === cacheKey ? state.error : null
  const footprintData = cached ?? (state.key === cacheKey ? state.data : emptyFootprint())
  const { cities, positions, totalCount } = footprintData
  const isAllDataLoaded = !loading

  if (error) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-red-600">{error}</p>
        </div>
      </div>
    )
  }

  // 在数据加载过程中显示loading状态
  if (loading && cities.length === 0 && positions.length === 0) {
    return <p className="py-16 text-center text-sm text-neutral-400">正在加载轨迹</p>
  }

  if (!loading && cities.length === 0 && positions.length === 0) {
    return <p className="py-16 text-center text-sm text-neutral-400">这段时间没有轨迹</p>
  }

  const trips = cities.reduce((sum, city) => sum + Number(city.visit_count || 0), 0)

  return (
    <div>
      <div className="h-80 overflow-hidden">
        {positions.length > 0 && isAllDataLoaded ? (
          <FootprintMapCanvas positions={positions} loaded={true} />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-neutral-400">
            {loading ? '正在加载轨迹' : '这段时间没有轨迹'}
          </div>
        )}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <div>
          <div className="text-lg tabular-nums">{trips}</div>
          <div className="text-xs text-neutral-400">行程</div>
        </div>
        <div>
          <div className="text-lg tabular-nums">{cities.length}</div>
          <div className="text-xs text-neutral-400">城市</div>
        </div>
      </div>
      {totalCount > positions.length ? (
        <p className="mt-3 text-xs text-neutral-400">点太多，地图上画了 {positions.length.toLocaleString('zh-CN')} 个。</p>
      ) : null}
      <div className="mt-4 divide-y divide-neutral-200">
        {cities.map((city) => (
          <div key={`${city.city}-${city.province}`} className="flex items-baseline justify-between gap-4 py-4">
            <div className="min-w-0 truncate">{city.city || '未知城市'}</div>
            <div className="shrink-0 text-sm text-neutral-500">
              {Number(city.visit_count)} 次 · {when(city.last_visit)}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function when(value: Date | string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric' })
}