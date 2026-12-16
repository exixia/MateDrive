'use client'

import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { usePreferences } from '@/components/PreferencesProvider'
import { simplifyTrajectory } from '@/lib/trajectory'
import { isDarkThemeActive, OSM_ATTRIBUTION, OSM_TILE_URL } from './shared'
import type { TripMapProps } from './types'

export default function LeafletTripMap({ positions }: TripMapProps) {
  const { t } = usePreferences()
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const [isDarkTheme, setIsDarkTheme] = useState(() => isDarkThemeActive())

  useEffect(() => {
    const el = containerRef.current
    if (!el || positions.length === 0) return

    const rawLatLngs: [number, number][] = []
    for (const pos of positions) {
      const rawLng = typeof pos.longitude === 'number' ? pos.longitude : parseFloat(pos.longitude)
      const rawLat = typeof pos.latitude === 'number' ? pos.latitude : parseFloat(pos.latitude)
      if (!Number.isFinite(rawLng) || !Number.isFinite(rawLat)) continue
      rawLatLngs.push([rawLat, rawLng])
    }
    if (rawLatLngs.length === 0) return

    // 长途行程超过 500 点时启用自适应 Douglas-Peucker 保形简化，确保手机端缩放拖动流畅不掉帧
    const latLngs = simplifyTrajectory(rawLatLngs, 500, ([lat, lng]) => ({ lat, lng }))

    const map = L.map(el, {
      center: latLngs[0],
      zoom: 13,
      zoomControl: false,
      attributionControl: true,
    })
    map.attributionControl.setPrefix(false)

    L.tileLayer(OSM_TILE_URL, {
      maxZoom: 19,
      attribution: OSM_ATTRIBUTION,
    }).addTo(map)

    const makeDotIcon = (color: string) =>
      L.divIcon({
        className: 'md-leaflet-pin',
        html: `<div style="width:12px;height:12px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 1px 6px rgba(0,0,0,0.32);transform:translate(-50%,-50%);"></div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      })

    L.polyline(latLngs, {
      color: '#3B82F6',
      weight: 4,
      opacity: 0.88,
      lineJoin: 'round',
      lineCap: 'round',
    }).addTo(map)

    L.marker(latLngs[0], { icon: makeDotIcon('#10B981'), zIndexOffset: 500 }).addTo(map)
    if (latLngs.length > 1) {
      L.marker(latLngs[latLngs.length - 1], { icon: makeDotIcon('#EF4444'), zIndexOffset: 500 }).addTo(map)
    }

    if (latLngs.length === 1) {
      map.setView(latLngs[0], 14, { animate: false })
    } else {
      map.fitBounds(L.latLngBounds(latLngs), { padding: [28, 28], animate: false })
    }

    mapRef.current = map

    const onThemeChange = () => {
      setIsDarkTheme(isDarkThemeActive())
    }
    window.addEventListener('matedrive-theme-change', onThemeChange)

    return () => {
      window.removeEventListener('matedrive-theme-change', onThemeChange)
      map.remove()
      mapRef.current = null
    }
  }, [positions])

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
    <div
      ref={containerRef}
      className={`isolate z-0 h-full w-full overflow-hidden ${
        isDarkTheme ? 'md-osm-dark' : 'md-osm-light'
      }`}
      style={{ background: 'var(--canvas-bg)' }}
    />
  )
}
