/**
 * 长行程 GPS 轨迹与遥测曲线保形抽样工具：
 * - 非递归 Ramer-Douglas-Peucker (RDP) 简化：保留路线折角、匝道与起终点，避免长途数千点位造成低端设备掉帧
 * - 遥测极值包络抽样：保留速度尖峰与海拔坡顶，避免匀速抽样抹平波形轮廓
 */

interface Point2D {
  x: number
  y: number
}

function pointToSegmentDistSq(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq <= 1e-18) {
    const px = p.x - a.x
    const py = p.y - a.y
    return px * px + py * py
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  const projX = a.x + t * dx
  const projY = a.y + t * dy
  const ex = p.x - projX
  const ey = p.y - projY
  return ex * ex + ey * ey
}

function rdpKeepMask(coords: Point2D[], epsilonSq: number): Uint8Array {
  const n = coords.length
  const keep = new Uint8Array(n)
  keep[0] = 1
  keep[n - 1] = 1
  const stack: Array<[number, number]> = [[0, n - 1]]

  while (stack.length > 0) {
    const [start, end] = stack.pop()!
    if (end - start <= 1) continue
    let maxDistSq = -1
    let maxIdx = -1
    const a = coords[start]
    const b = coords[end]
    for (let i = start + 1; i < end; i += 1) {
      const d = pointToSegmentDistSq(coords[i], a, b)
      if (d > maxDistSq) {
        maxDistSq = d
        maxIdx = i
      }
    }
    if (maxIdx !== -1 && maxDistSq > epsilonSq) {
      keep[maxIdx] = 1
      stack.push([start, maxIdx], [maxIdx, end])
    }
  }
  return keep
}

/**
 * 自适应容差 Ramer-Douglas-Peucker 轨迹简化：
 * 若点数 <= maxPoints 原样返回；否则二分寻找最小容差使点数 <= maxPoints
 */
export function simplifyTrajectory<T>(
  points: T[],
  maxPoints: number,
  getCoords: (item: T) => { lat: number; lng: number }
): T[] {
  if (points.length <= maxPoints || maxPoints < 3) {
    return points
  }

  const coords: Point2D[] = points.map((pt) => {
    const { lat, lng } = getCoords(pt)
    return { x: lng, y: lat }
  })

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const c of coords) {
    if (c.x < minX) minX = c.x
    if (c.x > maxX) maxX = c.x
    if (c.y < minY) minY = c.y
    if (c.y > maxY) maxY = c.y
  }
  const diag = Math.hypot(maxX - minX, maxY - minY)
  if (!Number.isFinite(diag) || diag <= 1e-9) {
    const step = (points.length - 1) / (maxPoints - 1)
    return Array.from({ length: maxPoints }, (_, i) => points[Math.round(i * step)])
  }

  let lo = 0
  let hi = diag * 0.25
  let bestMask: Uint8Array | null = null

  for (let iter = 0; iter < 14; iter += 1) {
    const mid = (lo + hi) / 2
    const mask = rdpKeepMask(coords, mid * mid)
    let kept = 0
    for (let i = 0; i < mask.length; i += 1) {
      if (mask[i]) kept += 1
    }
    if (kept <= maxPoints) {
      bestMask = mask
      hi = mid
    } else {
      lo = mid
    }
  }

  if (bestMask) {
    const result: T[] = []
    for (let i = 0; i < points.length; i += 1) {
      if (bestMask[i]) result.push(points[i])
    }
    if (result.length >= 2) return result
  }

  const step = (points.length - 1) / (maxPoints - 1)
  return Array.from({ length: maxPoints }, (_, i) => points[Math.round(i * step)])
}

/**
 * 遥测曲线保形抽样：按桶保留每段内的最小/最大极值点，兼顾点数上限与峰谷轮廓
 */
export function downsampleTelemetryEnvelope<T>(
  items: T[],
  maxPoints: number,
  getPrimaryValue: (item: T) => number | null
): T[] {
  if (items.length <= maxPoints || maxPoints < 4) {
    return items
  }
  const buckets = Math.max(1, Math.floor((maxPoints - 2) / 2))
  const innerCount = items.length - 2
  const result: T[] = [items[0]]

  for (let b = 0; b < buckets; b += 1) {
    const start = 1 + Math.floor((b * innerCount) / buckets)
    const end = 1 + Math.floor(((b + 1) * innerCount) / buckets)
    if (start >= end) continue

    let minIdx = start
    let maxIdx = start
    let minVal = Infinity
    let maxVal = -Infinity
    for (let i = start; i < end; i += 1) {
      const v = getPrimaryValue(items[i])
      if (v == null) continue
      if (v < minVal) {
        minVal = v
        minIdx = i
      }
      if (v > maxVal) {
        maxVal = v
        maxIdx = i
      }
    }
    if (minIdx === maxIdx) {
      result.push(items[minIdx])
    } else if (minIdx < maxIdx) {
      result.push(items[minIdx], items[maxIdx])
    } else {
      result.push(items[maxIdx], items[minIdx])
    }
  }

  result.push(items[items.length - 1])
  return result
}

/**
 * LTTB (Largest-Triangle-Three-Buckets) 保形抽稀：
 * 在保留时间序列视觉轮廓（尖峰、拐点与首尾）的前提下将大点数长行程压至 maxPoints 以内，
 * 确保移动端 SVG 图表渲染与游标拖动流畅不掉帧。
 */
export function downsampleLTTB<T>(
  items: T[],
  maxPoints: number,
  getX: (item: T) => number,
  getY: (item: T) => number
): T[] {
  const n = items.length
  if (n <= maxPoints || maxPoints < 3) {
    return items
  }

  const sampled: T[] = new Array(maxPoints)
  sampled[0] = items[0]
  sampled[maxPoints - 1] = items[n - 1]

  const every = (n - 2) / (maxPoints - 2)
  let aIndex = 0

  for (let i = 0; i < maxPoints - 2; i += 1) {
    const avgRangeStart = Math.floor((i + 1) * every) + 1
    const avgRangeEnd = Math.min(Math.floor((i + 2) * every) + 1, n)
    const avgRangeLength = Math.max(1, avgRangeEnd - avgRangeStart)

    let avgX = 0
    let avgY = 0
    for (let j = avgRangeStart; j < avgRangeEnd; j += 1) {
      avgX += getX(items[j])
      avgY += getY(items[j])
    }
    avgX /= avgRangeLength
    avgY /= avgRangeLength

    const rangeOffs = Math.floor(i * every) + 1
    const rangeTo = Math.min(Math.floor((i + 1) * every) + 1, n - 1)

    const pointAX = getX(items[aIndex])
    const pointAY = getY(items[aIndex])

    let maxArea = -1
    let nextAIndex = rangeOffs

    for (let j = rangeOffs; j < rangeTo; j += 1) {
      const area = Math.abs(
        (pointAX - avgX) * (getY(items[j]) - pointAY) -
          (pointAX - getX(items[j])) * (avgY - pointAY)
      )
      if (area > maxArea) {
        maxArea = area
        nextAIndex = j
      }
    }

    sampled[i + 1] = items[nextAIndex]
    aIndex = nextAIndex
  }

  return sampled
}
