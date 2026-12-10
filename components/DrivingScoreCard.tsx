'use client'

import { useEffect, useState } from 'react'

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
}

function level(score: number): string {
  if (score >= 90) return '优秀'
  if (score >= 80) return '良好'
  if (score >= 70) return '一般'
  return '需改进'
}

function one(value: number) {
  return value.toFixed(1).replace(/\.0$/, '')
}

export default function DrivingScoreCard({ tripId }: { tripId: number }) {
  const [scoreData, setScoreData] = useState<DrivingScoreResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(`/api/trips/${tripId}/score`)
      .then((response) => {
        if (!response.ok) throw new Error('获取评分失败')
        return response.json()
      })
      .then((data) => {
        if (!cancelled) setScoreData(data)
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tripId])

  if (loading) return <p className="mt-8 text-sm text-neutral-400">正在计算评分</p>
  if (error || !scoreData) return <p className="mt-8 text-sm text-neutral-400">{error || '无法计算评分'}</p>

  const { score } = scoreData
  return (
    <div className="mt-8">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-4xl font-medium tabular-nums">{one(score.overall)}</div>
          <div className="mt-1 text-xs text-neutral-400">驾驶评分 · {level(score.overall)}</div>
        </div>
        <div className="text-xs text-neutral-400">{scoreData.dataPoints.toLocaleString('zh-CN')} 个点</div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5">
        <Item label="急加速" value={`${score.details.hardAccelerations} 次`} />
        <Item label="加速" value={one(score.acceleration)} />
        <Item label="急刹车" value={`${score.details.hardBrakings} 次`} />
        <Item label="制动" value={one(score.braking)} />
        <Item label="速度变化" value={`${one(score.details.avgSpeedVariation)} (km/h)/s`} />
        <Item label="平稳" value={one(score.smoothness)} />
        <Item label="能效比" value={score.details.powerEfficiency > 0 ? score.details.powerEfficiency.toFixed(2) : '—'} />
        <Item label="能效" value={one(score.efficiency)} />
      </div>
    </div>
  )
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-lg tabular-nums">{value}</div>
      <div className="text-xs text-neutral-400">{label}</div>
    </div>
  )
}
