'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Position } from '@/lib/database'
import { wgs84ToGcj02 } from '@/lib/coordinate-transform'
import { ensureAmapPlugin, loadAmap, mapStyle } from '@/lib/amap-client'

export interface CityPinItem {
  city: string
  province: string
  latitude: number
  longitude: number
  visit_count: number
  total_km: number
  first_visit: string | Date
  last_visit: string | Date
}

interface FootprintMapCanvasProps {
  positions: Position[]
  cities: CityPinItem[]
  viewMode: 'cities' | 'heat'
  selectedCity: string | null
  onSelectCity: (city: string) => void
  loaded?: boolean
  fitKey?: string
}

declare global {
  interface Window {
    AMap: any
    _AMapSecurityConfig: any
  }
}

function createCityPinElement(
  cityName: string,
  index: number,
  isSelected: boolean,
  isDark: boolean,
  isHub: boolean
): HTMLButtonElement {
  const showName = isSelected || index < 12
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

function createHeatCityDotElement(
  cityName: string,
  index: number,
  isSelected: boolean,
  isHub: boolean
): HTMLButtonElement {
  const showName = isSelected || index < 8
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

function computeGeoArcControlPoint(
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

function findHubCity(validCities: CityPinItem[]): CityPinItem | null {
  if (validCities.length === 0) return null
  let hub = validCities[0]
  for (const city of validCities) {
    if (city.visit_count > hub.visit_count) {
      hub = city
    }
  }
  return hub
}

export default function FootprintMapCanvas({
  positions,
  cities,
  viewMode,
  selectedCity,
  onSelectCity,
  loaded = false,
  fitKey = '',
}: FootprintMapCanvasProps) {
  const mapRef = useRef<HTMLDivElement>(null)
  const mapInstance = useRef<any>(null)
  const heatLinesRef = useRef<any[]>([])
  const markersRef = useRef<any[]>([])
  const heatmapRef = useRef<any>(null)
  const flyLayerRef = useRef<any>(null)
  const flyRafRef = useRef<number | null>(null)
  const lastFitKeyRef = useRef<string | null>(null)
  const prevSelectedCityRef = useRef<string | null>(null)
  const onSelectCityRef = useRef(onSelectCity)
  const [mapReady, setMapReady] = useState(false)
  const [themeTick, setThemeTick] = useState(0)

  useEffect(() => {
    onSelectCityRef.current = onSelectCity
  }, [onSelectCity])

  const removeOverlays = useCallback((map: any, listRef: React.MutableRefObject<any[]>) => {
    if (!map || listRef.current.length === 0) return
    for (const overlay of listRef.current) {
      try {
        overlay?.off?.('click')
      } catch {
        // ignore
      }
    }
    try {
      map.remove(listRef.current)
    } catch {
      // ignore
    }
    listRef.current = []
  }, [])

  const destroyFlyLayer = useCallback((map: any) => {
    if (flyRafRef.current != null) {
      cancelAnimationFrame(flyRafRef.current)
      flyRafRef.current = null
    }
    if (flyLayerRef.current) {
      try {
        flyLayerRef.current.hide?.()
        flyLayerRef.current.setMap?.(null)
        map?.remove?.(flyLayerRef.current)
      } catch {
        // ignore
      }
      flyLayerRef.current = null
    }
  }, [])

  // 初始化高德全屏地图实例并同步主题变化
  useEffect(() => {
    let cancelled = false
    const onThemeChange = () => {
      if (mapInstance.current) {
        mapInstance.current.setMapStyle(mapStyle())
      }
      setThemeTick((t) => t + 1)
    }
    window.addEventListener('matedrive-theme-change', onThemeChange)

    loadAmap()
      .then(() => {
        if (cancelled || !mapRef.current || mapInstance.current) return
        mapInstance.current = new window.AMap.Map(mapRef.current, {
          zoom: 5,
          center: [106.23, 38.48],
          mapStyle: mapStyle(),
          zoomEnable: true,
          dragEnable: true,
        })
        setMapReady(true)
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
      window.removeEventListener('matedrive-theme-change', onThemeChange)
      if (mapInstance.current) {
        removeOverlays(mapInstance.current, heatLinesRef)
        removeOverlays(mapInstance.current, markersRef)
        destroyFlyLayer(mapInstance.current)
        if (heatmapRef.current) {
          try {
            heatmapRef.current.hide?.()
            heatmapRef.current.setMap?.(null)
          } catch {
            // ignore
          }
          heatmapRef.current = null
        }
        mapInstance.current.destroy()
        mapInstance.current = null
      }
      lastFitKeyRef.current = null
    }
  }, [removeOverlays, destroyFlyLayer])

  // 图层 1：「城市足迹」模式动态流动飞线 + 中心枢纽呼吸光环（AMap.CustomLayer Canvas 图层）
  useEffect(() => {
    const map = mapInstance.current
    if (!mapReady || !map || !window.AMap) return

    destroyFlyLayer(map)
    if (!loaded || viewMode !== 'cities' || !window.AMap.CustomLayer) return

    const validCities = cities.filter(
      (c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude)
    )
    const hubCity = findHubCity(validCities)
    if (!hubCity) return

    // 多城市时默认仅绘制枢纽到访问次数前 30 名城市的飞线；选中 30 名之外城市时也单独纳入
    const targets = validCities.slice(0, 30).filter((c) => c.city !== hubCity.city)
    if (
      selectedCity &&
      selectedCity !== hubCity.city &&
      !targets.some((c) => c.city === selectedCity)
    ) {
      const extra = validCities.find((c) => c.city === selectedCity)
      if (extra) targets.push(extra)
    }

    const hubCoord = wgs84ToGcj02(hubCity.latitude, hubCity.longitude)
    const hubLngLat = new window.AMap.LngLat(hubCoord[0], hubCoord[1])
    const targetItems = targets.map((city) => {
      const coord = wgs84ToGcj02(city.latitude, city.longitude)
      return {
        city: city.city,
        lngLat: new window.AMap.LngLat(coord[0], coord[1]),
      }
    })

    const canvas = document.createElement('canvas')
    canvas.style.pointerEvents = 'none'
    const customLayer = new window.AMap.CustomLayer(canvas, {
      zooms: [3, 20],
      zIndex: 75,
      alwaysRender: false,
    })

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark'
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const hasSelection = Boolean(selectedCity)
    const hubSelected = selectedCity === hubCity.city

    let dashPhase = 0
    let startTs = performance.now()
    let lastTs = startTs

    const drawFrame = (now: number) => {
      if (!mapInstance.current) return
      const size = map.getSize()
      const cssW = Math.max(1, Math.round(size?.width || mapRef.current?.clientWidth || 1))
      const cssH = Math.max(1, Math.round(size?.height || mapRef.current?.clientHeight || 1))
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const targetW = Math.round(cssW * dpr)
      const targetH = Math.round(cssH * dpr)

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
        canvas.style.width = `${cssW}px`
        canvas.style.height = `${cssH}px`
      }

      const ctx = canvas.getContext('2d')
      if (!ctx) return

      ctx.save()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, cssW, cssH)

      const hubPt = map.lngLatToContainer(hubLngLat)
      if (!hubPt || !Number.isFinite(hubPt.x) || !Number.isFinite(hubPt.y)) {
        ctx.restore()
        return
      }

      const elapsedSec = (now - startTs) / 1000
      const pulse = reducedMotion ? 0.45 : 0.5 + 0.5 * Math.sin(elapsedSec * 2.2)

      // 1. 中心枢纽城市柔和呼吸光环
      const haloRadius = 15 + pulse * 11
      const haloGrad = ctx.createRadialGradient(
        hubPt.x,
        hubPt.y,
        2,
        hubPt.x,
        hubPt.y,
        haloRadius
      )
      if (isDark) {
        haloGrad.addColorStop(0, `rgba(56, 189, 248, ${(0.34 - pulse * 0.08).toFixed(3)})`)
        haloGrad.addColorStop(0.55, `rgba(56, 189, 248, ${(0.14 - pulse * 0.05).toFixed(3)})`)
        haloGrad.addColorStop(1, 'rgba(56, 189, 248, 0)')
      } else {
        haloGrad.addColorStop(0, `rgba(2, 132, 199, ${(0.28 - pulse * 0.07).toFixed(3)})`)
        haloGrad.addColorStop(0.55, `rgba(2, 132, 199, ${(0.11 - pulse * 0.04).toFixed(3)})`)
        haloGrad.addColorStop(1, 'rgba(2, 132, 199, 0)')
      }
      ctx.beginPath()
      ctx.arc(hubPt.x, hubPt.y, haloRadius, 0, Math.PI * 2)
      ctx.fillStyle = haloGrad
      ctx.fill()

      ctx.beginPath()
      ctx.arc(hubPt.x, hubPt.y, 9 + pulse * 5, 0, Math.PI * 2)
      ctx.strokeStyle = isDark
        ? `rgba(56, 189, 248, ${(0.42 - pulse * 0.22).toFixed(3)})`
        : `rgba(2, 132, 199, ${(0.34 - pulse * 0.18).toFixed(3)})`
      ctx.lineWidth = 1.2
      ctx.stroke()

      // 2. 跨城二次贝塞尔流动飞线（访问城市 >= 2）
      if (targetItems.length > 0) {
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'

        for (const item of targetItems) {
          const endPt = map.lngLatToContainer(item.lngLat)
          if (!endPt || !Number.isFinite(endPt.x) || !Number.isFinite(endPt.y)) continue

          const dx = endPt.x - hubPt.x
          const dy = endPt.y - hubPt.y
          const dist = Math.hypot(dx, dy)
          if (dist < 4) continue

          const midX = (hubPt.x + endPt.x) / 2
          const midY = (hubPt.y + endPt.y) / 2
          let perpX = -dy / dist
          let perpY = dx / dist
          // Canvas Y 轴向下，perpY < 0 让弧线统一向上拱起
          if (perpY > 0) {
            perpX = -perpX
            perpY = -perpY
          }
          const offset = Math.min(dist * 0.18, 130)
          const cx = midX + perpX * offset
          const cy = midY + perpY * offset

          const isHighlighted = selectedCity === item.city
          let strokeColor: string
          let lineWidth = 1.25
          let useSolidHighlight = false

          if (hasSelection) {
            if (isHighlighted) {
              strokeColor = isDark ? 'rgba(56, 189, 248, 0.92)' : 'rgba(2, 132, 199, 0.9)'
              lineWidth = 2.1
              useSolidHighlight = true
            } else if (hubSelected) {
              strokeColor = isDark ? 'rgba(56, 189, 248, 0.52)' : 'rgba(2, 132, 199, 0.48)'
              lineWidth = 1.5
            } else {
              strokeColor = isDark ? 'rgba(56, 189, 248, 0.13)' : 'rgba(2, 132, 199, 0.11)'
              lineWidth = 1
            }
          } else {
            strokeColor = isDark ? 'rgba(56, 189, 248, 0.34)' : 'rgba(2, 132, 199, 0.32)'
          }

          if (useSolidHighlight) {
            // 选中弧线加一道极轻底光，再叠加流动高亮虚线
            ctx.beginPath()
            ctx.setLineDash([])
            ctx.moveTo(hubPt.x, hubPt.y)
            ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
            ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(2, 132, 199, 0.22)'
            ctx.lineWidth = 4.5
            ctx.stroke()
          }

          ctx.beginPath()
          ctx.setLineDash([5, 5])
          ctx.lineDashOffset = -dashPhase
          ctx.moveTo(hubPt.x, hubPt.y)
          ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
          ctx.strokeStyle = strokeColor
          ctx.lineWidth = lineWidth
          ctx.stroke()
        }
      }

      ctx.restore()
    }

    customLayer.render = () => drawFrame(performance.now())
    customLayer.setMap(map)
    flyLayerRef.current = customLayer

    const onMapSync = () => drawFrame(performance.now())
    map.on('mapmove', onMapSync)
    map.on('zoomchange', onMapSync)
    map.on('resize', onMapSync)

    drawFrame(performance.now())

    if (!reducedMotion) {
      const tick = (now: number) => {
        const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000))
        lastTs = now
        if (!document.hidden) {
          dashPhase = (dashPhase + dt * 18) % 10
          drawFrame(now)
        }
        flyRafRef.current = requestAnimationFrame(tick)
      }
      startTs = performance.now()
      lastTs = startTs
      flyRafRef.current = requestAnimationFrame(tick)
    }

    return () => {
      map.off('mapmove', onMapSync)
      map.off('zoomchange', onMapSync)
      map.off('resize', onMapSync)
      destroyFlyLayer(map)
    }
  }, [mapReady, loaded, cities, viewMode, selectedCity, themeTick, destroyFlyLayer])

  // 图层 2：「轨迹热力」模式双层发光橙色跨城走廊线（彻底移除真实 GPS 街区折线，避免与走廊线重叠）
  useEffect(() => {
    const map = mapInstance.current
    if (!mapReady || !map || !window.AMap) return

    removeOverlays(map, heatLinesRef)
    if (!loaded || viewMode !== 'heat') return

    const created: any[] = []

    // 高频跨城发光走廊（外层青绿/冰蓝柔光 6px + 内层琥珀橙核心 2.5px，透明度按访问频次对数缩放）
    const validCities = cities.filter(
      (c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude)
    )
    const hubCity = findHubCity(validCities)
    if (hubCity && validCities.length >= 2 && window.AMap.BezierCurve) {
      const hubCoord = wgs84ToGcj02(hubCity.latitude, hubCity.longitude)
      const topCorridors = validCities.slice(0, 26).filter((c) => c.city !== hubCity.city)
      const maxLog = Math.max(
        1,
        ...topCorridors.map((c) => Math.log1p(Math.max(1, c.visit_count)))
      )

      for (const target of topCorridors) {
        const targetCoord = wgs84ToGcj02(target.latitude, target.longitude)
        const dist = Math.hypot(targetCoord[0] - hubCoord[0], targetCoord[1] - hubCoord[1])
        if (dist < 0.01) continue

        const ctrl = computeGeoArcControlPoint(hubCoord, targetCoord)
        const freqRatio = Math.log1p(Math.max(1, target.visit_count)) / maxLog
        const coreOpacity = Number((0.45 + freqRatio * 0.45).toFixed(2))
        const curvePath = [
          [hubCoord[0], hubCoord[1]],
          [ctrl[0], ctrl[1], targetCoord[0], targetCoord[1]],
        ]

        const outerCurve = new window.AMap.BezierCurve({
          path: curvePath,
          isOutline: false,
          strokeColor: '#0EA5E9',
          strokeWeight: 6,
          strokeOpacity: 0.25,
          lineJoin: 'round',
          lineCap: 'round',
          zIndex: 45,
          bubble: true,
        })
        const innerCurve = new window.AMap.BezierCurve({
          path: curvePath,
          isOutline: false,
          strokeColor: freqRatio > 0.55 ? '#F59E0B' : '#FB923C',
          strokeWeight: 2.5,
          strokeOpacity: coreOpacity,
          lineJoin: 'round',
          lineCap: 'round',
          zIndex: 55,
          bubble: true,
        })
        created.push(outerCurve, innerCurve)
      }
    }

    if (created.length > 0) {
      map.add(created)
      heatLinesRef.current = created
    }
  }, [mapReady, loaded, cities, viewMode, removeOverlays])

  // 图层 3：「轨迹热力」平滑发光城市热力光晕（仅聚合城市节点 + Math.log1p 对数权重，不混入原始 GPS 道路点）
  useEffect(() => {
    const map = mapInstance.current
    if (!mapReady || !map || !window.AMap) return

    if (!loaded || viewMode !== 'heat') {
      if (heatmapRef.current) {
        try {
          heatmapRef.current.setDataSet({ data: [], max: 1 })
          heatmapRef.current.hide()
        } catch {
          // ignore
        }
      }
      return
    }

    let cancelled = false
    ensureAmapPlugin('AMap.HeatMap').then(() => {
      if (cancelled || !mapInstance.current || !window.AMap?.HeatMap) return

      if (!heatmapRef.current) {
        heatmapRef.current = new window.AMap.HeatMap(mapInstance.current, {
          radius: 42,
          opacity: [0, 0.85],
          gradient: {
            0.2: '#0EA5E9',
            0.48: '#10B981',
            0.74: '#F59E0B',
            0.9: '#EA580C',
            1.0: '#FEF08A',
          },
          zIndex: 62,
        })
      }

      const heatPoints: Array<{ lng: number; lat: number; count: number }> = []
      let maxWeight = 1

      for (const city of cities) {
        if (!Number.isFinite(city.latitude) || !Number.isFinite(city.longitude)) continue
        const [gcjLng, gcjLat] = wgs84ToGcj02(city.latitude, city.longitude)
        const weight = Math.log1p(Math.max(1, city.visit_count)) * 12
        if (weight > maxWeight) maxWeight = weight
        heatPoints.push({ lng: gcjLng, lat: gcjLat, count: Number(weight.toFixed(2)) })
      }

      heatmapRef.current.setDataSet({
        data: heatPoints,
        max: Math.max(12, Number(maxWeight.toFixed(1))),
      })
      heatmapRef.current.show()
    })

    return () => {
      cancelled = true
    }
  }, [mapReady, loaded, viewMode, cities])

  // 图层 4：城市坐标钉（城市足迹为带标签坐标钉；轨迹热力为清晰城市白点）
  useEffect(() => {
    const map = mapInstance.current
    if (!mapReady || !map || !window.AMap || !loaded) return

    removeOverlays(map, markersRef)

    const validCities = cities
      .slice(0, 80)
      .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude))
    const hubCity = findHubCity(validCities)
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark'

    const created: any[] = []
    for (let i = 0; i < validCities.length; i += 1) {
      const city = validCities[i]
      const [gcjLng, gcjLat] = wgs84ToGcj02(city.latitude, city.longitude)
      const isSel = selectedCity === city.city
      const isHub = hubCity?.city === city.city
      const el =
        viewMode === 'heat'
          ? createHeatCityDotElement(city.city, i, isSel, isHub)
          : createCityPinElement(city.city, i, isSel, isDark, isHub)
      const marker = new window.AMap.Marker({
        position: [gcjLng, gcjLat],
        content: el,
        offset: new window.AMap.Pixel(0, 0),
        zIndex: isSel ? 200 : isHub ? 160 : 120 - Math.min(i, 50),
      })
      marker.on('click', () => onSelectCityRef.current(city.city))
      created.push(marker)
    }

    if (created.length > 0) {
      map.add(created)
      markersRef.current = created
    }
  }, [mapReady, loaded, cities, viewMode, selectedCity, themeTick, removeOverlays])

  // 视角自适应：首次加载、切换车辆/时间范围或清除城市筛选时重算全局视野
  useEffect(() => {
    const map = mapInstance.current
    if (!mapReady || !map || !loaded) return

    const clearedCity = prevSelectedCityRef.current !== null && selectedCity === null
    prevSelectedCityRef.current = selectedCity

    const allOverlays = [...markersRef.current, ...heatLinesRef.current]
    if (allOverlays.length === 0) return

    if (selectedCity == null && (lastFitKeyRef.current !== fitKey || clearedCity)) {
      lastFitKeyRef.current = fitKey
      map.setFitView(allOverlays, false, [84, 240, 28, 28])
    }
  }, [mapReady, loaded, fitKey, selectedCity, positions.length, cities.length])

  // 选中具体城市时平滑移动视角到该城市
  useEffect(() => {
    if (!mapReady || !mapInstance.current || !selectedCity) return
    const target = cities.find((c) => c.city === selectedCity)
    if (!target || !Number.isFinite(target.latitude) || !Number.isFinite(target.longitude)) return
    const [gcjLng, gcjLat] = wgs84ToGcj02(target.latitude, target.longitude)
    mapInstance.current.setZoomAndCenter(10, [gcjLng, gcjLat], false, 300)
  }, [mapReady, selectedCity, cities])

  return <div ref={mapRef} className="h-full w-full" />
}
