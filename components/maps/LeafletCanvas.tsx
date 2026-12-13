'use client'

import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  computeScreenArcControlPoint,
  createCityPinElement,
  createHeatCityDotElement,
  findHubCity,
  isDarkThemeActive,
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
} from './shared'
import type { FootprintMapCanvasProps } from './types'

/**
 * 预生成 256 级 RGBA 色带查找表，1:1 复刻高德 AMap.HeatMap 色阶：
 * #0EA5E9 (0.2) → #10B981 (0.48) → #F59E0B (0.74) → #EA580C (0.9) → #FEF08A (1.0)
 */
let cachedHeatPalette: Uint8ClampedArray | null = null
function getHeatPalette(): Uint8ClampedArray {
  if (cachedHeatPalette) return cachedHeatPalette
  const gradCanvas = document.createElement('canvas')
  gradCanvas.width = 256
  gradCanvas.height = 1
  const gctx = gradCanvas.getContext('2d')
  if (!gctx) return new Uint8ClampedArray(256 * 4)
  const grad = gctx.createLinearGradient(0, 0, 256, 0)
  grad.addColorStop(0.0, 'rgba(14, 165, 233, 0)')
  grad.addColorStop(0.2, '#0EA5E9')
  grad.addColorStop(0.48, '#10B981')
  grad.addColorStop(0.74, '#F59E0B')
  grad.addColorStop(0.9, '#EA580C')
  grad.addColorStop(1.0, '#FEF08A')
  gctx.fillStyle = grad
  gctx.fillRect(0, 0, 256, 1)
  cachedHeatPalette = gctx.getImageData(0, 0, 256, 1).data
  return cachedHeatPalette
}

/**
 * 预生成单个软径向灰度笔刷（用于离屏密度叠加），避免逐点重复创建渐变对象
 */
const HEAT_BRUSH_RADIUS = 24 // 半分辨率下 24px ≈ 屏幕 48px 半径
let cachedHeatBrush: HTMLCanvasElement | null = null
function getHeatBrush(): HTMLCanvasElement {
  if (cachedHeatBrush) return cachedHeatBrush
  const size = HEAT_BRUSH_RADIUS * 2
  const brush = document.createElement('canvas')
  brush.width = size
  brush.height = size
  const bctx = brush.getContext('2d')
  if (bctx) {
    const grad = bctx.createRadialGradient(
      HEAT_BRUSH_RADIUS,
      HEAT_BRUSH_RADIUS,
      0,
      HEAT_BRUSH_RADIUS,
      HEAT_BRUSH_RADIUS,
      HEAT_BRUSH_RADIUS
    )
    grad.addColorStop(0, 'rgba(0, 0, 0, 1)')
    grad.addColorStop(0.42, 'rgba(0, 0, 0, 0.58)')
    grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.18)')
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    bctx.fillStyle = grad
    bctx.fillRect(0, 0, size, size)
  }
  cachedHeatBrush = brush
  return brush
}

