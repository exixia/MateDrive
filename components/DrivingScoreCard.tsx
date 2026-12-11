'use client'

import { useEffect, useState } from 'react'
import { invalidateClientCachePrefix } from '@/lib/client-cache'

interface DrivingScore {
  overall: number
  acceleration: number
  braking: number
  smoothness: number
  efficiency: number
  details: {
    hardAccelerations: number
    hardBrakings: number
    rapidSpeedChanges: number
    avgSpeedVariation: number
    powerEfficiency: number
  }
}

interface DrivingScoreResponse {
  tripId: number
  dataPoints: number
  score: DrivingScore
  fromCache?: boolean
}

function scoreLevel(score: number): string {
  if (score >= 90) return '优秀'
  if (score >= 80) return '良好'
  if (score >= 70) return '一般'
  return '需改进'
}

function scoreBarColor(score: number): string {
  if (score >= 80) return 'var(--accent-green)'
  if (score >= 60) return 'var(--accent-amber)'
  return 'var(--accent-red)'
}

function scoreTextColor(score: number): string {
  if (score >= 80) return 'var(--accent-green-text)'
  if (score >= 60) return 'var(--accent-amber-text)'
  return 'var(--accent-red-text)'
}

export default function DrivingScoreCard({ tripId }: { tripId: number }) {
  const [state, setState] = useState<{
    tripId: number
    data: DrivingScoreResponse | null
    error: string | null
  } | null>(null)

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    fetch(`/api/trips/${tripId}/score`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('获取评分失败')
        return response.json()
      })
      .then((data: DrivingScoreResponse) => {
        if (cancelled) return
        if (data.fromCache === false) {
          invalidateClientCachePrefix('analytics:')
        }
        setState({ tripId, data, error: null })
      })
      .catch((err: Error) => {
        if (cancelled || err.name === 'AbortError') return
        setState({ tripId, data: null, error: err.message })
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [tripId])

  const loading = state?.tripId !== tripId
  const scoreData = state?.tripId === tripId ? state.data : null
  const error = state?.tripId === tripId ? state.error : null

  if (loading) return <p className="mt-6 text-[12px] ink-muted">正在计算驾驶评分…</p>
  if (error || !scoreData) return <p className="mt-6 text-[12px] ink-muted">{error || '暂无驾驶评分'}</p>

  const { score } = scoreData
  const dims = [
    { name: '加速', value: Math.round(score.acceleration) },
    { name: '刹车', value: Math.round(score.braking) },
    { name: '平稳度', value: Math.round(score.smoothness) },
    { name: '能效', value: Math.round(score.efficiency) },
  ]

  return (
    <section className="mt-6">
      <div className="mb-3.5 flex items-baseline justify-between">
        <div>
          <h2 className="text-[16px] font-semibold ink-primary">驾驶评分</h2>
          <p className="mt-0.5 text-[12px] tabular-nums ink-muted">
            {scoreLevel(score.overall)} · 急加速 {score.details.hardAccelerations} 次 · 急刹车 {score.details.hardBrakings} 次
          </p>
        </div>
        <div className="tabular-nums">
          <span
            className="text-[22px] font-semibold tracking-[-0.02em]"
            style={{ color: scoreTextColor(score.overall) }}
          >
            {score.overall.toFixed(1).replace(/\.0$/, '')}
          </span>
          <span className="ml-1 text-[12px] ink-muted">分</span>
        </div>
      </div>

      <div className="space-y-2.5 text-[14px] tabular-nums">
        {dims.map((dim) => (
          <div key={dim.name} className="flex items-center gap-3">
            <span className="w-12 text-[12px] ink-secondary">{dim.name}</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: 'var(--surface-tint)' }}>
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${Math.max(0, Math.min(100, dim.value))}%`,
                  background: scoreBarColor(dim.value),
                  transitionTimingFunction: 'var(--ease-out-expo)',
                }}
              />
            </div>
            <span className="w-7 text-right font-medium ink-primary">{dim.value}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
