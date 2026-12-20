export interface ChartPoint {
  x: number
  y: number
}

export interface CubicBezierSegment {
  cp1x: number
  cp1y: number
  cp2x: number
  cp2y: number
  x: number
  y: number
}

/**
 * 清洗并去重 X 坐标几乎重合的点（避免斜率计算除零），同时保留首尾点。
 */
function sanitizeMonotonePoints(raw: ReadonlyArray<ChartPoint>): ChartPoint[] {
  const cleaned: ChartPoint[] = []
  for (const pt of raw) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue
    if (cleaned.length === 0) {
      cleaned.push({ x: pt.x, y: pt.y })
      continue
    }
    const prev = cleaned[cleaned.length - 1]
    if (pt.x - prev.x <= 1e-4) {
      // 同 X 点以最新值覆盖（保持单调递增 X 且不丢失末点）
      cleaned[cleaned.length - 1] = { x: prev.x, y: pt.y }
    } else {
      cleaned.push({ x: pt.x, y: pt.y })
    }
  }
  return cleaned
}

/**
 * Fritsch–Carlson 单调三次埃尔米特插值（Monotone Cubic X）。
 * - 100% 穿过每一个真实采样点（不削矮峰值）；
 * - 严格保持区间单调（起步/急刹归零绝不过冲跌破 0 轴，平顶平台不鼓包）；
 * - 零第三方依赖，可同时供 SVG <path> 与 Canvas 2D 使用。
 */
export function computeMonotoneCubicSegments(rawPoints: ReadonlyArray<ChartPoint>): {
  start: ChartPoint | null
  segments: CubicBezierSegment[]
} {
  const pts = sanitizeMonotonePoints(rawPoints)
  const n = pts.length
  if (n === 0) return { start: null, segments: [] }
  if (n === 1) return { start: pts[0], segments: [] }

  const h = new Array<number>(n - 1)
  const delta = new Array<number>(n - 1)
  for (let i = 0; i < n - 1; i += 1) {
    h[i] = pts[i + 1].x - pts[i].x
    delta[i] = (pts[i + 1].y - pts[i].y) / h[i]
  }

  const m = new Array<number>(n).fill(0)
  if (n === 2) {
    m[0] = delta[0]
    m[1] = delta[0]
  } else {
    // 内部点采用 Brodlie 加权调和平均斜率（不等步长下依然平滑保单调）
    for (let i = 1; i < n - 1; i += 1) {
      const d0 = delta[i - 1]
      const d1 = delta[i]
      if (d0 * d1 <= 0) {
        m[i] = 0
      } else {
        const w1 = 2 * h[i] + h[i - 1]
        const w2 = h[i] + 2 * h[i - 1]
        m[i] = (w1 + w2) / (w1 / d0 + w2 / d1)
      }
    }

    // 首尾端点斜率（带同号与 3x 割线斜率钳制）
    const clampEndpoint = (slope: number, secant: number): number => {
      if (secant === 0 || slope * secant <= 0) return 0
      const limit = 3 * Math.abs(secant)
      return Math.abs(slope) > limit ? Math.sign(secant) * limit : slope
    }

    const m0Raw = ((2 * h[0] + h[1]) * delta[0] - h[0] * delta[1]) / (h[0] + h[1])
    m[0] = clampEndpoint(m0Raw, delta[0])

    const last = n - 2
    const mnRaw =
      ((2 * h[last] + h[last - 1]) * delta[last] - h[last] * delta[last - 1]) /
      (h[last] + h[last - 1])
    m[n - 1] = clampEndpoint(mnRaw, delta[last])

    // Fritsch–Carlson 严格单调性校正
    for (let i = 0; i < n - 1; i += 1) {
      const d = delta[i]
      if (d === 0) {
        m[i] = 0
        m[i + 1] = 0
        continue
      }
      const alpha = m[i] / d
      const beta = m[i + 1] / d
      const sq = alpha * alpha + beta * beta
      if (sq > 9) {
        const tau = 3 / Math.sqrt(sq)
        m[i] = tau * alpha * d
        m[i + 1] = tau * beta * d
      }
    }
  }

  const segments: CubicBezierSegment[] = []
  for (let i = 0; i < n - 1; i += 1) {
    const dx3 = h[i] / 3
    segments.push({
      cp1x: pts[i].x + dx3,
      cp1y: pts[i].y + dx3 * m[i],
      cp2x: pts[i + 1].x - dx3,
      cp2y: pts[i + 1].y - dx3 * m[i + 1],
      x: pts[i + 1].x,
      y: pts[i + 1].y,
    })
  }

  return { start: pts[0], segments }
}

/**
 * 构建 SVG 单调三次贝塞尔路径字符串（M ... C ...）。
 */
export function buildMonotoneCubicPath(points: ReadonlyArray<ChartPoint>): string {
  const { start, segments } = computeMonotoneCubicSegments(points)
  if (!start) return ''
  let d = `M${start.x.toFixed(1)},${start.y.toFixed(1)}`
  for (const s of segments) {
    d += ` C${s.cp1x.toFixed(1)},${s.cp1y.toFixed(1)} ${s.cp2x.toFixed(1)},${s.cp2y.toFixed(1)} ${s.x.toFixed(1)},${s.y.toFixed(1)}`
  }
  return d
}

/**
 * 在 Canvas 2D 上绘制单调三次贝塞尔路径（调用前需由外部执行 ctx.beginPath()）。
 */
export function traceMonotoneCubicCanvas(
  ctx: CanvasRenderingContext2D,
  points: ReadonlyArray<ChartPoint>
): { first: ChartPoint; last: ChartPoint } | null {
  const { start, segments } = computeMonotoneCubicSegments(points)
  if (!start) return null
  ctx.moveTo(start.x, start.y)
  for (const s of segments) {
    ctx.bezierCurveTo(s.cp1x, s.cp1y, s.cp2x, s.cp2y, s.x, s.y)
  }
  const lastSeg = segments[segments.length - 1]
  return {
    first: start,
    last: lastSeg ? { x: lastSeg.x, y: lastSeg.y } : start,
  }
}
