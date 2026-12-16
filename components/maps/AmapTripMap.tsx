'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { loadAmap, mapStyle } from '@/lib/amap-client'
import { wgs84ToGcj02 } from '@/lib/coordinate-transform'
import { simplifyTrajectory } from '@/lib/trajectory'
import { usePreferences } from '@/components/PreferencesProvider'
import type { TripMapProps } from './types'

export default function AmapTripMap({ positions }: TripMapProps) {
  const { t } = usePreferences()
  const mapRef = useRef<HTMLDivElement>(null)
  const mapInstance = useRef<any>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  const createMap = useCallback(
    (container: HTMLDivElement) => {
      if (!container || positions.length === 0 || !window.AMap) return null

      const rawPath: [number, number][] = []
      for (const pos of positions) {
        const rawLng = typeof pos.longitude === 'number' ? pos.longitude : parseFloat(pos.longitude)
        const rawLat = typeof pos.latitude === 'number' ? pos.latitude : parseFloat(pos.latitude)
        if (!Number.isFinite(rawLng) || !Number.isFinite(rawLat)) continue
        const [gcjLng, gcjLat] = wgs84ToGcj02(rawLat, rawLng)
        rawPath.push([gcjLng, gcjLat])
      }
      if (rawPath.length === 0) return null

      // 长途行程超过 500 点时启用自适应 Douglas-Peucker 保形简化，兼顾路网贴合与移动端帧率
      const path = simplifyTrajectory(rawPath, 500, ([lng, lat]) => ({ lat, lng }))

      const map = new window.AMap.Map(container, {
        zoom: 13,
        center: path[0],
        mapStyle: mapStyle(),
        zoomEnable: true,
        dragEnable: true,
      })

      const makeDot = (color: string) => {
        const el = document.createElement('div')
        el.style.cssText = `width:12px;height:12px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 1px 6px rgba(0,0,0,0.32);transform:translate(-50%,-50%);`
        return el
      }

      const startMarker = new window.AMap.Marker({
        position: path[0],
        content: makeDot('#10B981'),
        offset: new window.AMap.Pixel(0, 0),
        zIndex: 120,
      })

      const overlays: any[] = [startMarker]
      if (path.length > 1) {
        const endMarker = new window.AMap.Marker({
          position: path[path.length - 1],
          content: makeDot('#EF4444'),
          offset: new window.AMap.Pixel(0, 0),
          zIndex: 120,
        })
        overlays.push(endMarker)
      }

      const polyline = new window.AMap.Polyline({
        path,
        strokeColor: '#3B82F6',
        strokeWeight: 4,
        strokeOpacity: 0.88,
        lineJoin: 'round',
        lineCap: 'round',
      })
      overlays.push(polyline)

      map.add(overlays)
      map.setFitView(overlays, false, [28, 28, 28, 28])

      return map
    },
    [positions]
  )

  useEffect(() => {
    let cancelled = false
    const onThemeChange = () => {
      if (mapInstance.current) {
        mapInstance.current.setMapStyle(mapStyle())
      }
    }
    window.addEventListener('matedrive-theme-change', onThemeChange)

    loadAmap()
      .then(() => {
        if (cancelled || !mapRef.current) return
        setLoadFailed(false)
        mapInstance.current = createMap(mapRef.current)
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true)
      })

    return () => {
      cancelled = true
      window.removeEventListener('matedrive-theme-change', onThemeChange)
      if (mapInstance.current) {
        mapInstance.current.destroy()
        mapInstance.current = null
      }
    }
  }, [createMap])

  if (positions.length === 0) {
    return (
      <div
        className="flex h-full items-center justify-center text-[12px] ink-muted"
        style={{ background: 'var(--surface-tint)' }}
      >
        {t('tripDetail.noPositions')}
      </div>
    )
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={mapRef} className="h-full w-full overflow-hidden" />
      {loadFailed ? (
        <div
          className="absolute inset-0 flex items-center justify-center px-6 text-center text-[12px] ink-muted"
          style={{ background: 'var(--surface-tint)' }}
        >
          {t('tripDetail.amapNotConfigured')}
        </div>
      ) : null}
    </div>
  )
}
