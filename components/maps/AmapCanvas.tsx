'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ensureAmapPlugin, loadAmap, mapStyle } from '@/lib/amap-client'
import { wgs84ToGcj02 } from '@/lib/coordinate-transform'
import { usePreferences } from '@/components/PreferencesProvider'
import {
  computeGeoArcControlPoint,
  computeScreenArcControlPoint,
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
    const hubCity = findHubCity(validCities)
    if (!hubCity) return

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

    const isDark = isDarkThemeActive()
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

      if (targetItems.length > 0) {
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'

        for (const item of targetItems) {
          const endPt = map.lngLatToContainer(item.lngLat)
          if (!endPt || !Number.isFinite(endPt.x) || !Number.isFinite(endPt.y)) continue

          const dist = Math.hypot(endPt.x - hubPt.x, endPt.y - hubPt.y)
          if (dist < 4) continue

          const [cx, cy] = computeScreenArcControlPoint(hubPt.x, hubPt.y, endPt.x, endPt.y)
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

  useEffect(() => {
    const map = mapInstance.current
    if (!mapReady || !map || !window.AMap) return

    removeOverlays(map, heatLinesRef)
    if (!loaded || viewMode !== 'heat') return

    const created: any[] = []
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

  useEffect(() => {
    const map = mapInstance.current
    if (!mapReady || !map || !window.AMap || !loaded) return

    removeOverlays(map, markersRef)

    const validCities = cities
      .slice(0, 80)
      .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude))
    const hubCity = findHubCity(validCities)
    const isDark = isDarkThemeActive()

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

  useEffect(() => {
    if (!mapReady || !mapInstance.current || !selectedCity) return
    const target = cities.find((c) => c.city === selectedCity)
    if (!target || !Number.isFinite(target.latitude) || !Number.isFinite(target.longitude)) return
    const [gcjLng, gcjLat] = wgs84ToGcj02(target.latitude, target.longitude)
    mapInstance.current.setZoomAndCenter(10, [gcjLng, gcjLat], false, 300)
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