export default function LeafletCanvas({
  positions,
  cities,
  connections = [],
  viewMode,
  selectedCity,
  onSelectCity,
  loaded = false,
  fitKey = '',
}: FootprintMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const rafRef = useRef<number | null>(null)
  const lastFitKeyRef = useRef<string | null>(null)
  const prevSelectedCityRef = useRef<string | null>(null)
  const onSelectCityRef = useRef(onSelectCity)
  const [mapReady, setMapReady] = useState(false)
  const [isDarkTheme, setIsDarkTheme] = useState(() => isDarkThemeActive())
  const [themeTick, setThemeTick] = useState(0)
  const [zoomTick, setZoomTick] = useState(0)
  const heatBufferRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    onSelectCityRef.current = onSelectCity
  }, [onSelectCity])

  // 初始化 Leaflet 实例与免 Key OpenStreetMap 瓦片，并同步深浅主题样式
  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return

    const map = L.map(el, {
      center: [35.0, 105.0],
      zoom: 4,
      zoomControl: false,
      attributionControl: true,
      worldCopyJump: true,
    })
    map.attributionControl.setPrefix(false)

    const tileLayer = L.tileLayer(OSM_TILE_URL, {
      maxZoom: 19,
      attribution: OSM_ATTRIBUTION,
    }).addTo(map)

    const markersLayer = L.layerGroup().addTo(map)

    mapRef.current = map
    tileLayerRef.current = tileLayer
    markersLayerRef.current = markersLayer
    setMapReady(true)

    const onZoomEnd = () => {
      setZoomTick((tick) => tick + 1)
    }
    map.on('zoomend', onZoomEnd)

    const onThemeChange = () => {
      setIsDarkTheme(isDarkThemeActive())
      setThemeTick((tick) => tick + 1)
    }
    window.addEventListener('matedrive-theme-change', onThemeChange)

    return () => {
      map.off('zoomend', onZoomEnd)
      window.removeEventListener('matedrive-theme-change', onThemeChange)
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      markersLayer.clearLayers()
      map.remove()
      mapRef.current = null
      tileLayerRef.current = null
      markersLayerRef.current = null
      lastFitKeyRef.current = null
      setMapReady(false)
    }
  }, [])

  // 自定义 Canvas 叠加层：
  // - 「城市足迹」默认全局态仅干净展示城市圆点与标签（不画从主场城市辐射全国的虚拟长飞线）；
  //   选中特定城市时，在选中城市渲染呼吸光环，并仅渲染真实以该城市为起点或终点的跨城行程连线
  // - 「轨迹热力」渲染真实跨城走廊线与城市对数热力光晕
  useEffect(() => {
    const map = mapRef.current
    const canvas = canvasRef.current
    if (!mapReady || !map || !canvas) return

    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }

    const clearCanvas = () => {
      const ctx = canvas.getContext('2d')
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
    }

    if (!loaded) {
      clearCanvas()
      return
    }

    const validCities = cities.filter(
      (c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude)
    )
    if (validCities.length === 0) {
      clearCanvas()
      return
    }

    const cityByName = new Map(validCities.map((c) => [c.city, c]))
    const selectedCityItem = selectedCity ? (cityByName.get(selectedCity) ?? null) : null

    // 全局默认态（未选中任何城市）在「城市足迹」模式下不渲染任何飞线，保持底图干净且零动画开销
    if (viewMode === 'cities' && !selectedCityItem) {
      clearCanvas()
      return
    }

    const isDark = isDarkThemeActive()
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // 仅保留两端坐标均有效的真实跨城连接
    const validConnections = connections
      .map((conn) => {
        const fromCity = cityByName.get(conn.from)
        const toCity = cityByName.get(conn.to)
        if (!fromCity || !toCity || fromCity.city === toCity.city) return null
        return { ...conn, fromCity, toCity }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)

    // 选中城市时，仅提取真实以该城市为起点或终点的跨城连接（以选中城市为出发端点便于流向动画）
    const selectedArcs = selectedCityItem
      ? validConnections
          .filter(
            (conn) =>
              conn.fromCity.city === selectedCityItem.city ||
              conn.toCity.city === selectedCityItem.city
          )
          .map((conn) => ({
            peer:
              conn.fromCity.city === selectedCityItem.city ? conn.toCity : conn.fromCity,
            trip_count: conn.trip_count,
          }))
      : []

    const heatCorridors = (
      selectedCityItem
        ? validConnections.filter(
            (conn) =>
              conn.fromCity.city === selectedCityItem.city ||
              conn.toCity.city === selectedCityItem.city
          )
        : validConnections
    ).slice(0, 40)

    const maxCorridorLog = Math.max(
      1,
      ...heatCorridors.map((c) => Math.log1p(Math.max(1, c.trip_count)))
    )
    const maxHeatLog = Math.max(
      1,
      ...validCities.map((c) => Math.log1p(Math.max(1, c.visit_count)))
    )

    let dashPhase = 0
    let lastTs = performance.now()

    const drawFrame = () => {
      if (!mapRef.current) return
      const size = map.getSize()
      const cssW = Math.max(1, Math.round(size.x || containerRef.current?.clientWidth || 1))
      const cssH = Math.max(1, Math.round(size.y || containerRef.current?.clientHeight || 1))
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

      if (viewMode === 'cities' && selectedCityItem) {
        const originPt = map.latLngToContainerPoint([
          selectedCityItem.latitude,
          selectedCityItem.longitude,
        ])
        if (Number.isFinite(originPt.x) && Number.isFinite(originPt.y) && selectedArcs.length > 0) {
          // 仅渲染真实以选中城市为起点或终点的跨城行程连线：
          // 极细 1px 清晰轮廓描边 + 锐利克制主虚线，无模糊光晕与宽幅白底
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          const outlineColor = isDark ? 'rgba(17, 19, 24, 0.85)' : 'rgba(255, 255, 255, 0.92)'
          const lineColor = isDark ? '#38BDF8' : '#0284C7'

          for (const arc of selectedArcs) {
            const endPt = map.latLngToContainerPoint([arc.peer.latitude, arc.peer.longitude])
            if (!Number.isFinite(endPt.x) || !Number.isFinite(endPt.y)) continue
            const dist = Math.hypot(endPt.x - originPt.x, endPt.y - originPt.y)
            if (dist < 4) continue

            const [cx, cy] = computeScreenArcControlPoint(
              originPt.x,
              originPt.y,
              endPt.x,
              endPt.y
            )

            ctx.beginPath()
            ctx.setLineDash([6, 5])
            ctx.lineDashOffset = -dashPhase
            ctx.moveTo(originPt.x, originPt.y)
            ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
            ctx.strokeStyle = outlineColor
            ctx.lineWidth = 3.5
            ctx.stroke()

            ctx.beginPath()
            ctx.setLineDash([6, 5])
            ctx.lineDashOffset = -dashPhase
            ctx.moveTo(originPt.x, originPt.y)
            ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
            ctx.strokeStyle = lineColor
            ctx.lineWidth = 1.6
            ctx.stroke()
          }
        }
      } else {
        // 「轨迹热力」模式：1. 干净克制的真实跨城走廊线（极细描边 + 清晰主线） + 2. 城市对数热力光晕
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.setLineDash([])

        if (heatCorridors.length > 0) {
          const outlineColor = isDark ? 'rgba(17, 19, 24, 0.72)' : 'rgba(255, 255, 255, 0.86)'
          for (const corridor of heatCorridors) {
            const startPt = map.latLngToContainerPoint([
              corridor.fromCity.latitude,
              corridor.fromCity.longitude,
            ])
            const endPt = map.latLngToContainerPoint([
              corridor.toCity.latitude,
              corridor.toCity.longitude,
            ])
            if (
              !Number.isFinite(startPt.x) ||
              !Number.isFinite(startPt.y) ||
              !Number.isFinite(endPt.x) ||
              !Number.isFinite(endPt.y)
            ) {
              continue
            }
            const dist = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y)
            if (dist < 4) continue

            const [cx, cy] = computeScreenArcControlPoint(startPt.x, startPt.y, endPt.x, endPt.y)
            const freqRatio = Math.log1p(Math.max(1, corridor.trip_count)) / maxCorridorLog
            const coreOpacity = Number((0.55 + freqRatio * 0.4).toFixed(2))

            ctx.beginPath()
            ctx.moveTo(startPt.x, startPt.y)
            ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
            ctx.strokeStyle = outlineColor
            ctx.lineWidth = 3.2
            ctx.stroke()

            ctx.beginPath()
            ctx.moveTo(startPt.x, startPt.y)
            ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
            ctx.strokeStyle =
              freqRatio > 0.55
                ? `rgba(217, 119, 6, ${coreOpacity})`
                : `rgba(234, 88, 12, ${coreOpacity})`
            ctx.lineWidth = 1.6
            ctx.stroke()
          }
        }

        // 离屏灰度密度叠加 + 256 色带统一着色（与高德 AMap.HeatMap 同原理，相邻高频城市自然融出橙黄核心）
        const scale = 0.5
        const bw = Math.max(1, Math.ceil(cssW * scale))
        const bh = Math.max(1, Math.ceil(cssH * scale))
        let buffer = heatBufferRef.current
        if (!buffer) {
          buffer = document.createElement('canvas')
          heatBufferRef.current = buffer
        }
        if (buffer.width !== bw || buffer.height !== bh) {
          buffer.width = bw
          buffer.height = bh
        }
        const bctx = buffer.getContext('2d', { willReadFrequently: true })
        if (bctx) {
          bctx.clearRect(0, 0, bw, bh)
          const brush = getHeatBrush()
          const r = HEAT_BRUSH_RADIUS

          for (const city of validCities) {
            const pt = map.latLngToContainerPoint([city.latitude, city.longitude])
            if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue
            const bx = pt.x * scale
            const by = pt.y * scale
            if (bx < -r || by < -r || bx > bw + r || by > bh + r) continue
            const ratio = Math.log1p(Math.max(1, city.visit_count)) / maxHeatLog
            bctx.globalAlpha = Math.min(1, Math.max(0.22, ratio))
            bctx.drawImage(brush, bx - r, by - r)
          }
          bctx.globalAlpha = 1

          const imgData = bctx.getImageData(0, 0, bw, bh)
          const pixels = imgData.data
          const palette = getHeatPalette()
          const maxOpacity = isDark ? 0.88 : 0.82

          for (let i = 0; i < pixels.length; i += 4) {
            const alpha = pixels[i + 3]
            if (alpha < 6) {
              pixels[i + 3] = 0
              continue
            }
            const pIdx = alpha * 4
            pixels[i] = palette[pIdx]
            pixels[i + 1] = palette[pIdx + 1]
            pixels[i + 2] = palette[pIdx + 2]
            // 低权重边缘平滑淡出，高权重核心饱满通透
            const norm = alpha / 255
            pixels[i + 3] = Math.round(Math.pow(norm, 0.78) * 255 * maxOpacity)
          }
          bctx.putImageData(imgData, 0, 0)

          ctx.imageSmoothingEnabled = true
          ctx.drawImage(buffer, 0, 0, cssW, cssH)
        }
      }

      ctx.restore()
    }

    const onSync = () => drawFrame()
    map.on('move', onSync)
    map.on('zoom', onSync)
    map.on('zoomend', onSync)
    map.on('moveend', onSync)
    map.on('resize', onSync)
    map.on('viewreset', onSync)

    drawFrame()

    if (viewMode === 'cities' && selectedCityItem && selectedArcs.length > 0 && !reducedMotion) {
      const tick = (now: number) => {
        const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000))
        lastTs = now
        if (!document.hidden) {
          dashPhase = (dashPhase + dt * 18) % 11
          drawFrame()
        }
        rafRef.current = requestAnimationFrame(tick)
      }
      lastTs = performance.now()
      rafRef.current = requestAnimationFrame(tick)
    }

    return () => {
      map.off('move', onSync)
      map.off('zoom', onSync)
      map.off('zoomend', onSync)
      map.off('moveend', onSync)
      map.off('resize', onSync)
      map.off('viewreset', onSync)
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [mapReady, loaded, cities, connections, viewMode, selectedCity, themeTick])

  // 城市坐标钉（直接使用 WGS-84 经纬度，无 GCJ-02 偏移）
  useEffect(() => {
    const map = mapRef.current
    const layer = markersLayerRef.current
    if (!mapReady || !map || !layer) return

    layer.clearLayers()
    if (!loaded) return

    const validCities = cities
      .slice(0, 80)
      .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude))
    const hubCity = findHubCity(validCities)
    const isDark = isDarkThemeActive()

    // 屏幕空间标签防碰撞：优先保证选中城市、其真实直连城市与枢纽城市标签显示
    const connectedPeers = new Set<string>()
    if (selectedCity) {
      for (const conn of connections) {
        if (conn.from === selectedCity) connectedPeers.add(conn.to)
        else if (conn.to === selectedCity) connectedPeers.add(conn.from)
      }
    }
    const maxLabels = viewMode === 'heat' ? 10 : 14
    const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = []
    const labelAllowed = new Set<string>()
    const priorityOrder = [...validCities].sort((a, b) => {
      const pa =
        a.city === selectedCity
          ? 3
          : connectedPeers.has(a.city)
            ? 2
            : a.city === hubCity?.city
              ? 1
              : 0
      const pb =
        b.city === selectedCity
          ? 3
          : connectedPeers.has(b.city)
            ? 2
            : b.city === hubCity?.city
              ? 1
              : 0
      if (pa !== pb) return pb - pa
      return b.visit_count - a.visit_count
    })
    for (const city of priorityOrder) {
      if (labelAllowed.size >= maxLabels && city.city !== selectedCity) continue
      const pt = map.latLngToContainerPoint([city.latitude, city.longitude])
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue
      const estW = Math.max(46, Math.min(96, city.city.length * 12 + 16))
      const estH = 22
      const box = { x: pt.x - estW / 2, y: pt.y - estH - 6, w: estW, h: estH }
      const collides =
        city.city !== selectedCity &&
        placedLabels.some(
          (other) =>
            box.x < other.x + other.w + 4 &&
            box.x + box.w + 4 > other.x &&
            box.y < other.y + other.h + 4 &&
            box.y + box.h + 4 > other.y
        )
      if (!collides) {
        placedLabels.push(box)
        labelAllowed.add(city.city)
      }
    }

    const maxVisitCount = Math.max(1, ...validCities.map((c) => Math.max(1, c.visit_count)))
    for (let i = 0; i < validCities.length; i += 1) {
      const city = validCities[i]
      const isSel = selectedCity === city.city
      const isHub = hubCity?.city === city.city
      const showLabel = labelAllowed.has(city.city)
      const el =
        viewMode === 'heat'
          ? createHeatCityDotElement(city.city, i, isSel, isHub, showLabel)
          : createCityPinElement(
              city.city,
              i,
              isSel,
              isDark,
              isHub,
              showLabel,
              city.visit_count,
              maxVisitCount
            )

      const icon = L.divIcon({
        className: 'md-leaflet-pin',
        html: el,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      })
      const marker = L.marker([city.latitude, city.longitude], {
        icon,
        zIndexOffset: isSel ? 2000 : isHub ? 1200 : 800 - Math.min(i, 50) * 10,
      })
      marker.on('click', () => onSelectCityRef.current(city.city))
      marker.addTo(layer)
    }
  }, [mapReady, loaded, cities, connections, viewMode, selectedCity, themeTick, zoomTick])

  // 视角自适应：首次加载、切换车辆/时间范围或清除城市筛选时重算视野
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map || !loaded) return

    const clearedCity = prevSelectedCityRef.current !== null && selectedCity === null
    prevSelectedCityRef.current = selectedCity

    const validCities = cities.filter(
      (c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude)
    )
    if (validCities.length === 0) return

    if (selectedCity == null && (lastFitKeyRef.current !== fitKey || clearedCity)) {
      lastFitKeyRef.current = fitKey
      if (validCities.length === 1) {
        map.setView([validCities[0].latitude, validCities[0].longitude], 10, { animate: false })
      } else {
        const bounds = L.latLngBounds(
          validCities.map((c) => [c.latitude, c.longitude] as [number, number])
        )
        map.fitBounds(bounds, {
          paddingTopLeft: [36, 90],
          paddingBottomRight: [36, 260],
          maxZoom: 11,
          animate: false,
        })
      }
    }
  }, [mapReady, loaded, fitKey, selectedCity, positions.length, cities])

  // 选中城市时平滑聚焦
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map || !selectedCity) return
    const target = cities.find((c) => c.city === selectedCity)
    if (!target || !Number.isFinite(target.latitude) || !Number.isFinite(target.longitude)) return
    map.flyTo([target.latitude, target.longitude], 9, { duration: 0.35 })
  }, [mapReady, selectedCity, cities])

  return (
    <div
      className={`relative isolate z-0 h-full w-full ${
        isDarkTheme ? 'md-osm-dark' : 'md-osm-light'
      }`}
    >
      <div ref={containerRef} className="h-full w-full" style={{ background: 'var(--canvas-bg)' }} />
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0"
        style={{ zIndex: 450 }}
      />
    </div>
  )
}
