'use client'

import { useEffect, useState } from 'react'
import { usePreferences } from '@/components/PreferencesProvider'
import { withBasePath } from '@/lib/base-path'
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

function scoreLevelKey(score: number): string {
  if (score >= 90) return 'driving.levelExcellent'
  if (score >= 80) return 'driving.levelGood'
  if (score >= 70) return 'driving.levelFair'
  return 'driving.levelImprove'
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
  const { t } = usePreferences()
  const [state, setState] = useState<{
    tripId: number
    data: DrivingScoreResponse | null
    error: string | null
  } | null>(null)

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    fetch(withBasePath(`/api/trips/${tripId}/score`), { signal: controller.signal })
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

  if (loading) return <p className="mt-6 text-[13px] ink-muted">{t('driving.calculating')}</p>
  if (error || !scoreData?.score) {
    return <p className="mt-6 text-[13px] ink-muted">{t('driving.noScore')}</p>
  }

  const { score } = scoreData
  const dims = [
    { name: t('driving.acceleration'), value: Math.round(score.acceleration) },
    { name: t('driving.braking'), value: Math.round(score.braking) },
    { name: t('driving.smoothness'), value: Math.round(score.smoothness) },
    { name: t('driving.efficiency'), value: Math.round(score.efficiency) },
  ]

  return (
    <section className="mt-6">
      <div className="mb-3.5 flex items-baseline justify-between">
        <div>
          <h2 className="text-[16px] font-semibold ink-primary">{t('driving.title')}</h2>
          <p className="mt-0.5 text-[13px] tabular-nums ink-muted">
            {t('driving.summary', {
              level: t(scoreLevelKey(score.overall)),
              accel: score.details.hardAccelerations,
              brake: score.details.hardBrakings,
            })}
          </p>
        </div>
        <div className="tabular-nums">
          <span
            className="text-[22px] font-semibold tracking-[-0.02em]"
            style={{ color: scoreTextColor(score.overall) }}
          >
            {score.overall.toFixed(1).replace(/\.0$/, '')}
          </span>
          <span className="ml-1 text-[13px] ink-muted">{t('driving.scoreUnit')}</span>
        </div>
      </div>

      <div className="space-y-2.5 text-[14px] tabular-nums">
        {dims.map((dim) => (
          <div key={dim.name} className="flex items-center gap-3">
            <span className="w-20 shrink-0 text-[14px] ink-secondary">{dim.name}</span>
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
