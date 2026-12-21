'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ensureAmapPlugin, loadAmap, mapStyle } from '@/lib/amap-client'
import { wgs84ToGcj02 } from '@/lib/coordinate-transform'
import { usePreferences } from '@/components/PreferencesProvider'
import {
  computeGeoArcControlPoint,
  computeScreenArcControlPoint,
  computeVisibleCityLabels,
  createCityPinElement,
  createHeatCityDotElement,
  findHubCity,
  isDarkThemeActive,
} from './shared'
import type { FootprintMapCanvasProps } from './types'

declare global {
  interface Window {
    AMap: any
    _AMapSecurityConfig: any
  }
}

export default function AmapCanvas({
  positions,
  cities,
  focusCities,
  connections = [],
  viewMode,
  selectedCity,
  onSelectCity,
  loaded = false,
  fitKey = '',
}: FootprintMapCanvasProps) {
  const { t } = usePreferences()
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
  const [loadFailed, setLoadFailed] = useState(false)
  const [themeTick, setThemeTick] = useState(0)
  const [zoomTick, setZoomTick] = useState(0)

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

  useEffect(() => {
    let cancelled = false
    const onThemeChange = () => {
      if (mapInstance.current) {
        mapInstance.current.setMapStyle(mapStyle())
      }
      setThemeTick((tick) => tick + 1)
    }
    window.addEventListener('matedrive-theme-change', onThemeChange)

    const onViewportChange = () => {
      setZoomTick((tick) => tick + 1)
    }

    loadAmap()
      .then(() => {
        if (cancelled || !mapRef.current || mapInstance.current) return
        const createdMap = new window.AMap.Map(mapRef.current, {
          zoom: 5,
          center: [106.23, 38.48],
          mapStyle: mapStyle(),
          zoomEnable: true,
          dragEnable: true,
        })
        createdMap.on('zoomend', onViewportChange)
        createdMap.on('moveend', onViewportChange)
        mapInstance.current = createdMap
        setLoadFailed(false)
        setMapReady(true)
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true)
      })

    return () => {
      cancelled = true
      window.removeEventListener('matedrive-theme-change', onThemeChange)
      if (mapInstance.current) {
        mapInstance.current.off('zoomend', onViewportChange)
        mapInstance.current.off('moveend', onViewportChange)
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

  useEffect(() => {
    const map = mapInstance.current
    if (!mapReady || !map || !window.AMap) return

    destroyFlyLayer(map)
    if (!loaded || viewMode !== 'cities' || !window.AMap.CustomLayer) return

    const validCities = cities.filter(
      (c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude)
    )
    const cityByName = new Map(validCities.map((c) => [c.city, c]))
    const originCity = selectedCity ? (cityByName.get(selectedCity) ?? null) : null
    const isFocused = Boolean(originCity)

    // 选中城市时：只保留真实以该城市为起点或终点的跨城飞线；
    // 全局默认态：展示最多前 80 条真实直连跨城飞线（每对城市仅 1 条，按真实主方向流动）
    const arcPairs = originCity
      ? connections
          .filter((conn) => conn.from === originCity.city || conn.to === originCity.city)
          .map((conn) => {
            const peerName = conn.from === originCity.city ? conn.to : conn.from
            const peer = cityByName.get(peerName)
            if (!peer || peer.city === originCity.city) return null
            return { fromCity: originCity, toCity: peer }
          })
          .filter((item): item is NonNullable<typeof item> => item !== null)
      : connections
          .map((conn) => {
            const fromCity = cityByName.get(conn.from)
            const toCity = cityByName.get(conn.to)
            if (!fromCity || !toCity || fromCity.city === toCity.city) return null
            return { fromCity, toCity }
          })
          .filter((item): item is NonNullable<typeof item> => item !== null)
          .slice(0, 80)

    if (arcPairs.length === 0) return

    const arcItems = arcPairs.map(({ fromCity, toCity }) => {
      const fromCoord = wgs84ToGcj02(fromCity.latitude, fromCity.longitude)
      const toCoord = wgs84ToGcj02(toCity.latitude, toCity.longitude)
      return {
        fromLngLat: new window.AMap.LngLat(fromCoord[0], fromCoord[1]),
        toLngLat: new window.AMap.LngLat(toCoord[0], toCoord[1]),
      }
    })

    const canvas = document.createElement('canvas')
    canvas.style.pointerEvents = 'none'
    const customLayer = new window.AMap.CustomLayer(canvas, {
      zooms: [3, 20],
      zIndex: 75,
      alwaysRender: false,
    })

    const isDark = isDarkThemeActive()
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let dashPhase = 0
    let lastTs = performance.now()

    const drawFrame = () => {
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

      // 干净利落的真实跨城飞线：全局默认态极淡克制，选中城市时高对比度聚焦
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      const outlineColor = isFocused
        ? isDark
          ? 'rgba(17, 19, 24, 0.9)'
          : 'rgba(255, 255, 255, 0.95)'
        : isDark
          ? 'rgba(17, 19, 24, 0.78)'
          : 'rgba(255, 255, 255, 0.86)'
      const lineColor = isFocused
        ? isDark
          ? '#60A5FA'
          : '#1D4ED8'
        : isDark
          ? 'rgba(96, 165, 250, 0.72)'
          : 'rgba(37, 99, 235, 0.72)'
      const outlineWidth = isFocused ? 4.4 : 3.4
      const lineWidth = isFocused ? 2.4 : 1.8

      for (const item of arcItems) {
        const originPt = map.lngLatToContainer(item.fromLngLat)
        const endPt = map.lngLatToContainer(item.toLngLat)
        if (
          !originPt ||
          !endPt ||
          !Number.isFinite(originPt.x) ||
          !Number.isFinite(originPt.y) ||
          !Number.isFinite(endPt.x) ||
          !Number.isFinite(endPt.y)
        ) {
          continue
        }

        const dist = Math.hypot(endPt.x - originPt.x, endPt.y - originPt.y)
        if (dist < 4) continue

        const [cx, cy] = computeScreenArcControlPoint(originPt.x, originPt.y, endPt.x, endPt.y)

        ctx.beginPath()
        ctx.setLineDash([7, 5])
        ctx.lineDashOffset = -dashPhase
        ctx.moveTo(originPt.x, originPt.y)
        ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
        ctx.strokeStyle = outlineColor
        ctx.lineWidth = outlineWidth
        ctx.stroke()

        ctx.beginPath()
        ctx.setLineDash([7, 5])
        ctx.lineDashOffset = -dashPhase
        ctx.moveTo(originPt.x, originPt.y)
        ctx.quadraticCurveTo(cx, cy, endPt.x, endPt.y)
        ctx.strokeStyle = lineColor
        ctx.lineWidth = lineWidth
        ctx.stroke()
      }

      ctx.restore()
    }

    customLayer.render = () => drawFrame()
    customLayer.setMap(map)
    flyLayerRef.current = customLayer

    const onMapSync = () => drawFrame()
    map.on('mapmove', onMapSync)
    map.on('zoomchange', onMapSync)
    map.on('resize', onMapSync)

    drawFrame()

    if (!reducedMotion) {
      const flowSpeed = isFocused ? 18 : 14
      const tick = (now: number) => {
        const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000))
        lastTs = now
        if (!document.hidden) {
          dashPhase = (dashPhase + dt * flowSpeed) % 12
          drawFrame()
        }
        flyRafRef.current = requestAnimationFrame(tick)
      }
      lastTs = performance.now()
      flyRafRef.current = requestAnimationFrame(tick)
    }

    return () => {
      map.off('mapmove', onMapSync)
      map.off('zoomchange', onMapSync)
      map.off('resize', onMapSync)
      destroyFlyLayer(map)
    }
  }, [mapReady, loaded, cities, connections, viewMode, selectedCity, themeTick, destroyFlyLayer])

  useEffect(() => {
    const map = mapInstance.current
    if (!mapReady || !map || !window.AMap) return

    removeOverlays(map, heatLinesRef)
    if (!loaded || viewMode !== 'heat') return

    const created: any[] = []
    const validCities = cities.filter(
      (c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude)
    )
    const cityByName = new Map(validCities.map((c) => [c.city, c]))
    const activeConnections = connections
      .filter((conn) => !selectedCity || conn.from === selectedCity || conn.to === selectedCity)
      .slice(0, 40)

    if (activeConnections.length > 0 && window.AMap.BezierCurve) {
      const maxLog = Math.max(
        1,
        ...activeConnections.map((c) => Math.log1p(Math.max(1, c.trip_count)))
      )

      for (const conn of activeConnections) {
        const fromCity = cityByName.get(conn.from)
        const toCity = cityByName.get(conn.to)
        if (!fromCity || !toCity || fromCity.city === toCity.city) continue

        const fromCoord = wgs84ToGcj02(fromCity.latitude, fromCity.longitude)
        const toCoord = wgs84ToGcj02(toCity.latitude, toCity.longitude)
        const dist = Math.hypot(toCoord[0] - fromCoord[0], toCoord[1] - fromCoord[1])
        if (dist < 0.01) continue

        const ctrl = computeGeoArcControlPoint(fromCoord, toCoord)
        const freqRatio = Math.log1p(Math.max(1, conn.trip_count)) / maxLog
        const coreOpacity = Number((0.45 + freqRatio * 0.45).toFixed(2))
        const curvePath = [
          [fromCoord[0], fromCoord[1]],
          [ctrl[0], ctrl[1], toCoord[0], toCoord[1]],
        ]

        const isDarkHeat = isDarkThemeActive()
        const outerCurve = new window.AMap.BezierCurve({
          path: curvePath,
          isOutline: false,
          strokeColor: isDarkHeat ? '#111318' : '#FFFFFF',
          strokeWeight: 3.2,
          strokeOpacity: isDarkHeat ? 0.72 : 0.86,
          lineJoin: 'round',
          lineCap: 'round',
          zIndex: 45,
          bubble: true,
        })
        const innerCurve = new window.AMap.BezierCurve({
          path: curvePath,
          isOutline: false,
          strokeColor: freqRatio > 0.55 ? '#D97706' : '#EA580C',
          strokeWeight: 1.6,
          strokeOpacity: Number((0.55 + freqRatio * 0.4).toFixed(2)),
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
  }, [mapReady, loaded, cities, connections, selectedCity, viewMode, removeOverlays])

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

      const heatSourceCities =
        focusCities && focusCities.length > 0 ? focusCities : cities
      const heatPoints: Array<{ lng: number; lat: number; count: number }> = []
      let maxWeight = 1

      for (const city of heatSourceCities) {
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
  }, [mapReady, loaded, viewMode, cities, focusCities])

  useEffect(() => {
    const map = mapInstance.current
    if (!mapReady || !map || !window.AMap || !loaded) return

    removeOverlays(map, markersRef)

    const validCities = cities
      .slice(0, 80)
      .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude))
    const hubCity = findHubCity(validCities)
    const isDark = isDarkThemeActive()

    // 屏幕空间标签防碰撞：按行程权重优先展示，避免近距离城市标签互相堆叠，缩放放大后自动展开
    const gcjCoordMap = new Map<string, [number, number]>()
    for (const city of validCities) {
      gcjCoordMap.set(city.city, wgs84ToGcj02(city.latitude, city.longitude))
    }
    const labelAllowed = computeVisibleCityLabels({
      cities: validCities,
      connections,
      selectedCity,
      hubCityName: hubCity?.city ?? null,
      viewMode,
      zoom: Number(map.getZoom?.() ?? 5),
      project: (city) => {
        const coord = gcjCoordMap.get(city.city)
        if (!coord) return null
        const pt = map.lngLatToContainer(new window.AMap.LngLat(coord[0], coord[1]))
        return pt && Number.isFinite(pt.x) && Number.isFinite(pt.y) ? { x: pt.x, y: pt.y } : null
      },
    })

    const maxVisitCount = Math.max(1, ...validCities.map((c) => Math.max(1, c.visit_count)))
    const created: any[] = []
    for (let i = 0; i < validCities.length; i += 1) {
      const city = validCities[i]
      const [gcjLng, gcjLat] = gcjCoordMap.get(city.city) ?? wgs84ToGcj02(city.latitude, city.longitude)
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
      const marker = new window.AMap.Marker({
        position: [gcjLng, gcjLat],
        content: el,
        anchor: 'center',
        offset: new window.AMap.Pixel(0, 0),
        extData: { city: city.city },
        zIndex: isSel ? 240 : isHub ? 200 : 180 - Math.min(i, 60),
      })
      marker.on('click', () => onSelectCityRef.current(city.city))
      created.push(marker)
    }

    if (created.length > 0) {
      map.add(created)
      markersRef.current = created
    }
  }, [mapReady, loaded, cities, connections, viewMode, selectedCity, themeTick, zoomTick, removeOverlays])

  useEffect(() => {
    const map = mapInstance.current
    if (!mapReady || !map || !loaded) return

    const clearedCity = prevSelectedCityRef.current !== null && selectedCity === null
    prevSelectedCityRef.current = selectedCity

    const targetCities = (
      focusCities && focusCities.length > 0 ? focusCities : cities
    ).filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude))

    if (selectedCity == null && (lastFitKeyRef.current !== fitKey || clearedCity)) {
      if (targetCities.length === 0) return
      lastFitKeyRef.current = fitKey
      if (targetCities.length === 1) {
        const [gcjLng, gcjLat] = wgs84ToGcj02(targetCities[0].latitude, targetCities[0].longitude)
        map.setZoomAndCenter(8.5, [gcjLng, gcjLat], false, 300)
        return
      }
      const focusNameSet = new Set(targetCities.map((c) => c.city))
      const focusMarkers = markersRef.current.filter((m) => {
        const name = m?.getExtData?.()?.city
        return typeof name === 'string' && focusNameSet.has(name)
      })
      const overlaysToFit =
        focusMarkers.length > 0 ? focusMarkers : [...markersRef.current, ...heatLinesRef.current]
      if (overlaysToFit.length > 0) {
        map.setFitView(overlaysToFit, false, [84, 240, 28, 28])
      }
    }
  }, [mapReady, loaded, fitKey, selectedCity, positions.length, cities, focusCities])

  useEffect(() => {
    if (!mapReady || !mapInstance.current || !selectedCity) return
    const target = cities.find((c) => c.city === selectedCity)
    if (!target || !Number.isFinite(target.latitude) || !Number.isFinite(target.longitude)) return
    const [gcjLng, gcjLat] = wgs84ToGcj02(target.latitude, target.longitude)
    mapInstance.current.setZoomAndCenter(9, [gcjLng, gcjLat], false, 300)
  }, [mapReady, selectedCity, cities])

  return (
    <div className="relative h-full w-full">
      <div ref={mapRef} className="h-full w-full" />
      {loadFailed ? (
        <div className="pointer-events-none absolute inset-x-6 top-1/3 text-center text-[12px] ink-muted">
          {t('tripDetail.amapNotConfigured')}
        </div>
      ) : null}
    </div>
  )
}
