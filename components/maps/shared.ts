import type { CityConnectionItem, CityPinItem } from './types'

export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'

export function isDarkThemeActive(): boolean {
  if (typeof window === 'undefined') return false
  const attr = document.documentElement.getAttribute('data-theme')
  if (attr === 'dark') return true
  if (attr === 'light') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/**
 * 精简展示超长中文民族自治州/自治县/自治旗名称，例如：
 * - 黔南布依族苗族自治州 -> 黔南州
 * - 恩施土家族苗族自治州 -> 恩施州
 * - 乐东黎族自治县 -> 乐东县
 * 底层筛选仍保持完整名称，确保与数据库查询 100% 匹配。
 */
export function formatCityDisplayName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return ''
  const shortened = trimmed.replace(
    /^([\u4e00-\u9fa5]{2,4}?)(?:(?:[\u4e00-\u9fa5]{1,5}族)|蒙古|藏|回|维吾尔|壮|满|朝鲜|哈萨克|柯尔克孜)+自治(州|县|旗)$/,
    '$1$2'
  )
  return shortened || trimmed
}

export function createCityPinElement(
  cityName: string,
  index: number,
  isSelected: boolean,
  isDark: boolean,
  isHub: boolean,
  showNameOverride?: boolean,
  visitCount = 1,
  maxVisitCount = 1
): HTMLButtonElement {
  const showName = showNameOverride !== undefined ? showNameOverride : isSelected || index < 12
  // 0×0 零尺寸锚点容器：确保圆点几何中心严格锁定在 (0, 0) 坐标点，不受上方文字标签显隐影响
  const el = document.createElement('button')
  el.type = 'button'
  el.style.cssText =
    'position:relative;display:block;width:0;height:0;padding:0;margin:0;border:none;background:transparent;overflow:visible;cursor:pointer;'

  // 活力珊瑚橙：与浅色地图/水系形成高对比冷暖互补，与蓝色虚线飞线构成清晰层次
  const coralOrange = isDark ? '#FB923C' : '#F97316'
  const ringOrange = isDark ? 'rgba(251, 146, 60, 0.55)' : 'rgba(249, 115, 22, 0.5)'
  const dotBorder = isDark ? '#171A21' : '#FFFFFF'
  const dotShadow = isDark
    ? '0 1px 4px rgba(0, 0, 0, 0.45)'
    : '0 1px 4px rgba(15, 23, 42, 0.22)'

  // 按行程频次做克制的微幅大小区分：普通 10px，中高频 11px，高频/主场 12px
  const freqRatio =
    maxVisitCount > 1
      ? Math.log1p(Math.max(1, visitCount)) / Math.log1p(Math.max(1, maxVisitCount))
      : 0
  const baseSize = isHub || freqRatio >= 0.72 ? 12 : freqRatio >= 0.4 ? 11 : 10
  const dotSize = isSelected ? 12 : baseSize

  if (showName) {
    const labelOffsetBottom = Math.ceil(dotSize / 2) + (isSelected ? 7 : 5)
    const label = document.createElement('span')
    label.textContent = formatCityDisplayName(cityName)
    label.style.cssText = [
      'position:absolute',
      'left:0',
      `bottom:${labelOffsetBottom}px`,
      'transform:translateX(-50%)',
      'padding:1px 6px',
      'border-radius:9999px',
      `background:${isDark ? 'rgba(23,26,33,0.92)' : 'rgba(255,255,255,0.94)'}`,
      `border:1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.08)'}`,
      `color:${isDark ? '#F3F4F6' : '#111827'}`,
      'font-size:11px',
      'line-height:1.35',
      `font-weight:${isSelected ? 600 : 500}`,
      'white-space:nowrap',
      `box-shadow:0 1px 2px ${isDark ? 'rgba(0,0,0,0.28)' : 'rgba(15,23,42,0.08)'}`,
    ].join(';')
    el.appendChild(label)
  }

  // 圆点与外环严格居中于 (0, 0)
  const dotWrap = document.createElement('span')
  dotWrap.style.cssText =
    'position:absolute;left:0;top:0;transform:translate(-50%,-50%);display:flex;align-items:center;justify-content:center;width:22px;height:22px;'

  if (isSelected) {
    // 紧贴外侧的淡橙色细圆环（无大面积扩散光晕）
    const ring = document.createElement('span')
    ring.style.cssText = `position:absolute;width:19px;height:19px;border-radius:9999px;background:transparent;border:1.5px solid ${ringOrange};box-sizing:border-box;`
    dotWrap.appendChild(ring)
  }

  const dot = document.createElement('span')
  dot.style.cssText = `position:relative;width:${dotSize}px;height:${dotSize}px;border-radius:9999px;background:${coralOrange};border:2px solid ${dotBorder};box-shadow:${dotShadow};box-sizing:border-box;`
  dotWrap.appendChild(dot)
  el.appendChild(dotWrap)

  return el
}

