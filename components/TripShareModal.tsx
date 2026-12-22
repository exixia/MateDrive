'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePreferences } from '@/components/PreferencesProvider'
import { useProLicense } from '@/hooks/use-pro-license'
import { withBasePath } from '@/lib/base-path'
import { traceMonotoneCubicCanvas } from '@/lib/chart-path'
import { wgs84ToGcj02 } from '@/lib/coordinate-transform'
import type { Position, Trip } from '@/lib/database'
import { simplifyTrajectory } from '@/lib/trajectory'
import {
  canSharePngFiles,
  canvasToPngBlob,
  getExportPixelRatio,
  shareOrDownloadPng,
  triggerBlobDownload,
  waitForFontsReady,
} from '@/lib/share-image'
import { drawPosterWatermark } from '@/lib/share-watermark'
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
type ShareCardTemplate = 'gallery' | 'telemetry' | 'journal' | 'flight'

interface TemplatePalette {
  bg: string
  inkPrimary: string
  inkSecondary: string
  inkMuted: string
  hairline: string
  routeColor: string
  routeGlow: string
  accentGreen: string
  accentRed: string
  pinHalo: string
  isDark: boolean
  dashedDivider: boolean
}

function getTripTemplatePalette(template: ShareCardTemplate): TemplatePalette {
  if (template === 'telemetry') {
    return {
      bg: '#0B0E14',
      inkPrimary: '#F3F6FA',
      inkSecondary: '#9CA7B8',
      inkMuted: '#647084',
      hairline: 'rgba(255,255,255,0.10)',
      routeColor: '#38BDF8',
      routeGlow: 'rgba(56,189,248,0.28)',
      accentGreen: '#34D399',
      accentRed: '#F87171',
      pinHalo: '#0B0E14',
      isDark: true,
      dashedDivider: false,
    }
  }
  if (template === 'journal') {
    return {
      bg: '#F6F3EC',
      inkPrimary: '#1C1917',
      inkSecondary: '#57534E',
      inkMuted: '#8C857B',
      hairline: 'rgba(28,25,23,0.14)',
      routeColor: '#D97706',
      routeGlow: 'rgba(217,119,6,0.18)',
      accentGreen: '#16A34A',
      accentRed: '#DC2626',
      pinHalo: '#F6F3EC',
      isDark: false,
      dashedDivider: true,
    }
  }
  return {
    bg: '#F9FAFB',
    inkPrimary: '#111318',
    inkSecondary: '#586070',
    inkMuted: '#8A93A2',
    hairline: 'rgba(17,19,24,0.08)',
    routeColor: '#2563EB',
    routeGlow: 'rgba(37,99,235,0.18)',
    accentGreen: '#10B981',
    accentRed: '#EF4444',
    pinHalo: '#FFFFFF',
    isDark: false,
    dashedDivider: false,
  }
}

interface GeoPoint {
  lat: number
  lng: number
}

function smoothSeries(arr: number[]): number[] {
  if (arr.length < 3) return arr
  return arr.map((v, i) => {
    if (i === 0 || i === arr.length - 1) return v
    return (arr[i - 1] + v * 2 + arr[i + 1]) / 4
  })
}

function extractDualProfileSeries(positions: Position[]): {
  speed: number[]
  elevation: number[]
  fallbackBattery: number[]
} {
  const pick = (fn: (p: Position) => unknown): number[] => {
    const out: number[] = []
    for (const p of positions) {
      const v = Number(fn(p))
      if (Number.isFinite(v)) out.push(v)
    }
    return out
  }

  const downsample = (arr: number[], maxPts = 56): number[] => {
    if (arr.length <= maxPts) return arr
    const res: number[] = []
    const step = (arr.length - 1) / (maxPts - 1)
    for (let i = 0; i < maxPts; i += 1) {
      res.push(arr[Math.round(i * step)])
    }
    return res
  }

  const elevRaw = pick((p) => p.elevation)
  const spdRaw = pick((p) => p.speed)
  const socRaw = pick((p) => p.battery_level)

  return {
    speed: spdRaw.length >= 2 ? smoothSeries(downsample(spdRaw)) : [],
    elevation: elevRaw.length >= 2 ? smoothSeries(downsample(elevRaw)) : [],
    fallbackBattery: socRaw.length >= 2 ? downsample(socRaw) : [],
  }
}

