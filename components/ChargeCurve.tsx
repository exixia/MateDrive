'use client'

import { useState } from 'react'
import type { ChargeSample } from '@/lib/vehicle-data'

const WIDTH = 360
const HEIGHT = 168
const PAD = { left: 28, right: 28, top: 12, bottom: 24 }

function clock(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour12: false,
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function hourMinute(value: string) {
  return new Date(value).toLocaleTimeString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  })
}

function line(samples: ChargeSample[], pick: (sample: ChargeSample) => number | null, scale: (value: number) => number, xOf: (sample: ChargeSample) => number) {
  let path = ''
  let drawing = false
  for (const sample of samples) {
    const value = pick(sample)
    if (value == null) {
      drawing = false
      continue
    }
    path += `${drawing ? 'L' : 'M'}${xOf(sample).toFixed(1)},${scale(value).toFixed(1)} `
    drawing = true
  }
  return path.trim()
}

export default function ChargeCurve({ samples }: { samples: ChargeSample[] }) {
  const [hover, setHover] = useState<number | null>(null)
  if (samples.length < 2) {
    return <p className="mt-10 text-sm text-neutral-400">这次充电没有足够的采样，画不出曲线。</p>
  }

  const start = new Date(samples[0].time).getTime()
  const end = new Date(samples[samples.length - 1].time).getTime()
  const span = Math.max(end - start, 1)
  const innerWidth = WIDTH - PAD.left - PAD.right
  const innerHeight = HEIGHT - PAD.top - PAD.bottom
  const maxPower = Math.max(1, ...samples.map((sample) => sample.powerKw ?? 0))
  const xOf = (sample: ChargeSample) => PAD.left + ((new Date(sample.time).getTime() - start) / span) * innerWidth
  const yPower = (value: number) => PAD.top + (1 - value / maxPower) * innerHeight
  const yBattery = (value: number) => PAD.top + (1 - value / 100) * innerHeight
  const point = hover == null ? null : samples[hover]

  return (
    <section className="mt-10">
      <div className="mb-3 flex gap-5 text-xs text-neutral-400">
        <span className="flex items-center gap-2"><span className="inline-block h-px w-4 bg-[#3b6ff5]" />功率 kW</span>
        <span className="flex items-center gap-2"><span className="inline-block h-px w-4 bg-neutral-400" />电量 %</span>
      </div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-52 w-full"
        role="img"
        aria-label="充电曲线"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect()
          const ratio = (event.clientX - bounds.left) / bounds.width
          const target = start + ratio * span
          let nearest = 0
          let best = Infinity
          samples.forEach((sample, index) => {
            const distance = Math.abs(new Date(sample.time).getTime() - target)
            if (distance < best) {
              best = distance
              nearest = index
            }
          })
          setHover(nearest)
        }}
      >
        <line x1={PAD.left} y1={PAD.top + innerHeight} x2={WIDTH - PAD.right} y2={PAD.top + innerHeight} stroke="#e5e5e5" />
        <text x={PAD.left} y={14} fill="#a3a3a3" fontSize="10">{Math.round(maxPower)}</text>
        <text x={PAD.left} y={PAD.top + innerHeight - 4} fill="#a3a3a3" fontSize="10">0</text>
        <text x={WIDTH - PAD.right} y={14} fill="#a3a3a3" fontSize="10" textAnchor="end">100</text>
        <text x={WIDTH - PAD.right} y={PAD.top + innerHeight - 4} fill="#a3a3a3" fontSize="10" textAnchor="end">0</text>
        <path d={line(samples, (sample) => sample.battery, yBattery, xOf)} fill="none" stroke="#a3a3a3" strokeWidth="1.5" />
        <path d={line(samples, (sample) => sample.powerKw, yPower, xOf)} fill="none" stroke="#3b6ff5" strokeWidth="2" />
        <text x={PAD.left} y={HEIGHT - 4} fill="#a3a3a3" fontSize="10">{hourMinute(samples[0].time)}</text>
        <text x={WIDTH - PAD.right} y={HEIGHT - 4} fill="#a3a3a3" fontSize="10" textAnchor="end">{hourMinute(samples[samples.length - 1].time)}</text>
        {point ? <line x1={xOf(point)} y1={PAD.top} x2={xOf(point)} y2={PAD.top + innerHeight} stroke="#d4d4d4" /> : null}
      </svg>
      <p className="mt-2 h-4 text-xs text-neutral-400">
        {point ? `${clock(point.time)} · 功率 ${point.powerKw ?? '—'} kW · 电量 ${point.battery ?? '—'}%` : ' '}
      </p>
    </section>
  )
}