export function createHeatCityDotElement(
  cityName: string,
  index: number,
  isSelected: boolean,
  _isHub: boolean,
  showNameOverride?: boolean
): HTMLButtonElement {
  const showName = showNameOverride !== undefined ? showNameOverride : isSelected || index < 8
  // 0×0 零尺寸锚点容器：确保热力模式下的城市圆点严格与热力轨迹端点重合
  const el = document.createElement('button')
  el.type = 'button'
  el.style.cssText =
    'position:relative;display:block;width:0;height:0;padding:0;margin:0;border:none;background:transparent;overflow:visible;cursor:pointer;'

  const dotSize = isSelected ? 8 : 7

  if (showName) {
    const labelOffsetBottom = Math.ceil(dotSize / 2) + (isSelected ? 7 : 5)
    const label = document.createElement('span')
    label.textContent = formatCityDisplayName(cityName)
    label.style.cssText = [
      'position:absolute',
      'left:0',
      `bottom:${labelOffsetBottom}px`,
      'transform:translateX(-50%)',
      'padding:1px 6px',
      'border-radius:9999px',
      'background:rgba(17,19,24,0.82)',
      'border:1px solid rgba(255,255,255,0.1)',
      'color:#F8FAFC',
      'font-size:10.5px',
      'line-height:1.35',
      `font-weight:${isSelected ? 600 : 500}`,
      'white-space:nowrap',
    ].join(';')
    el.appendChild(label)
  }

  const dotWrap = document.createElement('span')
  dotWrap.style.cssText =
    'position:absolute;left:0;top:0;transform:translate(-50%,-50%);display:flex;align-items:center;justify-content:center;width:20px;height:20px;'

  if (isSelected) {
    const ring = document.createElement('span')
    ring.style.cssText =
      'position:absolute;width:16px;height:16px;border-radius:9999px;background:transparent;border:1.5px solid #38BDF8;box-sizing:border-box;'
    dotWrap.appendChild(ring)
  }

  const dot = document.createElement('span')
  dot.style.cssText = `position:relative;display:block;width:${dotSize}px;height:${dotSize}px;border-radius:9999px;background:${
    isSelected ? '#38BDF8' : '#FFFFFF'
  };border:1.5px solid rgba(15,23,42,0.65);box-sizing:border-box;`
  dotWrap.appendChild(dot)
  el.appendChild(dotWrap)

  return el
}

function estimateLabelWidth(text: string): number {
  let w = 16 // 左右 padding + 边框
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    w += code > 255 ? 11.5 : 6.8
  }
  return Math.max(44, Math.min(132, Math.ceil(w)))
}

/**
 * 轻量屏幕空间城市标签碰撞避让：
 * - 优先级：选中城市 > 选中城市的真实直连城市 > 行程权重（visit_count）降序
 * - 缩放放大后自动放宽展示上限并展开原本相近的城市标签
 */
