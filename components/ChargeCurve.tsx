'use client'

import { useMemo, useRef, useState } from 'react'
import { usePreferences } from '@/components/PreferencesProvider'
import type { ChargeSample } from '@/lib/vehicle-data'

const WIDTH = 320
const HEIGHT = 124
const X0 = 32
const X1 = 286
const PLOT_X0 = X0 + 4
const PLOT_X1 = X1 - 4
const Y_TOP = 14
const Y_BOT = 98

interface TimedSample extends ChargeSample {
  ms: number
}

function pointsToSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return ''
  if (pts.length === 1) return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`
  if (pts.length === 2) {
    return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)} L${pts[1].x.toFixed(1)},${pts[1].y.toFixed(1)}`
  }

  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`
  for (let i = 1; i < pts.length - 1; i += 1) {
    const midX = (pts[i].x + pts[i + 1].x) / 2
    const midY = (pts[i].y + pts[i + 1].y) / 2
    d += ` Q${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)} ${midX.toFixed(1)},${midY.toFixed(1)}`
  }
  const last = pts[pts.length - 1]
  d += ` L${last.x.toFixed(1)},${last.y.toFixed(1)}`
  return d
}

function buildPowerPaths(
  samples: TimedSample[],
  scaleX: (ms: number) => number,
  scaleY: (kw: number) => number
): { linePath: string; areaPath: string } {
  const segments: Array<Array<{ x: number; y: number }>> = []
  let current: Array<{ x: number; y: number }> = []

  for (const s of samples) {
    if (s.powerKw == null || !Number.isFinite(s.powerKw)) {
      if (current.length > 0) {
        segments.push(current)
        current = []
      }
      continue
    }
    current.push({ x: scaleX(s.ms), y: scaleY(s.powerKw) })
  }
  if (current.length > 0) segments.push(current)

  const lineParts: string[] = []
  const areaParts: string[] = []
  for (const seg of segments) {
    if (seg.length === 0) continue
    const path = pointsToSmoothPath(seg)
    lineParts.push(path)
    if (seg.length >= 2) {
      const first = seg[0]
      const last = seg[seg.length - 1]
      areaParts.push(
        `${path} L${last.x.toFixed(1)},${Y_BOT} L${first.x.toFixed(1)},${Y_BOT} Z`
      )
    }
  }

  return {
    linePath: lineParts.join(' '),
    areaPath: areaParts.join(' '),
  }
}

/**
 * TeslaMate 的 battery_level 为整数百分比，直接逐点连线会产生细碎阶梯波纹；
 * 仅在电量整数跳变中点与首尾节点取锚点，并用二次贝塞尔平滑连接，柔和反映真实充入趋势。
 */
function buildSmoothBatteryPath(
  samples: TimedSample[],
  scaleX: (ms: number) => number,
  scaleY: (soc: number) => number
): string {
  const valid = samples.filter((s) => s.battery != null && Number.isFinite(s.battery))
  if (valid.length < 2) return ''

  const anchors: Array<{ ms: number; soc: number }> = [
    { ms: valid[0].ms, soc: valid[0].battery! },
  ]

  let runStart = 0
  for (let i = 1; i < valid.length; i += 1) {
    if (valid[i].battery !== valid[runStart].battery) {
      // 在每一段相同百分比区间的中点落一个平滑锚点
      const midMs = (valid[runStart].ms + valid[i - 1].ms) / 2
      if (runStart > 0) {
        anchors.push({ ms: midMs, soc: valid[runStart].battery! })
      }
      runStart = i
    }
  }

  const last = valid[valid.length - 1]
  if (anchors[anchors.length - 1].ms !== last.ms) {
    anchors.push({ ms: last.ms, soc: last.battery! })
  }

  return pointsToSmoothPath(
    anchors.map((pt) => ({ x: scaleX(pt.ms), y: scaleY(pt.soc) }))
  )
}

export default function ChargeCurve({ samples }: { samples: ChargeSample[] }) {
  const { t, formatTime } = usePreferences()
  const svgRef = useRef<SVGSVGElement>(null)
  const validSamples = useMemo<TimedSample[]>(
    () =>
      samples
        .map((s) => ({ ...s, ms: new Date(s.time).getTime() }))
        .filter((s) => Number.isFinite(s.ms)),
    [samples]
  )

  const peakIdx = useMemo(() => {
    let maxKw = -Infinity
    for (let i = 0; i < validSamples.length; i += 1) {
      const kw = validSamples[i].powerKw
      if (kw != null && kw > maxKw) maxKw = kw
    }
    if (!Number.isFinite(maxKw)) return Math.floor(validSamples.length / 2)
    // 交流慢充平顶平台取中位点，避免峰值微标注贴在最左端
    const plateauIndices: number[] = []
    for (let i = 0; i < validSamples.length; i += 1) {
      const kw = validSamples[i].powerKw
      if (kw != null && kw >= maxKw - 0.15) plateauIndices.push(i)
    }
    return plateauIndices.length > 0
      ? plateauIndices[Math.floor(plateauIndices.length / 2)]
      : 0
  }, [validSamples])

  const [activeIdx, setActiveIdx] = useState<number | null>(null)
  const isScrubbing = activeIdx !== null

  if (validSamples.length < 2) {
    return (
      <section className="mt-6 pb-5 hairline-b">
        <p className="py-6 text-center text-[12px] ink-muted">
          {t('chargeDetail.insufficientSamples')}
        </p>
      </section>
    )
  }

  const startMs = validSamples[0].ms
  const endMs = validSamples[validSamples.length - 1].ms
  const spanMs = Math.max(endMs - startMs, 1)

  const peakPower = Math.max(1, ...validSamples.map((s) => s.powerKw ?? 0))
  const maxAxisKw =
    peakPower <= 15
      ? Math.max(12, Math.ceil(peakPower / 2) * 2)
      : Math.ceil(peakPower / 25) * 25

  // 裁掉首尾瞬态握手/断电的 0kW 边缘采样（避免交流慢充左右两侧出现生硬垂直竖线）
  let powerStartIdx = 0
  let powerEndIdx = validSamples.length - 1
  while (
    powerStartIdx < Math.min(2, validSamples.length - 2) &&
    (validSamples[powerStartIdx].powerKw ?? 0) < peakPower * 0.25 &&
    (validSamples[powerStartIdx + 1].powerKw ?? 0) >= peakPower * 0.5
  ) {
    powerStartIdx += 1
  }
  while (
    powerEndIdx > Math.max(powerStartIdx + 1, validSamples.length - 3) &&
    (validSamples[powerEndIdx].powerKw ?? 0) < peakPower * 0.25 &&
    (validSamples[powerEndIdx - 1].powerKw ?? 0) >= peakPower * 0.5
  ) {
    powerEndIdx -= 1
  }
  const powerSamples = validSamples.slice(powerStartIdx, powerEndIdx + 1)

  const scaleX = (ms: number) => PLOT_X0 + ((ms - startMs) / spanMs) * (PLOT_X1 - PLOT_X0)
  const scalePowerY = (kw: number) => Y_BOT - (Math.max(0, kw) / maxAxisKw) * (Y_BOT - Y_TOP)
  const scaleBatteryY = (soc: number) =>
    Y_BOT - (Math.max(0, Math.min(100, soc)) / 100) * (Y_BOT - Y_TOP)

  const { linePath: powerPath, areaPath } = buildPowerPaths(powerSamples, scaleX, scalePowerY)
  const batteryPath = buildSmoothBatteryPath(validSamples, scaleX, scaleBatteryY)

  const safeIdx = Math.min(validSamples.length - 1, Math.max(0, activeIdx ?? peakIdx))
  const cur = validSamples[safeIdx]
  const crossX = scaleX(cur.ms)
  const crossKwY = cur.powerKw != null ? scalePowerY(cur.powerKw) : null
  const crossSocY = cur.battery != null ? scaleBatteryY(cur.battery) : null

  const peakSample = validSamples[Math.min(validSamples.length - 1, Math.max(0, peakIdx))]
  const peakX = scaleX(peakSample.ms)
  const peakY = peakSample.powerKw != null ? scalePowerY(peakSample.powerKw) : null
  const peakLabelText =
    peakSample.powerKw != null && peakSample.powerKw > 0
      ? t('chargeDetail.peakPowerTag', {
          value: `${peakSample.powerKw.toFixed(1).replace(/\.0$/, '')} kW`,
        })
      : null
  const peakNearTop = peakY != null && peakY < Y_TOP + 13
  let peakAnchor: 'start' | 'middle' | 'end' = 'middle'
  let peakTextX = peakX
  if (peakX < X0 + 66) {
    peakAnchor = 'start'
    peakTextX = peakX + (peakNearTop ? 6 : 2)
  } else if (peakX > X1 - 66) {
    peakAnchor = 'end'
    peakTextX = peakX - (peakNearTop ? 6 : 2)
  } else if (peakNearTop) {
    peakAnchor = peakX > (X0 + X1) / 2 ? 'end' : 'start'
    peakTextX = peakAnchor === 'end' ? peakX - 6 : peakX + 6
  }
  const peakTextY = peakY == null ? Y_TOP + 8 : peakNearTop ? Math.max(Y_TOP + 7, peakY + 3) : peakY - 6

  const t1 = formatTime(startMs + spanMs / 3)
  const t2 = formatTime(startMs + (spanMs * 2) / 3)

  function updateFromClientX(clientX: number) {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0) return
    const xNorm = (clientX - rect.left) / rect.width
    const plotNorm = (xNorm - PLOT_X0 / WIDTH) / ((PLOT_X1 - PLOT_X0) / WIDTH)
    const clamped = Math.min(1, Math.max(0, plotNorm))
    const targetMs = startMs + clamped * spanMs
    let nearest = 0
    let best = Infinity
    for (let i = 0; i < validSamples.length; i += 1) {
      const dist = Math.abs(validSamples[i].ms - targetMs)
      if (dist < best) {
        best = dist
        nearest = i
      }
    }
    setActiveIdx(nearest)
  }

  return (
    <section className="mt-6 pb-5 hairline-b">
      <div className="mb-2 flex items-center justify-between gap-2 text-[12px] tabular-nums">
        <span className="font-medium ink-primary">
          {formatTime(cur.ms)} · {cur.powerKw != null ? `${cur.powerKw.toFixed(1).replace(/\.0$/, '')} kW` : '—'} ·{' '}
          {cur.battery != null ? `${cur.battery}%` : '—'}
        </span>
        <div className="flex shrink-0 items-center gap-3 text-[11px] ink-muted">
          <span className="inline-flex items-center gap-1">
            <i className="inline-block h-0.5 w-3" style={{ background: 'var(--accent-green)' }} />
            {t('chargeDetail.powerLegend')}
          </span>
          <span className="inline-flex items-center gap-1">
            <i
              className="inline-block h-[1.5px] w-3 rounded-full"
              style={{ background: 'rgba(245, 158, 11, 0.85)' }}
            />
            {t('chargeDetail.socLegend')}
          </span>
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full cursor-ew-resize touch-pan-y select-none"
        fill="none"
        role="img"
        aria-label={t('chargeDetail.curveAria')}
        onPointerDown={(event) => {
          updateFromClientX(event.clientX)
        }}
        onPointerMove={(event) => {
          if (event.buttons === 1 || event.pointerType === 'mouse') {
            updateFromClientX(event.clientX)
          }
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') {
            setActiveIdx(null)
          }
        }}
      >
        {/* 左 Y 轴（功率 kW） */}
        <text x="26" y="18" textAnchor="end" fill="var(--ink-muted)" fontSize="9.5">
          {maxAxisKw}
        </text>
        <text x="26" y="60" textAnchor="end" fill="var(--ink-muted)" fontSize="9.5">
          {Math.round(maxAxisKw / 2)}
        </text>
        <text x="26" y="100" textAnchor="end" fill="var(--ink-muted)" fontSize="9.5">
          0
        </text>

        {/* 右 Y 轴（电量 %） */}
        <text x="292" y="18" textAnchor="start" fill="var(--ink-muted)" fontSize="9.5">
          100%
        </text>
        <text x="292" y="60" textAnchor="start" fill="var(--ink-muted)" fontSize="9.5">
          50%
        </text>
        <text x="292" y="100" textAnchor="start" fill="var(--ink-muted)" fontSize="9.5">
          0%
        </text>

        {/* 水平参考线 */}
        <line x1={X0} y1={Y_TOP} x2={X1} y2={Y_TOP} stroke="var(--hairline)" strokeDasharray="3 3" />
        <line x1={X0} y1={(Y_TOP + Y_BOT) / 2} x2={X1} y2={(Y_TOP + Y_BOT) / 2} stroke="var(--hairline)" strokeDasharray="3 3" />
        <line x1={X0} y1={Y_BOT} x2={X1} y2={Y_BOT} stroke="var(--hairline)" />

        {/* 功率面积与平滑曲线 + 暖琥珀色电量细实线（260ms 克制左→右入场绘制） */}
        {areaPath ? (
          <g className="chart-area-reveal">
            <path d={areaPath} fill="var(--accent-green)" opacity="0.12" />
          </g>
        ) : null}
        <g className="chart-line-reveal">
          {powerPath ? (
            <path
              d={powerPath}
              stroke="var(--accent-green)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
          {batteryPath ? (
            <path
              d={batteryPath}
              stroke="rgba(245, 158, 11, 0.85)"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
        </g>

        {/* 静默极值微标注：未拖动游标时展示峰值功率，拖动时自动淡出让位给实时读数 */}
        {peakY != null && peakLabelText ? (
          <g
            style={{
              opacity: isScrubbing ? 0 : 1,
              transition: 'opacity 140ms ease',
              pointerEvents: 'none',
            }}
          >
            <circle
              cx={peakX}
              cy={peakY}
              r="2.8"
              fill="var(--accent-green)"
              stroke="var(--canvas-bg)"
              strokeWidth="1.2"
            />
            <text
              x={peakTextX}
              y={peakTextY}
              textAnchor={peakAnchor}
              fill="var(--accent-green-text)"
              fontSize="9.5"
              fontWeight="500"
              stroke="var(--canvas-bg)"
              strokeWidth="3"
              strokeLinejoin="round"
              style={{ paintOrder: 'stroke' }}
            >
              {peakLabelText}
            </text>
          </g>
        ) : null}

        {/* 拖动标线与功率/电量双交点高亮（仅在交互时显现，150ms follow 平滑跟随） */}
        <g
          style={{
            opacity: isScrubbing ? 1 : 0,
            transition: 'opacity 140ms ease',
            pointerEvents: 'none',
          }}
        >
          <g className="chart-crosshair" style={{ transform: `translateX(${crossX}px)` }}>
            <line x1={0} y1={Y_TOP} x2={0} y2={Y_BOT} stroke="var(--ink-primary)" strokeWidth="1" opacity="0.32" />
          </g>
          {crossSocY != null ? (
            <g
              className="chart-crosshair"
              style={{ transform: `translate(${crossX}px, ${crossSocY}px)` }}
            >
              <circle
                cx={0}
                cy={0}
                r="3.4"
                fill="#F59E0B"
                stroke="var(--canvas-bg)"
                strokeWidth="1.2"
              />
            </g>
          ) : null}
          {crossKwY != null ? (
            <g
              className="chart-crosshair"
              style={{ transform: `translate(${crossX}px, ${crossKwY}px)` }}
            >
              <circle
                cx={0}
                cy={0}
                r="3.8"
                fill="var(--accent-green)"
                stroke="var(--canvas-bg)"
                strokeWidth="1.2"
              />
            </g>
          ) : null}
        </g>

        {/* X 轴时间刻度（起止 + 中间节点） */}
        <text x={X0} y="116" textAnchor="start" fill="var(--ink-muted)" fontSize="9.5">
          {formatTime(startMs)}
        </text>
        <text x={X0 + (X1 - X0) / 3} y="116" textAnchor="middle" fill="var(--ink-muted)" fontSize="9.5">
          {t1}
        </text>
        <text x={X0 + ((X1 - X0) * 2) / 3} y="116" textAnchor="middle" fill="var(--ink-muted)" fontSize="9.5">
          {t2}
        </text>
        <text x={X1} y="116" textAnchor="end" fill="var(--ink-muted)" fontSize="9.5">
          {formatTime(endMs)}
        </text>
      </svg>
    </section>
  )
}