const CARD_W = 360
const CARD_H = 480
const FLIGHT_CARD_H = 508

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
  return simplifyTrajectory(pts, 400, (p) => p)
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

function PrivacyToggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  description: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-start justify-between gap-4 py-3 text-left transition-opacity focus:outline-none active:opacity-80"
    >
      <div className="min-w-0">
        <div className="text-[15px] font-medium leading-[22px] ink-primary">{label}</div>
        <div className="mt-0.5 text-[13px] ink-muted">{description}</div>
      </div>
      <span
        aria-hidden="true"
        className="relative mt-[1px] inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-200"
        style={{
          background: checked ? 'var(--accent-green)' : 'var(--surface-tint)',
        }}
      >
        <span
          className="block h-[16px] w-[16px] rounded-full bg-white shadow-sm transition-transform duration-200"
          style={{
            transform: checked ? 'translateX(16px)' : 'translateX(0px)',
          }}
        />
      </span>
    </button>
  )
}

function SlidingSegment({
  leftLabel,
  rightLabel,
  isRight,
  onSelectLeft,
  onSelectRight,
}: {
  leftLabel: string
  rightLabel: string
  isRight: boolean
  onSelectLeft: () => void
  onSelectRight: () => void
}) {
  return (
    <div
      className="relative grid w-full grid-cols-2 rounded-xl p-[3px]"
      style={{ background: 'var(--surface-tint)' }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[3px] left-[3px] top-[3px] rounded-[9px] shadow-sm transition-transform duration-200"
        style={{
          width: 'calc(50% - 3px)',
          background: 'var(--accent-green)',
          transform: isRight ? 'translateX(100%)' : 'translateX(0%)',
          transitionTimingFunction: 'var(--ease-out-expo)',
        }}
      />
      <button
        type="button"
        onClick={(e) => {
          if (e.detail > 0) e.currentTarget.blur()
          onSelectLeft()
        }}
        className={`relative z-10 min-h-[30px] rounded-[9px] px-3 text-[13px] transition-colors focus:outline-none ${
          !isRight ? 'font-medium text-white' : 'ink-secondary'
        }`}
      >
        {leftLabel}
      </button>
      <button
        type="button"
        onClick={(e) => {
          if (e.detail > 0) e.currentTarget.blur()
          onSelectRight()
        }}
        className={`relative z-10 min-h-[30px] rounded-[9px] px-3 text-[13px] transition-colors focus:outline-none ${
          isRight ? 'font-medium text-white' : 'ink-secondary'
        }`}
      >
        {rightLabel}
      </button>
    </div>
  )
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
  const { isPro } = useProLicense()
  const tileProvider: 'amap' | 'osm' = units.mapProvider === 'amap' ? 'amap' : 'osm'
  const [template, setTemplate] = useState<ShareCardTemplate>('flight')
  const [hideBasemap, setHideBasemap] = useState(true)
  const [addressPrivacy, setAddressPrivacy] = useState<AddressPrivacyMode>('city')
  const [hideDateTime, setHideDateTime] = useState(false)
  const [showWatermarkInPro, setShowWatermarkInPro] = useState(false)
  const hideWatermark = isPro && !showWatermarkInPro
  const [previewUrl, setPreviewUrl] = useState<string>('')
  const [rendering, setRendering] = useState(false)
  const [exporting, setExporting] = useState<'share' | 'download' | null>(null)
  const [feedback, setFeedback] = useState('')
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const geoPoints = useMemo(() => extractGeoPoints(positions, trip), [positions, trip])
  const durationText = formatDuration(trip.duration_min)
  const socText =
    startSoc != null && endSoc != null
      ? `${Math.round(startSoc)}% → ${Math.round(endSoc)}%`
      : '—'

  const canNativeShare = useMemo(() => canSharePngFiles(), [])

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
      await waitForFontsReady()
      if (cancelled) return

      const pixelRatio = getExportPixelRatio()
      const cardHeight =
        (template === 'flight' ? FLIGHT_CARD_H : CARD_H) - (hideWatermark ? 32 : 0)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(CARD_W * pixelRatio)
      canvas.height = Math.round(cardHeight * pixelRatio)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        if (!cancelled) setRendering(false)
        return
      }

      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.scale(pixelRatio, pixelRatio)

      const fontSans =
        '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", sans-serif'
      const fontMono =
        '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'

      // 第 4 套专属模板：航旅海报（去壳留魂 — 纯净航空级双列起止 + 绿蓝渐变航线轨迹 + 轻量走势剖面）
      if (template === 'flight') {
        const bg = '#FFFFFF'
        const inkPrimary = '#0F172A'
        const inkSecondary = '#475569'
        const inkMuted = '#94A3B8'
        const hairline = 'rgba(15,23,42,0.08)'
        const sky = '#2563EB'
        const emerald = '#10B981'

        ctx.fillStyle = bg
        ctx.fillRect(0, 0, CARD_W, cardHeight)

        const padX = 26
        const contentW = CARD_W - padX * 2

        const drawHairline = (ry: number) => {
          ctx.strokeStyle = hairline
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(padX, ry)
          ctx.lineTo(padX + contentW, ry)
          ctx.stroke()
        }

        // 1. 顶部轻量眉标（仅在未隐藏时间时显示日期，右侧显示时长，不印模板名）+ 双列起止对齐
        ctx.font = `600 11px ${fontMono}`
        ctx.fillStyle = inkMuted
        ctx.textAlign = 'left'
        if (!hideDateTime) {
          ctx.fillText(startDay, padX, 28)
        }
        ctx.textAlign = 'right'
        ctx.fillStyle = sky
        ctx.fillText(durationText, padX + contentW, 28)

        let headerBottomY = 48
        if (addressPrivacy !== 'hidden') {
          const startLabel =
            addressPrivacy === 'full'
              ? trip.start_address || t('common.origin')
              : desensitizeCityLabel(trip.start_city, trip.start_address, t('tripShare.cityOrigin'))
          const endLabel =
            addressPrivacy === 'full'
              ? trip.end_address || t('common.destination')
              : desensitizeCityLabel(
                  trip.end_city,
                  trip.end_address,
                  t('tripShare.cityDestination')
                )

          const colW = (contentW - 44) / 2
          ctx.font = `700 18px ${fontSans}`
          ctx.fillStyle = inkPrimary
          ctx.textAlign = 'left'
          ctx.fillText(truncateText(ctx, startLabel, colW), padX, 58)

          ctx.textAlign = 'right'
          ctx.fillText(truncateText(ctx, endLabel, colW), padX + contentW, 58)

          // 中央轻量航向线 + 箭头
          const lineY = 53
          const lineStart = padX + colW + 8
          const lineEnd = padX + contentW - colW - 8
          ctx.strokeStyle = 'rgba(37,99,235,0.35)'
          ctx.lineWidth = 1.4
          ctx.beginPath()
          ctx.moveTo(lineStart, lineY)
          ctx.lineTo(lineEnd, lineY)
          ctx.stroke()
          ctx.beginPath()
          ctx.moveTo(lineEnd - 4, lineY - 3)
          ctx.lineTo(lineEnd, lineY)
          ctx.lineTo(lineEnd - 4, lineY + 3)
          ctx.stroke()

          if (!hideDateTime) {
            ctx.font = `500 12.5px ${fontMono}`
            ctx.fillStyle = inkSecondary
            ctx.textAlign = 'left'
            ctx.fillText(startClock, padX, 76)
            ctx.textAlign = 'right'
            ctx.fillText(endTimeText, padX + contentW, 76)
            headerBottomY = 90
          } else {
            headerBottomY = 74
          }
        } else {
          // 完全隐藏地点时，顶部突出主里程与（未隐藏时）起止时刻
          ctx.font = `700 26px ${fontSans}`
          ctx.fillStyle = inkPrimary
          ctx.textAlign = 'left'
          ctx.fillText(distanceDisplay, padX, 64)
          if (!hideDateTime) {
            ctx.font = `500 12.5px ${fontMono}`
            ctx.fillStyle = inkSecondary
            ctx.fillText(`${startClock} – ${endTimeText}`, padX, 82)
            headerBottomY = 94
          } else {
            headerBottomY = 78
          }
        }

        // 2. 中段纯净轨迹图（绿→蓝航空渐变航线）
        const mapX = hideBasemap ? 24 : 20
        const mapY = headerBottomY + 4
        const mapW = hideBasemap ? CARD_W - 48 : CARD_W - 40
        const mapH = 166

        ctx.save()
        if (!hideBasemap) {
          drawRoundedRect(ctx, mapX, mapY, mapW, mapH, 16)
          ctx.clip()
        }

        if (geoPoints.length >= 2) {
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
          const innerW = mapW - 52
          const innerH = mapH - 44

          let projectPoint: (pt: { x: number; y: number }) => { px: number; py: number }
          if (!hideBasemap) {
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
              false
            )
            if (cancelled) return

            ctx.fillStyle = 'rgba(255,255,255,0.18)'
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
          const first = screenPts[0]
          const last = screenPts[screenPts.length - 1]
          const grad = ctx.createLinearGradient(first.px, first.py, last.px, last.py)
          grad.addColorStop(0, emerald)
          grad.addColorStop(1, sky)

          ctx.beginPath()
          screenPts.forEach((p, idx) => {
            if (idx === 0) ctx.moveTo(p.px, p.py)
            else ctx.lineTo(p.px, p.py)
          })
          ctx.strokeStyle = 'rgba(37,99,235,0.16)'
          ctx.lineWidth = 7
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          ctx.stroke()

          ctx.beginPath()
          screenPts.forEach((p, idx) => {
            if (idx === 0) ctx.moveTo(p.px, p.py)
            else ctx.lineTo(p.px, p.py)
          })
          ctx.strokeStyle = grad
          ctx.lineWidth = 2.6
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          ctx.stroke()

          const drawPin = (x: number, y: number, color: string) => {
            ctx.beginPath()
            ctx.arc(x, y, 5.5, 0, Math.PI * 2)
            ctx.fillStyle = '#FFFFFF'
            ctx.fill()
            ctx.beginPath()
            ctx.arc(x, y, 3.6, 0, Math.PI * 2)
            ctx.fillStyle = color
            ctx.fill()
          }
          drawPin(first.px, first.py, emerald)
          drawPin(last.px, last.py, sky)
        }
        ctx.restore()

        // 3. 轻量走势剖面：淡色暖琥珀地形剪影（海拔背景层）+ 高清晰蓝色速度实线（前景层）
        const profileTop = mapY + mapH + 14
        drawHairline(profileTop)

        const dualProfile = extractDualProfileSeries(positions)
        const profileLabelY = profileTop + 18
        ctx.font = `500 11.5px ${fontSans}`
        ctx.fillStyle = inkMuted
        ctx.textAlign = 'left'
        ctx.fillText(t('tripShare.profileLabel'), padX, profileLabelY)

        const pLeft = padX + 4
        const pRight = padX + contentW - 4
        const pTop = profileLabelY + 9
        const pBot = profileLabelY + 45

        const mapSeriesToPoints = (values: number[], maxHeightRatio = 1) => {
          const sorted = [...values].sort((a, b) => a - b)
          const qLo = sorted[Math.floor((sorted.length - 1) * 0.03)]
          const qHi = sorted[Math.ceil((sorted.length - 1) * 0.97)]
          const rawSpan = Math.max(qHi - qLo, 0.5)
          const minV = qLo - rawSpan * 0.1
          const maxV = qHi + rawSpan * 0.1
          const spanV = Math.max(maxV - minV, 0.5)
          const plotH = (pBot - pTop) * maxHeightRatio
          return values.map((v, i) => {
            const clamped = Math.max(minV, Math.min(maxV, v))
            return {
              x: pLeft + (i / (values.length - 1)) * (pRight - pLeft),
              y: pBot - ((clamped - minV) / spanV) * plotH,
            }
          })
        }

        // 3a. 背景层：海拔地形剪影（稳托在底部 48% 高度带，避免遮挡蓝色速度主线）
        if (dualProfile.elevation.length >= 2) {
          const elevPts = mapSeriesToPoints(dualProfile.elevation, 0.48)
          ctx.beginPath()
          const elevSpan = traceMonotoneCubicCanvas(ctx, elevPts)
          if (elevSpan) {
            ctx.lineTo(elevSpan.last.x, pBot)
            ctx.lineTo(elevSpan.first.x, pBot)
            ctx.closePath()
            ctx.fillStyle = 'rgba(217, 119, 6, 0.08)'
            ctx.fill()
          }

          ctx.beginPath()
          traceMonotoneCubicCanvas(ctx, elevPts)
          ctx.strokeStyle = 'rgba(217, 119, 6, 0.36)'
          ctx.lineWidth = 1
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          ctx.stroke()
        }

        // 3b. 前景层：单调三次平滑蓝色速度实线，无速度时回退电量曲线
        const fgSeries =
          dualProfile.speed.length >= 2
            ? dualProfile.speed
            : dualProfile.elevation.length < 2
              ? dualProfile.fallbackBattery
              : []
        if (fgSeries.length >= 2) {
          const fgPts = mapSeriesToPoints(fgSeries)
          ctx.beginPath()
          traceMonotoneCubicCanvas(ctx, fgPts)
          ctx.strokeStyle = sky
          ctx.lineWidth = 1.8
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          ctx.stroke()

          ctx.beginPath()
          ctx.arc(fgPts[0].x, fgPts[0].y, 2.4, 0, Math.PI * 2)
          ctx.fillStyle = sky
          ctx.fill()
          ctx.beginPath()
          ctx.arc(fgPts[fgPts.length - 1].x, fgPts[fgPts.length - 1].y, 2.4, 0, Math.PI * 2)
          ctx.fillStyle = sky
          ctx.fill()
        }

        // 4. 底部核心四项数据栏 + MateDrive 轻量标识
        const statsTop = profileTop + 74
        drawHairline(statsTop)

        const metrics: Array<{ label: string; value: string }> = [
          { label: t('tripDetail.distance'), value: distanceDisplay },
          { label: t('tripDetail.duration'), value: durationText },
          { label: t('tripDetail.avgEfficiency'), value: efficiencyDisplay },
          { label: t('tripShare.socLabel'), value: socText },
        ]
        const colW = contentW / 2
        metrics.forEach((metric, idx) => {
          const col = idx % 2
          const row = Math.floor(idx / 2)
          const mx = padX + col * colW
          const my = statsTop + 22 + row * 46

          ctx.font = `400 11.5px ${fontSans}`
          ctx.fillStyle = inkMuted
          ctx.textAlign = 'left'
          ctx.fillText(metric.label, mx, my)

          ctx.font = `600 17.5px ${fontSans}`
          ctx.fillStyle = inkPrimary
          ctx.fillText(truncateText(ctx, metric.value, colW - 8), mx, my + 21)
        })

        if (!hideWatermark) {
          drawHairline(cardHeight - 40)
          drawPosterWatermark(ctx, {
            rightX: padX + contentW,
            centerY: cardHeight - 20,
            color: inkPrimary,
            isDark: false,
          })
        }

        if (cancelled) return
        canvasRef.current = canvas
        try {
          setPreviewUrl(canvas.toDataURL('image/png'))
        } catch {
          setPreviewUrl('')
        }
        setRendering(false)
        return
      }

      const pal = getTripTemplatePalette(template)
      const {
        bg,
        inkPrimary,
        inkSecondary,
        inkMuted,
        hairline,
        routeColor,
        routeGlow,
        accentGreen,
        accentRed,
        pinHalo,
        isDark,
        dashedDivider,
      } = pal

      const drawRule = (rx: number, ry: number, rw: number) => {
        ctx.save()
        ctx.strokeStyle = hairline
        ctx.lineWidth = 1
        if (dashedDivider) ctx.setLineDash([4, 3])
        ctx.beginPath()
        ctx.moveTo(rx, ry)
        ctx.lineTo(rx + rw, ry)
        ctx.stroke()
        ctx.restore()
      }

      // 卡片纯色画布背景
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, CARD_W, cardHeight)

      // 暗夜遥测顶部极淡微光 / 极简纪事顶部编号栏
      if (template === 'telemetry') {
        const glow = ctx.createRadialGradient(CARD_W * 0.5, 40, 10, CARD_W * 0.5, 40, 220)
        glow.addColorStop(0, 'rgba(56,189,248,0.10)')
        glow.addColorStop(1, 'rgba(11,14,20,0)')
        ctx.fillStyle = glow
        ctx.fillRect(0, 0, CARD_W, 240)
      }

      const contentX = 26
      const contentW = CARD_W - 52

      // 极简纪事顶部票据编号（不印模板名）
      let topOffset = 18
      if (template === 'journal') {
        ctx.font = `500 11px ${fontMono}`
        ctx.fillStyle = inkMuted
        ctx.textAlign = 'left'
        ctx.fillText(`#${tripId}`, contentX, 28)
        drawRule(contentX, 38, contentW)
        topOffset = 48
      }

      // 1. 轨迹图区域（隐藏底图时完全无框融入画布留白；显示底图时柔和裁切瓦片）
      const mapX = hideBasemap ? 24 : 20
      const mapY = topOffset
      const mapW = hideBasemap ? CARD_W - 48 : CARD_W - 40
      const mapH = template === 'journal' ? 174 : 196
      const mapRadius = 16

      ctx.save()
      if (!hideBasemap) {
        drawRoundedRect(ctx, mapX, mapY, mapW, mapH, mapRadius)
        ctx.clip()
      }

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

        const padX = 28
        const padY = 26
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

          // 轻微柔和罩层，让底图与极简模板色调统一
          ctx.fillStyle = isDark ? 'rgba(11,14,20,0.18)' : 'rgba(249,250,251,0.12)'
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
        ctx.lineWidth = template === 'telemetry' ? 9 : 7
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
        ctx.lineWidth = 2.8
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.stroke()

        // 起点绿点 + 终点红点
        const first = screenPts[0]
        const last = screenPts[screenPts.length - 1]
        const drawPin = (x: number, y: number, color: string) => {
          ctx.beginPath()
          ctx.arc(x, y, 5.5, 0, Math.PI * 2)
          ctx.fillStyle = pinHalo
          ctx.fill()
          ctx.beginPath()
          ctx.arc(x, y, 3.7, 0, Math.PI * 2)
          ctx.fillStyle = color
          ctx.fill()
        }
        drawPin(first.px, first.py, accentGreen)
        drawPin(last.px, last.py, accentRed)
      }

      ctx.restore()

      // 2. 起止地点 & 时间行（隐藏日期时间时不再重复显示时长，保持留白干净）
      let cursorY = mapY + mapH + 24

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
        ctx.fillStyle = accentGreen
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
      } else {
        ctx.font = `600 16px ${fontSans}`
        ctx.fillStyle = inkPrimary
        ctx.textAlign = 'left'
        ctx.fillText(t('tripShare.privateTitle'), contentX, cursorY)
      }

      if (!hideDateTime) {
        cursorY += 20
        ctx.font = template === 'telemetry' ? `400 12px ${fontMono}` : `400 12.5px ${fontSans}`
        ctx.fillStyle = inkMuted
        ctx.textAlign = 'left'
        const timeLine = `${startDay} · ${startClock} – ${endTimeText}`
        ctx.fillText(truncateText(ctx, timeLine, contentW), contentX, cursorY)
      }

      // 细分割线
      cursorY += 18
      drawRule(contentX, cursorY, contentW)

      // 3. 四项核心指标（2x2 极简网格）
      const metrics: Array<{ label: string; value: string }> = [
        { label: t('tripDetail.distance'), value: distanceDisplay },
        { label: t('tripDetail.duration'), value: durationText },
        { label: t('tripDetail.avgEfficiency'), value: efficiencyDisplay },
        { label: t('tripShare.socLabel'), value: socText },
      ]

      const gridTop = cursorY + 24
      const colW = contentW / 2
      metrics.forEach((metric, idx) => {
        const col = idx % 2
        const row = Math.floor(idx / 2)
        const mx = contentX + col * colW
        const my = gridTop + row * 56

        ctx.font = `400 12px ${fontSans}`
        ctx.fillStyle = inkMuted
        ctx.textAlign = 'left'
        ctx.fillText(metric.label, mx, my)

        ctx.font =
          template === 'telemetry' ? `600 18.5px ${fontMono}` : `600 20px ${fontSans}`
        ctx.fillStyle = inkPrimary
        ctx.fillText(truncateText(ctx, metric.value, colW - 10), mx, my + 25)
      })

      // 4. 底部极简水印（Community 保留矢量 Logo + 版权落款，Pro 激活后可隐藏）
      if (!hideWatermark) {
        drawRule(contentX, cardHeight - 48, contentW)
        drawPosterWatermark(ctx, {
          rightX: contentX + contentW,
          centerY: cardHeight - 24,
          color: inkPrimary,
          isDark,
        })
      }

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
    template,
    tripId,
    positions,
    hideBasemap,
    tileProvider,
    addressPrivacy,
    hideDateTime,
    hideWatermark,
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

  async function handleDownload() {
    if (exporting !== null || rendering) return
    setFeedback('')
    setExporting('download')
    try {
      const blob = await canvasToPngBlob(canvasRef.current)
      if (!blob) return
      triggerBlobDownload(blob, `matedrive-trip-${tripId}.png`)
      setFeedback(t('tripShare.savedHint'))
    } finally {
      setExporting(null)
    }
  }

  async function handleNativeShare() {
    if (exporting !== null || rendering) return
    setFeedback('')
    setExporting('share')
    try {
      const result = await shareOrDownloadPng(canvasRef.current, {
        filename: `matedrive-trip-${tripId}.png`,
        title: t('tripShare.shareTitle'),
      })
      if (result === 'downloaded') {
        setFeedback(t('tripShare.savedHint'))
      }
    } finally {
      setExporting(null)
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

        {/* 可滚动内容区：4 套模板切换 + 高清卡片预览 + 3 项隐私开关 */}
        <div className="no-scrollbar overflow-y-auto overscroll-contain px-4 pb-5 pt-3.5 sm:px-5">
          {/* 4 套风格模板平滑切换器（左右边距对称居中） */}
          <div
            className="relative mb-3.5 grid w-full grid-cols-4 rounded-xl p-1"
            style={{ background: 'var(--surface-tint)' }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-1 left-1 top-1 rounded-[8px] shadow-sm transition-transform duration-200"
              style={{
                width: 'calc((100% - 8px) / 4)',
                background: 'var(--canvas-bg)',
                transform: `translateX(${
                  template === 'flight'
                    ? 0
                    : template === 'gallery'
                      ? 100
                      : template === 'telemetry'
                        ? 200
                        : 300
                }%)`,
                transitionDuration: 'var(--dur-mid)',
                transitionTimingFunction: 'var(--ease-spring-snappy)',
                willChange: 'transform',
              }}
            />
            {(
              [
                ['flight', 'shareTemplate.flight'],
                ['gallery', 'shareTemplate.gallery'],
                ['telemetry', 'shareTemplate.telemetry'],
                ['journal', 'shareTemplate.journal'],
              ] as const
            ).map(([key, labelKey]) => (
              <button
                key={key}
                type="button"
                onClick={(e) => {
                  if (e.detail > 0) e.currentTarget.blur()
                  setTemplate(key)
                }}
                className={`relative z-10 min-h-[34px] min-w-0 truncate rounded-[8px] px-1 text-center text-[11.5px] leading-none tracking-[-0.01em] transition-colors focus:outline-none sm:px-2 sm:text-[12px] ${
                  template === key ? 'font-medium ink-primary' : 'ink-muted'
                }`}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>

          {/* 实时预览图（iOS PWA 支持直接长按保存） */}
          <div className="mx-auto w-full max-w-[300px]">
            <div
              className="relative overflow-hidden rounded-2xl transition-[aspect-ratio] duration-200"
              style={{
                aspectRatio: `${CARD_W} / ${
                  (template === 'flight' ? FLIGHT_CARD_H : CARD_H) - (hideWatermark ? 32 : 0)
                }`,
                background: 'var(--surface-tint)',
                boxShadow: '0 10px 30px rgba(0, 0, 0, 0.12)',
                transitionTimingFunction: 'var(--ease-spring-soft)',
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

          {/* 3 项实时隐私控制开关（iOS 绿色滑动胶囊 + 分段子选项） */}
          <div className="mt-4 divide-y" style={{ borderColor: 'var(--hairline)' }}>
            {/* 1. 隐藏地图底图 */}
            <div style={{ borderColor: 'var(--hairline)' }}>
              <PrivacyToggle
                checked={hideBasemap}
                onChange={setHideBasemap}
                label={t('tripShare.hideBasemap')}
                description={t('tripShare.hideBasemapDesc')}
              />
            </div>

            {/* 2. 起止地址脱敏 + 子开关「完全隐藏地点」（统一绿色滑动开关，无胶囊嵌套） */}
            <div style={{ borderColor: 'var(--hairline)' }}>
              <PrivacyToggle
                checked={addressMasked}
                onChange={(next) => setAddressPrivacy(next ? 'city' : 'full')}
                label={t('tripShare.maskAddress')}
                description={t('tripShare.maskAddressDesc')}
              />

              {addressMasked ? (
                <div className="pb-3">
                  <SlidingSegment
                    leftLabel={t('tripShare.addressCityOnly')}
                    rightLabel={t('tripShare.addressHideAll')}
                    isRight={addressPrivacy === 'hidden'}
                    onSelectLeft={() => setAddressPrivacy('city')}
                    onSelectRight={() => setAddressPrivacy('hidden')}
                  />
                </div>
              ) : null}
            </div>

            {/* 3. 隐藏出行日期时间 */}
            <div style={{ borderColor: 'var(--hairline)' }}>
              <PrivacyToggle
                checked={hideDateTime}
                onChange={setHideDateTime}
                label={t('tripShare.hideDateTime')}
                description={t('tripShare.hideDateTimeDesc')}
              />
            </div>

            {/* 4. Pro 专属：隐藏底部品牌水印（默认开启） */}
            {isPro ? (
              <div style={{ borderColor: 'var(--hairline)' }}>
                <PrivacyToggle
                  checked={hideWatermark}
                  onChange={(next) => setShowWatermarkInPro(!next)}
                  label={t('tripShare.hideWatermark')}
                  description={t('tripShare.hideWatermarkDesc')}
                />
              </div>
            ) : null}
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
                  disabled={!previewUrl || rendering || exporting !== null}
                  onClick={handleNativeShare}
                  className="btn-primary inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-medium transition-opacity active:opacity-80 disabled:opacity-40"
                >
                  {exporting === 'share' ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="h-3.5 w-3.5 animate-spin rounded-full border-[1.75px] border-current border-t-transparent"
                      />
                      <span>{t('tripShare.exporting')}</span>
                    </>
                  ) : (
                    t('tripShare.shareAction')
                  )}
                </button>
                <button
                  type="button"
                  disabled={!previewUrl || rendering || exporting !== null}
                  onClick={handleDownload}
                  className="btn-secondary inline-grid min-h-[44px] shrink-0 place-items-center rounded-full px-4 text-[15px] font-medium transition-opacity duration-150 active:opacity-70 disabled:opacity-40"
                >
                  <span className={`col-start-1 row-start-1 whitespace-nowrap ${exporting === 'download' ? 'invisible' : ''}`}>
                    {t('tripShare.saveAction')}
                  </span>
                  <span
                    aria-hidden={exporting !== 'download'}
                    className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${exporting === 'download' ? '' : 'invisible'}`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 animate-spin rounded-full border-[1.75px] border-current border-t-transparent"
                    />
                    <span>{t('tripShare.exporting')}</span>
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!previewUrl || rendering || exporting !== null}
                onClick={handleDownload}
                className="btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-4 text-[15px] font-medium transition-opacity active:opacity-80 disabled:opacity-40"
              >
                {exporting === 'download' ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 animate-spin rounded-full border-[1.75px] border-current border-t-transparent"
                    />
                    <span>{t('tripShare.exporting')}</span>
                  </>
                ) : (
                  t('tripShare.saveAction')
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