export function computeVisibleCityLabels(params: {
  cities: CityPinItem[]
  connections: CityConnectionItem[]
  selectedCity: string | null
  hubCityName: string | null
  viewMode: 'cities' | 'heat'
  zoom: number
  project: (city: CityPinItem) => { x: number; y: number } | null
}): Set<string> {
  const { cities, connections, selectedCity, hubCityName, viewMode, zoom, project } = params
  const connectedPeers = new Set<string>()
  if (selectedCity) {
    for (const conn of connections) {
      if (conn.from === selectedCity) connectedPeers.add(conn.to)
      else if (conn.to === selectedCity) connectedPeers.add(conn.from)
    }
  }

  const maxLabels =
    viewMode === 'heat'
      ? zoom >= 8
        ? 24
        : zoom >= 6
          ? 15
          : 10
      : zoom >= 8
        ? 36
        : zoom >= 6
          ? 22
          : 14

  const priorityOrder = [...cities].sort((a, b) => {
    const pa =
      a.city === selectedCity
        ? 3
        : connectedPeers.has(a.city)
          ? 2
          : a.city === hubCityName
            ? 1
            : 0
    const pb =
      b.city === selectedCity
        ? 3
        : connectedPeers.has(b.city)
          ? 2
          : b.city === hubCityName
            ? 1
            : 0
    if (pa !== pb) return pb - pa
    return b.visit_count - a.visit_count
  })

  const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = []
  const labelAllowed = new Set<string>()

  for (const city of priorityOrder) {
    const isSel = city.city === selectedCity
    if (!isSel && labelAllowed.size >= maxLabels) continue
    const pt = project(city)
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue

    const estW = estimateLabelWidth(formatCityDisplayName(city.city))
    const estH = 22
    const box = {
      x: pt.x - estW / 2,
      y: pt.y - estH - 10,
      w: estW,
      h: estH,
    }
    const collides =
      !isSel &&
      placedLabels.some(
        (other) =>
          box.x < other.x + other.w + 6 &&
          box.x + box.w + 6 > other.x &&
          box.y < other.y + other.h + 4 &&
          box.y + box.h + 4 > other.y
      )

    if (!collides) {
      placedLabels.push(box)
      labelAllowed.add(city.city)
    }
  }

  return labelAllowed
}

export function computeGeoArcControlPoint(
  start: [number, number],
  end: [number, number]
): [number, number] {
  const [x1, y1] = start
  const [x2, y2] = end
  const midX = (x1 + x2) / 2
  const midY = (y1 + y2) / 2
  const dx = x2 - x1
  const dy = y2 - y1
  const cosLat = Math.max(0.3, Math.cos((midY * Math.PI) / 180))
  const projDx = dx * cosLat
  const projDy = dy
  const dist = Math.hypot(projDx, projDy)
  if (dist < 1e-6) return [midX, midY]

  const offset = dist * 0.16
  let perpX = -projDy / dist
  let perpY = projDx / dist
  if (perpY < 0) {
    perpX = -perpX
    perpY = -perpY
  }
  return [midX + (perpX * offset) / cosLat, midY + perpY * offset]
}

export function findHubCity(validCities: CityPinItem[]): CityPinItem | null {
  if (validCities.length === 0) return null
  let hub = validCities[0]
  for (const city of validCities) {
    if (city.visit_count > hub.visit_count) {
      hub = city
    }
  }
  return hub
}

export function computeScreenArcControlPoint(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): [number, number] {
  const dx = x2 - x1
  const dy = y2 - y1
  const dist = Math.hypot(dx, dy)
  const midX = (x1 + x2) / 2
  const midY = (y1 + y2) / 2
  if (dist < 4) return [midX, midY]
  let perpX = -dy / dist
  let perpY = dx / dist
  if (perpY > 0) {
    perpX = -perpX
    perpY = -perpY
  }
  const offset = Math.min(dist * 0.14, 96)
  return [midX + perpX * offset, midY + perpY * offset]
}
