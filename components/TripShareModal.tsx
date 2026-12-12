'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePreferences } from '@/components/PreferencesProvider'
import { withBasePath } from '@/lib/base-path'
import { wgs84ToGcj02 } from '@/lib/coordinate-transform'
import type { Position, Trip } from '@/lib/database'
import { formatDuration } from '@/lib/utils'

interface TripShareModalProps {
  open: boolean
  onClose: () => void
  tripId: number
  trip: Trip
  positions: Position[]
  distanceDisplay: string
  efficiencyDisplay: string
  startSoc: number | null
  endSoc: number | null
  startDay: string
  startClock: string
  endTimeText: string
}

type AddressPrivacyMode = 'city' | 'hidden' | 'full'

interface GeoPoint {
  lat: number
  lng: number
}

const CARD_W = 360
const CARD_H = 468
const SCALE = 3 // 3x Retina (1080 × 1404)

function extractGeoPoints(positions: Position[], trip: Trip): GeoPoint[] {
  const pts: GeoPoint[] = []
  for (const p of positions) {
    const lat = Number(p.latitude)
    const lng = Number(p.longitude)
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      pts.push({ lat, lng })
    }
  }
  if (pts.length === 0) {
    const sLat = Number(trip.start_latitude)
    const sLng = Number(trip.start_longitude)
    const eLat = Number(trip.end_latitude)
    const eLng = Number(trip.end_longitude)
    if (Number.isFinite(sLat) && Number.isFinite(sLng)) pts.push({ lat: sLat, lng: sLng })
    if (Number.isFinite(eLat) && Number.isFinite(eLng)) pts.push({ lat: eLat, lng: eLng })
  }
  return pts
}

function latToMercatorY(lat: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat))
  const rad = (clamped * Math.PI) / 180
  return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2
}

function lngToMercatorX(lng: number): number {
  return (lng + 180) / 360
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) {
      lo = mid
    } else {
      hi = mid - 1
    }
  }
  return `${text.slice(0, Math.max(1, lo))}…`
}

function desensitizeCityLabel(
  city: string | null | undefined,
  rawAddress: string | null | undefined,
  fallback: string
): string {
  const trimmedCity = city?.trim()
  if (trimmedCity) return trimmedCity
  if (rawAddress) {
    // 若缺少 addresses.city，尝试从完整地址中只截取省/市/区县级前缀，剥离具体路名/小区/门牌
    const match = rawAddress.match(/([^\s,，]{2,8}(?:市|区|县|州|盟|旗|District|City))/)
    if (match?.[1]) return match[1]
  }
  return fallback
}

function loadCorsImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const timer = setTimeout(() => resolve(null), 4000)
    img.onload = () => {
      clearTimeout(timer)
      resolve(img)
    }
    img.onerror = () => {
      clearTimeout(timer)
      resolve(null)
    }
    img.src = url
  })
}

