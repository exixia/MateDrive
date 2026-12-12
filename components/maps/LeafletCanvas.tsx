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

  // 自定义 Canvas 叠加层：1:1 复刻「城市足迹流动飞线 + 枢纽呼吸光环」与「轨迹热力光晕 + 琥珀橙发光走廊」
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
    const hubCity = findHubCity(validCities)
    if (!hubCity) {
      clearCanvas()
      return
    }

    const isDark = isDarkThemeActive()
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const flyTargets = validCities.slice(0, 30).filter((c) => c.city !== hubCity.city)
    if (
      selectedCity &&
      selectedCity !== hubCity.city &&
      !flyTargets.some((c) => c.city === selectedCity)
    ) {
      const extra = validCities.find((c) => c.city === selectedCity)
      if (extra) flyTargets.push(extra)
    }

    const topCorridors = validCities.slice(0, 26).filter((c) => c.city !== hubCity.city)
    const maxCorridorLog = Math.max(
      1,
      ...topCorridors.map((c) => Math.log1p(Math.max(1, c.visit_count)))
    )
    const maxHeatLog = Math.max(
      1,
      ...validCities.map((c) => Math.log1p(Math.max(1, c.visit_count)))
    )

    const hasSelection = Boolean(selectedCity)
    const hubSelected = selectedCity === hubCity.city
    let dashPhase = 0
    let startTs = performance.now()
    let lastTs = startTs

    const drawFrame = (now: number) => {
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

      const hubPt = map.latLngToContainerPoint([hubCity.latitude, hubCity.longitude])

      if (viewMode === 'cities') {
        if (Number.isFinite(hubPt.x) && Number.isFinite(hubPt.y)) {
          const elapsedSec = (now - startTs) / 1000
          const pulse = reducedMotion ? 0.45 : 0.5 + 0.5 * Math.sin(elapsedSec * 2.2)

          // 1. 中心枢纽呼吸光环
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

          // 2. 流动二次贝塞尔飞线
          if (flyTargets.length > 0) {
            ctx.lineCap = 'round'
            ctx.lineJoin = 'round'

            for (const target of flyTargets) {
              const endPt = map.latLngToContainerPoint([target.latitude, target.longitude])
              if (!Number.isFinite(endPt.x) || !Number.isFinite(endPt.y)) continue
              const dist = Math.hypot(endPt.x - hubPt.x, endPt.y - hubPt.y)
              if (dist < 4) continue

              const [cx, cy] = computeScreenArcControlPoint(hubPt.x, hubPt.y, endPt.x, endPt.y)
              const isHighlighted = selectedCity === target.city
              let strokeColor: string
              let haloColor: string
              let lineWidth = isDark ? 1.85 : 2.0
              let haloWidth = lineWidth + 2.4

              if (hasSelection) {
                if (isHighlighted) {
                  strokeColor = isDark ? 'rgba(56, 189, 248, 0.96)' : 'rgba(3, 105, 161, 0.96)'
                  haloColor = isDark ? 'rgba(56, 189, 248, 0.34)' : 'rgba(255, 255, 255, 0.88)'
                  lineWidth = 2.6
                  haloWidth = 5.6
                } else if (hubSelected) {
                  strokeColor = isDark ? 'rgba(56, 189, 248, 0.78)' : 'rgba(2, 132, 199, 0.82)'
                  haloColor = isDark ? 'rgba(56, 189, 248, 0.24)' : 'rgba(255, 255, 255, 0.78)'
                  lineWidth = 2.1
                  haloWidth = 4.6
                } else {
                  strokeColor = isDark ? 'rgba(56, 189, 248, 0.22)' : 'rgba(2, 132, 199, 0.24)'
                  haloColor = isDark ? 'rgba(15, 23, 42, 0.2)' : 'rgba(255, 255, 255, 0.36)'
                  lineWidth = 1.2
                  haloWidth = 2.8
                }
              } else {
                strokeColor = isDark ? 'rgba(56, 189, 248, 0.72)' : 'rgba(2, 132, 199, 0.78)'
                haloColor = isDark ? 'rgba(56, 189, 248, 0.22)' : 'rgba(255, 255, 255, 0.74)'
              }

              // 底层柔光/白衬托举线，避免在 OpenStreetMap 密集彩色路网上被底图吞没
              ctx.lineCap = 'round'
              ctx.beginPath()
              ctx.setLineDash([])
              ctx.moveTo(hubPt.x, hubPt.y)
              ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
              ctx.strokeStyle = haloColor
              ctx.lineWidth = haloWidth
              ctx.stroke()

              ctx.beginPath()
              ctx.setLineDash([7, 5])
              ctx.lineDashOffset = -dashPhase
              ctx.moveTo(hubPt.x, hubPt.y)
              ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
              ctx.strokeStyle = strokeColor
              ctx.lineWidth = lineWidth
              ctx.stroke()
            }
          }
        }
      } else {
        // 「轨迹热力」模式：1. 跨城双层发光琥珀橙走廊线 + 2. 城市对数热力光晕
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.setLineDash([])

        if (Number.isFinite(hubPt.x) && Number.isFinite(hubPt.y) && topCorridors.length > 0) {
          for (const target of topCorridors) {
            const endPt = map.latLngToContainerPoint([target.latitude, target.longitude])
            if (!Number.isFinite(endPt.x) || !Number.isFinite(endPt.y)) continue
            const dist = Math.hypot(endPt.x - hubPt.x, endPt.y - hubPt.y)
            if (dist < 4) continue

            const [cx, cy] = computeScreenArcControlPoint(hubPt.x, hubPt.y, endPt.x, endPt.y)
            const freqRatio = Math.log1p(Math.max(1, target.visit_count)) / maxCorridorLog
            const coreOpacity = Number((0.45 + freqRatio * 0.45).toFixed(2))

            ctx.beginPath()
            ctx.moveTo(hubPt.x, hubPt.y)
            ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
            ctx.strokeStyle = 'rgba(14, 165, 233, 0.25)'
            ctx.lineWidth = 6
            ctx.stroke()

            ctx.beginPath()
            ctx.moveTo(hubPt.x, hubPt.y)
            ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
            ctx.strokeStyle =
              freqRatio > 0.55
                ? `rgba(245, 158, 11, ${coreOpacity})`
                : `rgba(251, 146, 60, ${coreOpacity})`
            ctx.lineWidth = 2.5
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

    const onSync = () => drawFrame(performance.now())
    map.on('move', onSync)
    map.on('zoom', onSync)
    map.on('zoomend', onSync)
    map.on('moveend', onSync)
    map.on('resize', onSync)
    map.on('viewreset', onSync)

    drawFrame(performance.now())

    if (viewMode === 'cities' && !reducedMotion) {
      const tick = (now: number) => {
        const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000))
        lastTs = now
        if (!document.hidden) {
          dashPhase = (dashPhase + dt * 18) % 10
          drawFrame(now)
        }
        rafRef.current = requestAnimationFrame(tick)
      }
      startTs = performance.now()
      lastTs = startTs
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
  }, [mapReady, loaded, cities, viewMode, selectedCity, themeTick])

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

    // 屏幕空间标签防碰撞：优先保证选中城市与枢纽城市标签显示，邻近重叠城市自动隐藏文字仅留圆点，缩放放大后自动展开
    const maxLabels = viewMode === 'heat' ? 10 : 14
    const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = []
    const labelAllowed = new Set<string>()
    const priorityOrder = [...validCities].sort((a, b) => {
      const pa = a.city === selectedCity ? 2 : a.city === hubCity?.city ? 1 : 0
      const pb = b.city === selectedCity ? 2 : b.city === hubCity?.city ? 1 : 0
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

    for (let i = 0; i < validCities.length; i += 1) {
      const city = validCities[i]
      const isSel = selectedCity === city.city
      const isHub = hubCity?.city === city.city
      const showLabel = labelAllowed.has(city.city)
      const el =
        viewMode === 'heat'
          ? createHeatCityDotElement(city.city, i, isSel, isHub, showLabel)
          : createCityPinElement(city.city, i, isSel, isDark, isHub, showLabel)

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
  }, [mapReady, loaded, cities, viewMode, selectedCity, themeTick, zoomTick])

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
    map.flyTo([target.latitude, target.longitude], 10, { duration: 0.35 })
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
