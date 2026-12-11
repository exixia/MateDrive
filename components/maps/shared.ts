import type { CityPinItem } from './types'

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

export function createCityPinElement(
  cityName: string,
  index: number,
  isSelected: boolean,
  isDark: boolean,
  isHub: boolean,
  showNameOverride?: boolean
): HTMLButtonElement {
  const showName = showNameOverride !== undefined ? showNameOverride : isSelected || index < 12
  const el = document.createElement('button')
  el.type = 'button'
  el.style.cssText =
    'display:flex;flex-direction:column;align-items:center;background:transparent;border:none;padding:2px;cursor:pointer;transform:translate(-50%,-50%);'

  if (showName) {
    const label = document.createElement('span')
    label.textContent = cityName
    label.style.cssText = [
      'margin-bottom:3px',
      'padding:1px 6px',
      'border-radius:9999px',
      `background:${isDark ? 'rgba(23,26,33,0.92)' : 'rgba(255,255,255,0.92)'}`,
      `color:${isDark ? '#F3F4F6' : '#111827'}`,
      'font-size:11px',
      `font-weight:${isSelected || isHub ? 600 : 500}`,
      'white-space:nowrap',
      `box-shadow:0 1px 4px ${isDark ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.14)'}`,
    ].join(';')
    el.appendChild(label)
  }

  const dotWrap = document.createElement('span')
  dotWrap.style.cssText = 'position:relative;display:flex;align-items:center;justify-content:center;'

  if (isSelected) {
    const ring = document.createElement('span')
    ring.style.cssText =
      'position:absolute;width:24px;height:24px;border-radius:9999px;background:rgba(16,185,129,0.28);'
    dotWrap.appendChild(ring)
  }

  const dotSize = isSelected ? 12 : isHub ? 11 : 8
  const dotColor = isSelected ? '#10B981' : isHub ? '#38BDF8' : isDark ? '#F3F4F6' : '#111827'
  const dotBorder = isDark ? '#171A21' : '#FFFFFF'
  const dot = document.createElement('span')
  dot.style.cssText = `position:relative;width:${dotSize}px;height:${dotSize}px;border-radius:9999px;background:${dotColor};border:2px solid ${dotBorder};box-shadow:0 1px 4px rgba(0,0,0,0.28);`
  dotWrap.appendChild(dot)
  el.appendChild(dotWrap)

  return el
}

export function createHeatCityDotElement(
  cityName: string,
  index: number,
  isSelected: boolean,
  isHub: boolean,
  showNameOverride?: boolean
): HTMLButtonElement {
  const showName = showNameOverride !== undefined ? showNameOverride : isSelected || index < 8
  const el = document.createElement('button')
  el.type = 'button'
  el.style.cssText =
    'display:flex;flex-direction:column;align-items:center;background:transparent;border:none;padding:2px;cursor:pointer;transform:translate(-50%,-50%);'

  if (showName) {
    const label = document.createElement('span')
    label.textContent = cityName
    label.style.cssText = [
      'margin-bottom:3px',
      'padding:1px 6px',
      'border-radius:9999px',
      'background:rgba(17,19,24,0.78)',
      'color:#F8FAFC',
      'font-size:10.5px',
      `font-weight:${isSelected || isHub ? 600 : 500}`,
      'white-space:nowrap',
      'box-shadow:0 1px 4px rgba(0,0,0,0.4)',
    ].join(';')
    el.appendChild(label)
  }

  const dotSize = isSelected ? 10 : isHub ? 9 : 6
  const dot = document.createElement('span')
  dot.style.cssText = `display:block;width:${dotSize}px;height:${dotSize}px;border-radius:9999px;background:#FFFFFF;border:1.5px solid ${
    isSelected ? '#10B981' : isHub ? '#F59E0B' : 'rgba(15,23,42,0.55)'
  };box-shadow:0 0 6px rgba(255,255,255,0.65);`
  el.appendChild(dot)

  return el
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
  const offset = Math.min(dist * 0.18, 130)
  return [midX + perpX * offset, midY + perpY * offset]
}