async function drawMapBasemap(
  ctx: CanvasRenderingContext2D,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  centerX: number,
  centerY: number,
  zoom: number,
  provider: 'amap' | 'osm',
  isDark: boolean
): Promise<boolean> {
  const tileSize = 256
  const worldSize = tileSize * Math.pow(2, zoom)
  const centerPxX = centerX * worldSize
  const centerPxY = centerY * worldSize
  const topLeftPxX = centerPxX - boxW / 2
  const topLeftPxY = centerPxY - boxH / 2

  const minTileX = Math.floor(topLeftPxX / tileSize)
  const maxTileX = Math.floor((topLeftPxX + boxW) / tileSize)
  const minTileY = Math.floor(topLeftPxY / tileSize)
  const maxTileY = Math.floor((topLeftPxY + boxH) / tileSize)
  const maxIndex = Math.pow(2, zoom)

  const jobs: Array<{ tx: number; ty: number; drawX: number; drawY: number; url: string }> = []

  for (let tx = minTileX; tx <= maxTileX; tx += 1) {
    for (let ty = minTileY; ty <= maxTileY; ty += 1) {
      if (ty < 0 || ty >= maxIndex) continue
      const wrappedX = ((tx % maxIndex) + maxIndex) % maxIndex
      const url = withBasePath(
        `/api/map-tile?provider=${provider}&z=${zoom}&x=${wrappedX}&y=${ty}`
      )
      jobs.push({
        tx,
        ty,
        drawX: boxX + tx * tileSize - topLeftPxX,
        drawY: boxY + ty * tileSize - topLeftPxY,
        url,
      })
    }
  }

  // 安全上限：避免极端情况拉取过多瓦片
  if (jobs.length === 0 || jobs.length > 16) return false

  const images = await Promise.all(jobs.map((job) => loadCorsImage(job.url)))
  let drewAny = false
  ctx.save()
  if (isDark) {
    ctx.filter = 'invert(1) hue-rotate(180deg) brightness(0.9) contrast(0.92) saturate(0.75)'
  }
  images.forEach((img, idx) => {
    if (!img) return
    const job = jobs[idx]
    ctx.drawImage(img, job.drawX, job.drawY, tileSize, tileSize)
    drewAny = true
  })
  ctx.restore()
  return drewAny
}

