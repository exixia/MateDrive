'use client'

import { useMemo, useRef, useState } from 'react'
import { usePreferences } from '@/components/PreferencesProvider'
import { buildMonotoneCubicPath } from '@/lib/chart-path'
import type { Position } from '@/lib/database'
import { downsampleLTTB } from '@/lib/trajectory'
import { toTypographicMinus } from '@/lib/units'

const WIDTH = 320
const HEIGHT = 130
const X0 = 32
const X1 = 282
const PLOT_X0 = X0 + 4
const PLOT_X1 = X1 - 4
const Y_TOP = 14
const Y_BOT = 102

interface TelemetryPoint {
  ms: number
  speedKmh: number | null
  elevationM: number | null
  powerKw: number | null
  batteryLevel: number | null
}

function toNum(value: unknown): number | null {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function downsampleTelemetry(positions: Position[], maxPoints = 160): TelemetryPoint[] {
  const parsed: TelemetryPoint[] = []
  for (const pos of positions) {
    const ms = new Date(pos.date).getTime()
    if (!Number.isFinite(ms)) continue
    parsed.push({
      ms,
      speedKmh: toNum(pos.speed),
      elevationM: toNum(pos.elevation),
      powerKw: toNum(pos.power),
      batteryLevel: toNum(pos.battery_level),
    })
  }
  if (parsed.length <= maxPoints) return parsed

  // 使用 LTTB 保形抽稀（融合归一化速度与海拔信号），避免长途行程 600–3000+ 点位拖慢游标拖动
  let maxSpd = 1
  let minElev = Infinity
  let maxElev = -Infinity
  for (const p of parsed) {
    if (p.speedKmh != null && p.speedKmh > maxSpd) maxSpd = p.speedKmh
    if (p.elevationM != null) {
      if (p.elevationM < minElev) minElev = p.elevationM
      if (p.elevationM > maxElev) maxElev = p.elevationM
    }
  }
  const elevSpan = Number.isFinite(minElev) && maxElev > minElev ? maxElev - minElev : 0

  const sampled = downsampleLTTB(
    parsed,
    maxPoints,
    (pt) => pt.ms,
    (pt) => {
      const normSpd = pt.speedKmh != null ? pt.speedKmh / maxSpd : 0
      const normElev =
        elevSpan > 0 && pt.elevationM != null ? (pt.elevationM - minElev) / elevSpan : 0
      return normSpd * 0.72 + normElev * 0.28
    }
  )

  // 强制保留全局最高速度点，避免 LTTB 抽稀跳过瞬时极速导致图上微标签与下方汇总极速差 1–2 km/h
  let peakPoint: TelemetryPoint | null = null
  for (const pt of parsed) {
    if (pt.speedKmh != null && (peakPoint == null || pt.speedKmh > (peakPoint.speedKmh ?? -Infinity))) {
      peakPoint = pt
    }
  }
  if (peakPoint && sampled.length >= 3 && !sampled.some((pt) => pt.ms === peakPoint!.ms)) {
    let replaceIdx = 1
    let bestDist = Infinity
    for (let i = 1; i < sampled.length - 1; i += 1) {
      const dist = Math.abs(sampled[i].ms - peakPoint.ms)
      if (dist < bestDist) {
        bestDist = dist
        replaceIdx = i
      }
    }
    sampled[replaceIdx] = peakPoint
    sampled.sort((a, b) => a.ms - b.ms)
  }

  return sampled
}

function buildSegmentedPath(
  points: TelemetryPoint[],
  getValue: (pt: TelemetryPoint) => number | null,
  scaleX: (ms: number) => number,
  scaleY: (val: number) => number,
  withArea = false
): { linePath: string; areaPath: string } {
  const segments: Array<Array<{ x: number; y: number }>> = []
  let current: Array<{ x: number; y: number }> = []

  for (const pt of points) {
    const val = getValue(pt)
    if (val == null || !Number.isFinite(val)) {
      if (current.length > 0) {
        segments.push(current)
        current = []
      }
      continue
    }
    current.push({ x: scaleX(pt.ms), y: scaleY(val) })
  }
  if (current.length > 0) segments.push(current)

  const lineParts: string[] = []
  const areaParts: string[] = []
  for (const seg of segments) {
    if (seg.length === 0) continue
    const path = buildMonotoneCubicPath(seg)
    if (!path) continue
    lineParts.push(path)
    if (withArea && seg.length >= 2) {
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

export default function TripTelemetryCurve({ positions }: { positions: Position[] }) {
  const {
    t,
    distanceUnit,
    speedUnit,
    convertSpeed,
    formatSpeedWithUnit,
    formatElevationWithUnit,
    formatTime,
  } = usePreferences()
  const svgRef = useRef<SVGSVGElement>(null)

  const samples = useMemo(() => downsampleTelemetry(positions, 160), [positions])
  const peakIdx = useMemo(() => {
    let bestIdx = 0
    let bestSpeed = -Infinity
    for (let i = 0; i < samples.length; i += 1) {
      const spd = samples[i].speedKmh
      if (spd != null && spd > bestSpeed) {
        bestSpeed = spd
        bestIdx = i
      }
    }
    return bestIdx
  }, [samples])
  const [activeIdx, setActiveIdx] = useState<number | null>(null)
  const isScrubbing = activeIdx !== null

  const speedPointsCount = useMemo(
    () => samples.filter((s) => s.speedKmh != null).length,
    [samples]
  )
  const elevationValues = useMemo(
    () => samples.map((s) => s.elevationM).filter((v): v is number => v != null),
    [samples]
  )
  const powerValues = useMemo(
    () => samples.map((s) => s.powerKw).filter((v): v is number => v != null),
    [samples]
  )

  const secondaryMode: 'elevation' | 'power' | 'none' =
    elevationValues.length >= 2
      ? 'elevation'
      : powerValues.length >= 2
        ? 'power'
        : 'none'

  if (samples.length < 2 || speedPointsCount < 2) {
    return null
  }

  const startMs = samples[0].ms
  const endMs = samples[samples.length - 1].ms
  const spanMs = Math.max(endMs - startMs, 1)

  // 左 Y 轴：速度（按当前用户单位 km/h 或 mph 刻度对齐）
  const maxSpeedRaw = Math.max(
    10,
    ...samples.map((s) => (s.speedKmh != null ? Math.max(0, convertSpeed(s.speedKmh)) : 0))
  )
  const speedStep = maxSpeedRaw <= 60 ? 20 : 30
  const maxAxisSpeed = Math.ceil(maxSpeedRaw / speedStep) * speedStep

  // 右 Y 轴：优先海拔（m / ft），无海拔时回退功率（kW）
  const isFeet = distanceUnit === 'mi'
  const toDisplayElev = (meters: number) => (isFeet ? meters * 3.28084 : meters)

  let secMin = 0
  let secMax = 100
  if (secondaryMode === 'elevation') {
    const converted = elevationValues.map(toDisplayElev)
    const rawMin = Math.min(...converted)
    const rawMax = Math.max(...converted)
    const rawSpan = Math.max(rawMax - rawMin, 0)

    // 将海拔作为背景地形剪影稳托在图表下半区，避免市区平路被拉伸成高墙遮挡前景蓝色速度曲线：
    // - 平路/小起伏：峰值约占 25%–34% 高度
    // - 山路/大起伏：峰值最高约占 45% 高度，轮廓清晰且始终让位于速度主峰
    const unitScale = isFeet ? 3.28 : 1
    const bottomPad = Math.max(Math.round(6 * unitScale), Math.round(rawSpan * 0.14))
    const step =
      rawSpan >= 200 * unitScale ? 50 : rawSpan >= 80 * unitScale ? 20 : 10
    secMin = Math.floor((rawMin - bottomPad) / step) * step

    const targetMaxRatio = Math.min(0.46, 0.3 + (rawSpan / (120 * unitScale)) * 0.16)
    const minTotalSpan = Math.max(60 * unitScale, (rawMax - secMin) / targetMaxRatio)
    // 跨度对齐到 2 * step，确保右轴中间刻度 (secMin + secMax) / 2 始终为整洁整数
    const spanStep = step * 2
    const alignedSpan = Math.max(spanStep, Math.ceil(minTotalSpan / spanStep) * spanStep)
    secMax = secMin + alignedSpan
  } else if (secondaryMode === 'power') {
    const rawMin = Math.min(0, ...powerValues)
    const rawMax = Math.max(20, ...powerValues)
    secMin = Math.floor(rawMin / 25) * 25
    secMax = Math.ceil(rawMax / 25) * 25
    if (secMax <= secMin) secMax = secMin + 50
  }
  const secSpan = Math.max(secMax - secMin, 1)

  const scaleX = (ms: number) => PLOT_X0 + ((ms - startMs) / spanMs) * (PLOT_X1 - PLOT_X0)
  const scaleSpeedY = (spd: number) =>
    Y_BOT - (Math.max(0, spd) / maxAxisSpeed) * (Y_BOT - Y_TOP)
  const scaleSecY = (val: number) =>
    Y_BOT - ((val - secMin) / secSpan) * (Y_BOT - Y_TOP)

  const { linePath: speedPath } = buildSegmentedPath(
    samples,
    (pt) => (pt.speedKmh != null ? Math.max(0, convertSpeed(pt.speedKmh)) : null),
    scaleX,
    scaleSpeedY,
    false
  )

  const secondaryColor =
    secondaryMode === 'elevation' ? 'var(--accent-amber)' : 'var(--accent-green)'
  const { linePath: secondaryPath, areaPath: secondaryAreaPath } =
    secondaryMode === 'elevation'
      ? buildSegmentedPath(
          samples,
          (pt) => (pt.elevationM != null ? toDisplayElev(pt.elevationM) : null),
          scaleX,
          scaleSecY,
          true
        )
      : secondaryMode === 'power'
        ? buildSegmentedPath(samples, (pt) => pt.powerKw, scaleX, scaleSecY, false)
        : { linePath: '', areaPath: '' }

  const safeIdx = Math.min(samples.length - 1, Math.max(0, activeIdx ?? peakIdx))
  const cur = samples[safeIdx]
  const crossX = scaleX(cur.ms)
  const crossSpeedY =
    cur.speedKmh != null ? scaleSpeedY(Math.max(0, convertSpeed(cur.speedKmh))) : null
  const crossSecY =
    secondaryMode === 'elevation' && cur.elevationM != null
      ? scaleSecY(toDisplayElev(cur.elevationM))
      : secondaryMode === 'power' && cur.powerKw != null
        ? scaleSecY(cur.powerKw)
        : null

  const peakSample = samples[Math.min(samples.length - 1, Math.max(0, peakIdx))]
  const peakX = scaleX(peakSample.ms)
  const peakY =
    peakSample.speedKmh != null
      ? scaleSpeedY(Math.max(0, convertSpeed(peakSample.speedKmh)))
      : null
  const peakLabelText =
    peakSample.speedKmh != null && peakSample.speedKmh > 0
      ? t('tripDetail.peakSpeedTag', { value: formatSpeedWithUnit(peakSample.speedKmh) })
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

  const secondaryReadout =
    secondaryMode === 'elevation'
      ? cur.elevationM != null
        ? formatElevationWithUnit(cur.elevationM)
        : '—'
      : secondaryMode === 'power'
        ? cur.powerKw != null
          ? `${cur.powerKw > 0 ? '+' : ''}${toTypographicMinus(String(Math.round(cur.powerKw)))} kW`
          : '—'
        : null

  const secLegendLabel =
    secondaryMode === 'elevation'
      ? t('tripDetail.elevationLegend', { unit: isFeet ? 'ft' : 'm' })
      : t('tripDetail.powerLegend')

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
    for (let i = 0; i < samples.length; i += 1) {
      const dist = Math.abs(samples[i].ms - targetMs)
      if (dist < best) {
        best = dist
        nearest = i
      }
    }
    setActiveIdx(nearest)
  }

  return (
    <section className="mt-5 pb-5 hairline-b">
      {/* 顶部单点读数与图例（主说明严格对齐 >= 13px） */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px] tabular-nums">
        <span className="font-medium ink-primary">
          {formatTime(cur.ms)} · {formatSpeedWithUnit(cur.speedKmh)}
          {secondaryReadout ? ` · ${secondaryReadout}` : ''}
          {cur.batteryLevel != null ? ` · ${Math.round(cur.batteryLevel)}%` : ''}
        </span>
        <div className="flex shrink-0 items-center gap-3 text-[13px] ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-0.5 w-3" style={{ background: 'var(--accent-sky)' }} />
            {t('tripDetail.speedLegend', { unit: speedUnit })}
          </span>
          {secondaryMode !== 'none' ? (
            <span className="inline-flex items-center gap-1.5">
              {secondaryMode === 'elevation' ? (
                <i
                  className="inline-block h-2.5 w-2.5 rounded-[2px] border"
                  style={{
                    background: 'rgba(217, 119, 6, 0.14)',
                    borderColor: 'rgba(217, 119, 6, 0.42)',
                  }}
                />
              ) : (
                <i
                  className="inline-block w-3 border-t-[1.5px] border-dashed"
                  style={{ borderColor: secondaryColor }}
                />
              )}
              {secLegendLabel}
            </span>
          ) : null}
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full cursor-ew-resize touch-pan-y select-none"
        fill="none"
        role="img"
        aria-label={t('tripDetail.curveAria')}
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
        {/* 左 Y 轴（速度） */}
        <text x="26" y="18" textAnchor="end" fill="var(--ink-muted)" fontSize="9.5">
          {maxAxisSpeed}
        </text>
        <text x="26" y="62" textAnchor="end" fill="var(--ink-muted)" fontSize="9.5">
          {Math.round(maxAxisSpeed / 2)}
        </text>
        <text x="26" y="104" textAnchor="end" fill="var(--ink-muted)" fontSize="9.5">
          0
        </text>

        {/* 右 Y 轴（海拔或功率） */}
        {secondaryMode !== 'none' ? (
          <>
            <text x="288" y="18" textAnchor="start" fill="var(--ink-muted)" fontSize="9.5">
              {toTypographicMinus(String(Math.round(secMax)))}
            </text>
            <text x="288" y="62" textAnchor="start" fill="var(--ink-muted)" fontSize="9.5">
              {toTypographicMinus(String(Math.round((secMax + secMin) / 2)))}
            </text>
            <text x="288" y="104" textAnchor="start" fill="var(--ink-muted)" fontSize="9.5">
              {toTypographicMinus(String(Math.round(secMin)))}
            </text>
          </>
        ) : null}

        {/* 水平参考线 */}
        <line x1={X0} y1={Y_TOP} x2={X1} y2={Y_TOP} stroke="var(--hairline)" strokeDasharray="3 3" />
        <line
          x1={X0}
          y1={(Y_TOP + Y_BOT) / 2}
          x2={X1}
          y2={(Y_TOP + Y_BOT) / 2}
          stroke="var(--hairline)"
          strokeDasharray="3 3"
        />
        <line x1={X0} y1={Y_BOT} x2={X1} y2={Y_BOT} stroke="var(--hairline)" />

        {/* 背景层：淡色暖琥珀地形剪影（海拔面积填充 + 1px 半透明细轮廓） */}
        {secondaryMode === 'elevation' && secondaryAreaPath ? (
          <g className="chart-area-reveal">
            <path d={secondaryAreaPath} fill="rgba(217, 119, 6, 0.08)" />
          </g>
        ) : null}
        <g className="chart-line-reveal">
          {secondaryPath ? (
            secondaryMode === 'elevation' ? (
              <path
                d={secondaryPath}
                stroke="rgba(217, 119, 6, 0.38)"
                strokeWidth="1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : (
              <path
                d={secondaryPath}
                stroke={secondaryColor}
                strokeWidth="1.35"
                strokeDasharray="4 2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )
          ) : null}
          {/* 前景主角层：高清晰度蓝色速度实线（无多余阴影与深色填充） */}
          {speedPath ? (
            <path
              d={speedPath}
              stroke="var(--accent-sky)"
              strokeWidth="1.8"
              strokeOpacity="0.96"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
        </g>

        {/* 静默极值微标注：未拖动游标时展示最高速度点，拖动时自动淡出让位给实时读数 */}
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
              fill="var(--accent-sky)"
              stroke="var(--canvas-bg)"
              strokeWidth="1.2"
            />
            <text
              x={peakTextX}
              y={peakTextY}
              textAnchor={peakAnchor}
              fill="var(--accent-sky)"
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

        {/* 拖动标线与当前节点（仅在交互时显现，150ms follow 平滑跟随） */}
        <g
          style={{
            opacity: isScrubbing ? 1 : 0,
            transition: 'opacity 140ms ease',
            pointerEvents: 'none',
          }}
        >
          <g className="chart-crosshair" style={{ transform: `translateX(${crossX}px)` }}>
            <line
              x1={0}
              y1={Y_TOP}
              x2={0}
              y2={Y_BOT}
              stroke="var(--ink-primary)"
              strokeWidth="1"
              opacity="0.32"
            />
          </g>
          {crossSecY != null ? (
            <g
              className="chart-crosshair"
              style={{ transform: `translate(${crossX}px, ${crossSecY}px)` }}
            >
              <circle
                cx={0}
                cy={0}
                r="3"
                fill={secondaryColor}
                stroke="var(--canvas-bg)"
                strokeWidth="1"
              />
            </g>
          ) : null}
          {crossSpeedY != null ? (
            <g
              className="chart-crosshair"
              style={{ transform: `translate(${crossX}px, ${crossSpeedY}px)` }}
            >
              <circle
                cx={0}
                cy={0}
                r="3.8"
                fill="var(--accent-sky)"
                stroke="var(--canvas-bg)"
                strokeWidth="1.2"
              />
            </g>
          ) : null}
        </g>

        {/* X 轴时间刻度 */}
        <text x={X0} y="121" textAnchor="start" fill="var(--ink-muted)" fontSize="9.5">
          {formatTime(startMs)}
        </text>
        <text x={X0 + (X1 - X0) / 3} y="121" textAnchor="middle" fill="var(--ink-muted)" fontSize="9.5">
          {t1}
        </text>
        <text
          x={X0 + ((X1 - X0) * 2) / 3}
          y="121"
          textAnchor="middle"
          fill="var(--ink-muted)"
          fontSize="9.5"
        >
          {t2}
        </text>
        <text x={X1} y="121" textAnchor="end" fill="var(--ink-muted)" fontSize="9.5">
          {formatTime(endMs)}
        </text>
      </svg>
    </section>
  )
}