export default function TripShareModal({
  open,
  onClose,
  tripId,
  trip,
  positions,
  distanceDisplay,
  efficiencyDisplay,
  startSoc,
  endSoc,
  startDay,
  startClock,
  endTimeText,
}: TripShareModalProps) {
  const { t, units } = usePreferences()
  const tileProvider: 'amap' | 'osm' = units.mapProvider === 'amap' ? 'amap' : 'osm'
  const [hideBasemap, setHideBasemap] = useState(true)
  const [addressPrivacy, setAddressPrivacy] = useState<AddressPrivacyMode>('city')
  const [hideDateTime, setHideDateTime] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string>('')
  const [rendering, setRendering] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [feedback, setFeedback] = useState('')
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const geoPoints = useMemo(() => extractGeoPoints(positions, trip), [positions, trip])
  const durationText = formatDuration(trip.duration_min)
  const socText =
    startSoc != null && endSoc != null
      ? `${Math.round(startSoc)}% → ${Math.round(endSoc)}%`
      : '—'

  const canNativeShare =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  useEffect(() => {
    if (!open) return
    let cancelled = false

    async function renderCard() {
      setRendering(true)
      const canvas = document.createElement('canvas')
      canvas.width = CARD_W * SCALE
      canvas.height = CARD_H * SCALE
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      ctx.scale(SCALE, SCALE)

      const isDark = document.documentElement.classList.contains('dark')
      const bg = isDark ? '#111318' : '#F7F8FA'
      const mapBg = isDark ? '#181B22' : '#ECEFF4'
      const inkPrimary = isDark ? '#F5F6F8' : '#111318'
      const inkSecondary = isDark ? '#A6AEBC' : '#586070'
      const inkMuted = isDark ? '#707887' : '#8A93A2'
      const hairline = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(17,19,24,0.08)'
      const routeColor = isDark ? '#60A5FA' : '#2563EB'
      const routeGlow = isDark ? 'rgba(96,165,250,0.28)' : 'rgba(37,99,235,0.22)'
      const fontSans =
        '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", sans-serif'

      // 卡片纯色画布背景
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, CARD_W, CARD_H)

      // 1. 轨迹图区域
      const mapX = 20
      const mapY = 20
      const mapW = CARD_W - 40
      const mapH = 204
      const mapRadius = 18

      ctx.save()
      drawRoundedRect(ctx, mapX, mapY, mapW, mapH, mapRadius)
      ctx.clip()

      ctx.fillStyle = mapBg
      ctx.fillRect(mapX, mapY, mapW, mapH)

      if (geoPoints.length >= 2) {
        // 跟随用户所选地图引擎：使用高德底图时转换至 GCJ-02 坐标系，保证轨迹与路网 0 漂移贴合
        const projectedGeo =
          !hideBasemap && tileProvider === 'amap'
            ? geoPoints.map((p) => {
                const [gcjLng, gcjLat] = wgs84ToGcj02(p.lat, p.lng)
                return { lat: gcjLat, lng: gcjLng }
              })
            : geoPoints

        const mercPts = projectedGeo.map((p) => ({
          x: lngToMercatorX(p.lng),
          y: latToMercatorY(p.lat),
        }))
        const minX = Math.min(...mercPts.map((p) => p.x))
        const maxX = Math.max(...mercPts.map((p) => p.x))
        const minY = Math.min(...mercPts.map((p) => p.y))
        const maxY = Math.max(...mercPts.map((p) => p.y))
        const centerX = (minX + maxX) / 2
        const centerY = (minY + maxY) / 2
        const spanX = Math.max(maxX - minX, 1e-6)
        const spanY = Math.max(maxY - minY, 1e-6)

        const padX = 32
        const padY = 28
        const innerW = mapW - padX * 2
        const innerH = mapH - padY * 2

        let projectPoint: (pt: { x: number; y: number }) => { px: number; py: number }

        if (!hideBasemap) {
          // 按轨迹包围盒选择最佳整数缩放层级，通过同源瓦片代理渲染所选地图（高德 / OpenStreetMap）
          const rawZoomX = Math.log2(innerW / (spanX * 256))
          const rawZoomY = Math.log2(innerH / (spanY * 256))
          const zoom = Math.max(3, Math.min(16, Math.floor(Math.min(rawZoomX, rawZoomY))))
          const worldSize = 256 * Math.pow(2, zoom)

          await drawMapBasemap(
            ctx,
            mapX,
            mapY,
            mapW,
            mapH,
            centerX,
            centerY,
            zoom,
            tileProvider,
            isDark
          )
          if (cancelled) return

          // 轻微边缘柔光，让底图与极简画廊风融合
          ctx.fillStyle = isDark ? 'rgba(17,19,24,0.16)' : 'rgba(247,248,250,0.12)'
          ctx.fillRect(mapX, mapY, mapW, mapH)

          projectPoint = (pt) => ({
            px: mapX + mapW / 2 + (pt.x - centerX) * worldSize,
            py: mapY + mapH / 2 + (pt.y - centerY) * worldSize,
          })
        } else {
          const scale = Math.min(innerW / spanX, innerH / spanY)
          projectPoint = (pt) => ({
            px: mapX + mapW / 2 + (pt.x - centerX) * scale,
            py: mapY + mapH / 2 + (pt.y - centerY) * scale,
          })
        }

        const screenPts = mercPts.map(projectPoint)

        // 轨迹外层柔和光晕
        ctx.beginPath()
        screenPts.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.px, p.py)
          else ctx.lineTo(p.px, p.py)
        })
        ctx.strokeStyle = routeGlow
        ctx.lineWidth = 8
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.stroke()

        // 轨迹主线
        ctx.beginPath()
        screenPts.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.px, p.py)
          else ctx.lineTo(p.px, p.py)
        })
        ctx.strokeStyle = routeColor
        ctx.lineWidth = 3
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.stroke()

        // 起点绿点 + 终点红点
        const first = screenPts[0]
        const last = screenPts[screenPts.length - 1]
        const drawPin = (x: number, y: number, color: string) => {
          ctx.beginPath()
          ctx.arc(x, y, 5.5, 0, Math.PI * 2)
          ctx.fillStyle = isDark ? '#111318' : '#FFFFFF'
          ctx.fill()
          ctx.beginPath()
          ctx.arc(x, y, 3.8, 0, Math.PI * 2)
          ctx.fillStyle = color
          ctx.fill()
        }
        drawPin(first.px, first.py, '#22C55E')
        drawPin(last.px, last.py, '#EF4444')
      }

      ctx.restore()

      // 2. 起止地点 & 时间行
      let cursorY = mapY + mapH + 26
      const contentX = 24
      const contentW = CARD_W - 48

      if (addressPrivacy !== 'hidden') {
        const startLabel =
          addressPrivacy === 'full'
            ? trip.start_address || t('common.origin')
            : desensitizeCityLabel(trip.start_city, trip.start_address, t('tripShare.cityOrigin'))
        const endLabel =
          addressPrivacy === 'full'
            ? trip.end_address || t('common.destination')
            : desensitizeCityLabel(trip.end_city, trip.end_address, t('tripShare.cityDestination'))

        ctx.font = `600 16px ${fontSans}`
        ctx.fillStyle = inkPrimary
        const halfW = (contentW - 26) / 2
        const cleanStart = truncateText(ctx, startLabel, halfW)
        const cleanEnd = truncateText(ctx, endLabel, halfW)

        // 起点
        ctx.beginPath()
        ctx.arc(contentX + 4, cursorY - 5, 3.2, 0, Math.PI * 2)
        ctx.fillStyle = '#22C55E'
        ctx.fill()

        ctx.fillStyle = inkPrimary
        ctx.textAlign = 'left'
        ctx.fillText(cleanStart, contentX + 13, cursorY)

        // 中间箭头
        const arrowX = contentX + 13 + ctx.measureText(cleanStart).width + 10
        ctx.fillStyle = inkMuted
        ctx.fillText('→', Math.min(arrowX, contentX + contentW / 2 - 4), cursorY)

        // 终点
        const endTextStart = Math.min(arrowX, contentX + contentW / 2 - 4) + 18
        ctx.fillStyle = inkPrimary
        ctx.fillText(
          truncateText(ctx, cleanEnd, contentX + contentW - endTextStart),
          endTextStart,
          cursorY
        )

        cursorY += 20
      } else {
        ctx.font = `600 16px ${fontSans}`
        ctx.fillStyle = inkPrimary
        ctx.textAlign = 'left'
        ctx.fillText(t('tripShare.privateTitle'), contentX, cursorY)
        cursorY += 20
      }

      // 日期时间行（开启隐私隐藏时仅展示行驶时长）
      ctx.font = `400 12.5px ${fontSans}`
      ctx.fillStyle = inkMuted
      ctx.textAlign = 'left'
      const timeLine = hideDateTime
        ? t('tripShare.durationOnly', { duration: durationText })
        : `${startDay} · ${startClock} – ${endTimeText}`
      ctx.fillText(truncateText(ctx, timeLine, contentW), contentX, cursorY)

      // 细分割线
      cursorY += 18
      ctx.strokeStyle = hairline
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(contentX, cursorY)
      ctx.lineTo(contentX + contentW, cursorY)
      ctx.stroke()

      // 3. 四项核心指标（2x2 极简网格）
      const metrics: Array<{ label: string; value: string }> = [
        { label: t('tripDetail.distance'), value: distanceDisplay },
        { label: t('tripDetail.duration'), value: durationText },
        { label: t('tripDetail.avgEfficiency'), value: efficiencyDisplay },
        { label: t('tripShare.socLabel'), value: socText },
      ]

      const gridTop = cursorY + 22
      const colW = contentW / 2
      metrics.forEach((metric, idx) => {
        const col = idx % 2
        const row = Math.floor(idx / 2)
        const mx = contentX + col * colW
        const my = gridTop + row * 54

        ctx.font = `400 12px ${fontSans}`
        ctx.fillStyle = inkMuted
        ctx.textAlign = 'left'
        ctx.fillText(metric.label, mx, my)

        ctx.font = `600 19px ${fontSans}`
        ctx.fillStyle = inkPrimary
        ctx.fillText(truncateText(ctx, metric.value, colW - 10), mx, my + 24)
      })

      // 4. 底部极简水印
      const footerY = CARD_H - 22
      ctx.strokeStyle = hairline
      ctx.beginPath()
      ctx.moveTo(contentX, footerY - 18)
      ctx.lineTo(contentX + contentW, footerY - 18)
      ctx.stroke()

      ctx.font = `600 12px ${fontSans}`
      ctx.fillStyle = inkSecondary
      ctx.textAlign = 'left'
      ctx.fillText('MateDrive', contentX, footerY)

      ctx.font = `400 11.5px ${fontSans}`
      ctx.fillStyle = inkMuted
      ctx.textAlign = 'right'
      ctx.fillText(t('tripShare.watermarkTag'), contentX + contentW, footerY)

      if (cancelled) return
      canvasRef.current = canvas
      try {
        setPreviewUrl(canvas.toDataURL('image/png'))
      } catch {
        setPreviewUrl('')
      }
      setRendering(false)
    }

    void renderCard()
    return () => {
      cancelled = true
    }
  }, [
    open,
    hideBasemap,
    tileProvider,
    addressPrivacy,
    hideDateTime,
    geoPoints,
    trip,
    distanceDisplay,
    durationText,
    efficiencyDisplay,
    socText,
    startDay,
    startClock,
    endTimeText,
    t,
  ])

  async function canvasToBlob(): Promise<Blob | null> {
    const canvas = canvasRef.current
    if (!canvas) return null
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    })
  }

  async function handleDownload() {
    setFeedback('')
    const blob = await canvasToBlob()
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `matedrive-trip-${tripId}.png`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(url), 1500)
    setFeedback(t('tripShare.savedHint'))
  }

  async function handleNativeShare() {
    setFeedback('')
    setSharing(true)
    try {
      const blob = await canvasToBlob()
      if (!blob) return
      const file = new File([blob], `matedrive-trip-${tripId}.png`, { type: 'image/png' })
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: t('tripShare.shareTitle'),
        })
      } else {
        await handleDownload()
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      await handleDownload()
    } finally {
      setSharing(false)
    }
  }

  if (!open || typeof document === 'undefined') return null

  const addressMasked = addressPrivacy !== 'full'

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('tripShare.modalTitle')}
    >
      {/* 背景遮罩 */}
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
        aria-hidden="true"
        onClick={onClose}
      />

      {/* 极简底部/居中弹层 */}
      <div
        className="relative z-10 flex max-h-[92dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
        style={{
          background: 'var(--canvas-bg)',
          boxShadow: 'var(--dock-shadow)',
        }}
      >
        {/* 顶栏 */}
        <div className="flex items-center justify-between px-5 py-3.5 hairline-b">
          <h2 className="text-[16px] font-semibold ink-primary">{t('tripShare.modalTitle')}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.cancel')}
            className="-mr-2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full ink-secondary active:opacity-60"
          >
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        {/* 可滚动内容区：高清卡片预览 + 3 项隐私开关 */}
        <div className="overflow-y-auto px-5 pb-5 pt-4">
          {/* 实时预览图（iOS PWA 支持直接长按保存） */}
          <div className="mx-auto w-full max-w-[300px]">
            <div
              className="relative overflow-hidden rounded-2xl"
              style={{
                aspectRatio: `${CARD_W} / ${CARD_H}`,
                background: 'var(--surface-tint)',
                boxShadow: '0 10px 30px rgba(0, 0, 0, 0.12)',
              }}
            >
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt={t('tripShare.previewAlt')}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-[13px] ink-muted">
                  {t('tripShare.generating')}
                </div>
              )}
              {rendering && previewUrl ? (
                <div className="pointer-events-none absolute inset-0 bg-black/10 transition-opacity" />
              ) : null}
            </div>
            <p className="mt-2 text-center text-[13px] ink-muted">
              {t('tripShare.longPressHint')}
            </p>
          </div>

          {/* 3 项实时隐私控制开关 */}
          <div className="mt-4 divide-y" style={{ borderColor: 'var(--hairline)' }}>
            {/* 1. 隐藏地图底图 */}
            <label
              className="flex cursor-pointer items-center justify-between gap-3 py-3"
              style={{ borderColor: 'var(--hairline)' }}
            >
              <div className="min-w-0">
                <div className="text-[15px] font-medium ink-primary">
                  {t('tripShare.hideBasemap')}
                </div>
                <div className="mt-0.5 text-[13px] ink-muted">
                  {t('tripShare.hideBasemapDesc')}
                </div>
              </div>
              <input
                type="checkbox"
                checked={hideBasemap}
                onChange={(e) => setHideBasemap(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-[var(--ink-primary)]"
              />
            </label>

            {/* 2. 起止地址脱敏（含「完全隐藏地点」子选项） */}
            <div className="py-3" style={{ borderColor: 'var(--hairline)' }}>
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[15px] font-medium ink-primary">
                    {t('tripShare.maskAddress')}
                  </div>
                  <div className="mt-0.5 text-[13px] ink-muted">
                    {t('tripShare.maskAddressDesc')}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={addressMasked}
                  onChange={(e) => setAddressPrivacy(e.target.checked ? 'city' : 'full')}
                  className="h-5 w-5 shrink-0 accent-[var(--ink-primary)]"
                />
              </label>

              {addressMasked ? (
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAddressPrivacy('city')}
                    className={`min-h-[34px] rounded-full px-3 text-[13px] font-medium transition-opacity active:opacity-70 ${
                      addressPrivacy === 'city' ? 'btn-primary' : 'btn-secondary'
                    }`}
                  >
                    {t('tripShare.addressCityOnly')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddressPrivacy('hidden')}
                    className={`min-h-[34px] rounded-full px-3 text-[13px] font-medium transition-opacity active:opacity-70 ${
                      addressPrivacy === 'hidden' ? 'btn-primary' : 'btn-secondary'
                    }`}
                  >
                    {t('tripShare.addressHideAll')}
                  </button>
                </div>
              ) : null}
            </div>

            {/* 3. 隐藏出行日期时间 */}
            <label
              className="flex cursor-pointer items-center justify-between gap-3 py-3"
              style={{ borderColor: 'var(--hairline)' }}
            >
              <div className="min-w-0">
                <div className="text-[15px] font-medium ink-primary">
                  {t('tripShare.hideDateTime')}
                </div>
                <div className="mt-0.5 text-[13px] ink-muted">
                  {t('tripShare.hideDateTimeDesc')}
                </div>
              </div>
              <input
                type="checkbox"
                checked={hideDateTime}
                onChange={(e) => setHideDateTime(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-[var(--ink-primary)]"
              />
            </label>
          </div>

          {feedback ? (
            <p className="mt-2 text-center text-[13px] ink-secondary">{feedback}</p>
          ) : null}

          {/* 底部导出/系统分享操作栏 */}
          <div className="mt-4 flex items-center gap-2.5 pb-[max(4px,env(safe-area-inset-bottom))]">
            {canNativeShare ? (
              <>
                <button
                  type="button"
                  disabled={!previewUrl || sharing}
                  onClick={handleNativeShare}
                  className="btn-primary min-h-[44px] flex-1 rounded-full px-4 text-[15px] font-medium transition-opacity active:opacity-80 disabled:opacity-40"
                >
                  {t('tripShare.shareAction')}
                </button>
                <button
                  type="button"
                  disabled={!previewUrl}
                  onClick={handleDownload}
                  className="btn-secondary min-h-[44px] rounded-full px-4 text-[15px] font-medium transition-opacity active:opacity-70 disabled:opacity-40"
                >
                  {t('tripShare.saveAction')}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!previewUrl}
                onClick={handleDownload}
                className="btn-primary min-h-[44px] w-full rounded-full px-4 text-[15px] font-medium transition-opacity active:opacity-80 disabled:opacity-40"
              >
                {t('tripShare.saveAction')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
