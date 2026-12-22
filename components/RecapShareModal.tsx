'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { RecapResponse } from '@/app/api/recap/route'
import { usePreferences } from '@/components/PreferencesProvider'
import { useProLicense } from '@/hooks/use-pro-license'
import { carAsset, type CarModelId } from '@/lib/car-models'
import {
  canSharePngFiles,
  canvasToPngBlob,
  getExportPixelRatio,
  shareOrDownloadPng,
  triggerBlobDownload,
  waitForFontsReady,
} from '@/lib/share-image'
import { drawPosterWatermark } from '@/lib/share-watermark'
import { getPaintCanvasLut256, paintPalette } from '@/lib/tesla-image'
import { formatDuration } from '@/lib/utils'

type PlacePrivacyMode = 'city' | 'hidden' | 'full'
type ShareCardTemplate = 'flight' | 'gallery' | 'telemetry' | 'journal'

interface RecapPalette {
  bg: string
  barTrack: string
  inkPrimary: string
  inkSecondary: string
  inkMuted: string
  hairline: string
  green: string
  amber: string
  accent?: string
  dashedDivider: boolean
}

function getRecapTemplatePalette(template: ShareCardTemplate): RecapPalette {
  if (template === 'flight') {
    return {
      bg: '#FFFFFF',
      barTrack: '#E2E8F0',
      inkPrimary: '#0F172A',
      inkSecondary: '#475569',
      inkMuted: '#94A3B8',
      hairline: 'rgba(15,23,42,0.08)',
      green: '#10B981',
      amber: '#2563EB',
      accent: '#2563EB',
      dashedDivider: false,
    }
  }
  if (template === 'telemetry') {
    return {
      bg: '#0B0E14',
      barTrack: 'rgba(255,255,255,0.09)',
      inkPrimary: '#F3F6FA',
      inkSecondary: '#9CA7B8',
      inkMuted: '#647084',
      hairline: 'rgba(255,255,255,0.10)',
      green: '#34D399',
      amber: '#FBBF24',
      dashedDivider: false,
    }
  }
  if (template === 'journal') {
    return {
      bg: '#F6F3EC',
      barTrack: 'rgba(28,25,23,0.09)',
      inkPrimary: '#1C1917',
      inkSecondary: '#57534E',
      inkMuted: '#8C857B',
      hairline: 'rgba(28,25,23,0.14)',
      green: '#16A34A',
      amber: '#D97706',
      dashedDivider: true,
    }
  }
  return {
    bg: '#F9FAFB',
    barTrack: '#E6E9EF',
    inkPrimary: '#111318',
    inkSecondary: '#586070',
    inkMuted: '#8A93A2',
    hairline: 'rgba(17,19,24,0.08)',
    green: '#10B981',
    amber: '#F59E0B',
    dashedDivider: false,
  }
}

interface RecapShareModalProps {
  open: boolean
  onClose: () => void
  recap: RecapResponse
  periodTitle: string
  carTitle: string
  carSubtitle: string
  modelId: CarModelId
  exteriorColor: string | null
}

const CARD_W = 380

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

function maskCity(
  city: string | null | undefined,
  raw: string | null | undefined,
  fallback: string
): string {
  if (city?.trim()) return city.trim()
  if (raw) {
    const match = raw.match(/([^\s,，]{2,8}(?:市|区|县|州|盟|旗|District|City))/)
    if (match?.[1]) return match[1]
  }
  return fallback
}

function loadLocalImage(src: string): Promise<HTMLImageElement | null> {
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
    img.src = src
  })
}

async function renderTintedCarCanvas(
  modelId: CarModelId,
  exteriorColor: string | null,
  widthPx: number,
  heightPx: number
): Promise<HTMLCanvasElement | null> {
  const asset = carAsset(modelId)
  const [baseImg, maskImg] = await Promise.all([
    loadLocalImage(asset.base),
    asset.mask ? loadLocalImage(asset.mask) : Promise.resolve(null),
  ])
  if (!baseImg) return null

  const carCanvas = document.createElement('canvas')
  carCanvas.width = widthPx
  carCanvas.height = heightPx
  const carCtx = carCanvas.getContext('2d')
  if (!carCtx) return null

  // 第 1 层：去底透明基准 2D 车型图
  carCtx.drawImage(baseImg, 0, 0, widthPx, heightPx)

  // 第 2 & 3 层：3D 钣金亮度 256 阶金属清漆 LUT 像素映射 + soft-light 棚拍柔光反射（Cybertruck 无 mask 自动跳过）
  if (maskImg) {
    const paint = paintPalette(exteriorColor)
    const lut = getPaintCanvasLut256(paint)

    const maskCanvas = document.createElement('canvas')
    maskCanvas.width = widthPx
    maskCanvas.height = heightPx
    const maskCtx = maskCanvas.getContext('2d')

    if (maskCtx) {
      maskCtx.drawImage(maskImg, 0, 0, widthPx, heightPx)
      const baseImageData = carCtx.getImageData(0, 0, widthPx, heightPx)
      const maskData = maskCtx.getImageData(0, 0, widthPx, heightPx).data
      const data = baseImageData.data
      const pixelCount = widthPx * heightPx

      // 预提取 Rec.709 感知亮度，随后做轻量 3×3 高斯加权柔化（跳过透明边缘避免暗边），对齐 DOM 0.55px 降噪
      const rawLum = new Uint8Array(pixelCount)
      for (let p = 0; p < pixelCount; p += 1) {
        const idx = p * 4
        if (data[idx + 3] > 0) {
          rawLum[p] = Math.round(
            0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2]
          )
        }
      }

      for (let y = 0; y < heightPx; y += 1) {
        const rowOffset = y * widthPx
        for (let x = 0; x < widthPx; x += 1) {
          const p = rowOffset + x
          const idx = p * 4
          const maskAlpha = maskData[idx + 3]
          if (maskAlpha === 0 || data[idx + 3] === 0) continue

          // 3×3 轻量高斯核 [1,2,1; 2,4,2; 1,2,1] 仅对有效非透明邻域加权平滑
          let lumSum = rawLum[p] * 4
          let weightSum = 4
          if (x > 0 && data[(p - 1) * 4 + 3] > 0) {
            lumSum += rawLum[p - 1] * 2
            weightSum += 2
          }
          if (x + 1 < widthPx && data[(p + 1) * 4 + 3] > 0) {
            lumSum += rawLum[p + 1] * 2
            weightSum += 2
          }
          if (y > 0) {
            const up = p - widthPx
            if (data[up * 4 + 3] > 0) {
              lumSum += rawLum[up] * 2
              weightSum += 2
            }
            if (x > 0 && data[(up - 1) * 4 + 3] > 0) {
              lumSum += rawLum[up - 1]
              weightSum += 1
            }
            if (x + 1 < widthPx && data[(up + 1) * 4 + 3] > 0) {
              lumSum += rawLum[up + 1]
              weightSum += 1
            }
          }
          if (y + 1 < heightPx) {
            const down = p + widthPx
            if (data[down * 4 + 3] > 0) {
              lumSum += rawLum[down] * 2
              weightSum += 2
            }
            if (x > 0 && data[(down - 1) * 4 + 3] > 0) {
              lumSum += rawLum[down - 1]
              weightSum += 1
            }
            if (x + 1 < widthPx && data[(down + 1) * 4 + 3] > 0) {
              lumSum += rawLum[down + 1]
              weightSum += 1
            }
          }

          const lum = Math.min(255, Math.max(0, Math.round(lumSum / weightSum)))
          const lutIdx = lum * 3
          const m = maskAlpha / 255
          const invM = 1 - m
          data[idx] = Math.round(data[idx] * invM + lut[lutIdx] * m)
          data[idx + 1] = Math.round(data[idx + 1] * invM + lut[lutIdx + 1] * m)
          data[idx + 2] = Math.round(data[idx + 2] * invM + lut[lutIdx + 2] * m)
        }
      }

      carCtx.putImageData(baseImageData, 0, 0)
    }

    if (paint.sheenOpacity > 0) {
      const sheenCanvas = document.createElement('canvas')
      sheenCanvas.width = widthPx
      sheenCanvas.height = heightPx
      const sheenCtx = sheenCanvas.getContext('2d')
      if (sheenCtx) {
        // 垂直 178° 棚拍天光 → 腰线暗部地平线 → 下裙边地面反光渐变
        const vGrad = sheenCtx.createLinearGradient(widthPx * 0.48, 0, widthPx * 0.52, heightPx)
        vGrad.addColorStop(0, `rgba(${paint.sheenRgb}, ${(paint.sheenOpacity * 0.95).toFixed(3)})`)
        vGrad.addColorStop(0.42, 'rgba(180, 190, 205, 0.04)')
        vGrad.addColorStop(0.7, 'rgba(10, 12, 16, 0.24)')
        vGrad.addColorStop(1, 'rgba(190, 198, 210, 0.09)')
        sheenCtx.fillStyle = vGrad
        sheenCtx.fillRect(0, 0, widthPx, heightPx)

        // 引擎盖左前上方柔光箱椭圆高光（40%, 34%，半径 68% × 34%）
        const cx = widthPx * 0.4
        const cy = heightPx * 0.34
        const rx = widthPx * 0.68
        const ry = heightPx * 0.34
        sheenCtx.save()
        sheenCtx.translate(cx, cy)
        sheenCtx.scale(1, ry / rx)
        const rGrad = sheenCtx.createRadialGradient(0, 0, 0, 0, 0, rx)
        rGrad.addColorStop(0, `rgba(${paint.sheenRgb}, ${paint.sheenOpacity})`)
        rGrad.addColorStop(0.72, `rgba(${paint.sheenRgb}, 0)`)
        rGrad.addColorStop(1, `rgba(${paint.sheenRgb}, 0)`)
        sheenCtx.fillStyle = rGrad
        sheenCtx.fillRect(-rx, -rx, rx * 2, rx * 2)
        sheenCtx.restore()

        sheenCtx.globalCompositeOperation = 'destination-in'
        sheenCtx.drawImage(maskImg, 0, 0, widthPx, heightPx)

        carCtx.save()
        carCtx.globalCompositeOperation = 'soft-light'
        carCtx.drawImage(sheenCanvas, 0, 0)
        carCtx.restore()
      }
    }
  }

  return carCanvas
}

export default function RecapShareModal({
  open,
  onClose,
  recap,
  periodTitle,
  carTitle,
  carSubtitle,
  modelId,
  exteriorColor,
}: RecapShareModalProps) {
  const {
    t,
    distanceUnit,
    efficiencyUnit,
    formatDistance,
    formatDistanceWithUnit,
    formatEfficiency,
    formatTempWithUnit,
    formatCurrency,
    formatDate,
  } = usePreferences()
  const { isPro } = useProLicense()
  const [template, setTemplate] = useState<ShareCardTemplate>('flight')
  const [placePrivacy, setPlacePrivacy] = useState<PlacePrivacyMode>('city')
  const [showWatermarkInPro, setShowWatermarkInPro] = useState(false)
  const hideWatermark = isPro && !showWatermarkInPro
  const [previewUrl, setPreviewUrl] = useState('')
  const [rendering, setRendering] = useState(false)
  const [exporting, setExporting] = useState<'share' | 'download' | null>(null)
  const [feedback, setFeedback] = useState('')
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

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

    async function renderRecapPoster() {
      setRendering(true)
      const pixelRatio = getExportPixelRatio()
      const hasTemp =
        recap.driving.minOutsideTemp != null && recap.driving.maxOutsideTemp != null
      const hasUnpriced = recap.charging.unpricedCount > 0
      const hasLongest = recap.driving.longestTrip != null
      const hasTopPlaces =
        placePrivacy !== 'hidden' && Boolean(recap.driving.topCity || recap.charging.topPlace)

      const carDrawW = 200
      const carDrawH = 104
      const [carSprite] = await Promise.all([
        renderTintedCarCanvas(
          modelId,
          exteriorColor,
          Math.round(carDrawW * pixelRatio),
          Math.round(carDrawH * pixelRatio)
        ),
        waitForFontsReady(),
      ])
      if (cancelled) return

      const carBlockH = carSprite ? carDrawH + 14 : 0

      // 精准按实际渲染段落累加高度（温度与平均能耗同行，不重复加算），紧致均衡
      let cardH = 446 + carBlockH
      if (hasLongest) cardH += 64
      if (hasTopPlaces) cardH += 54
      if (hasUnpriced) cardH += 20
      if (hideWatermark) cardH -= 28

      const canvas = document.createElement('canvas')
      canvas.width = Math.round(CARD_W * pixelRatio)
      canvas.height = Math.round(cardH * pixelRatio)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        if (!cancelled) setRendering(false)
        return
      }

      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.scale(pixelRatio, pixelRatio)

      const pal = getRecapTemplatePalette(template)
      const {
        bg,
        barTrack,
        inkPrimary,
        inkSecondary,
        inkMuted,
        hairline,
        green,
        amber,
        dashedDivider,
      } = pal
      const fontSans =
        '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", sans-serif'
      const fontMono =
        '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'

      ctx.fillStyle = bg
      ctx.fillRect(0, 0, CARD_W, cardH)

      if (template === 'telemetry') {
        const glow = ctx.createRadialGradient(CARD_W * 0.5, 90, 14, CARD_W * 0.5, 90, 230)
        glow.addColorStop(0, 'rgba(56,189,248,0.12)')
        glow.addColorStop(1, 'rgba(11,14,20,0)')
        ctx.fillStyle = glow
        ctx.fillRect(0, 0, CARD_W, 280)
      }

      const padX = 28
      const contentW = CARD_W - padX * 2
      let y = 38

      // 顶部直出主标题与车型（不印冗余模板名称）
      ctx.textAlign = 'left'
      ctx.font = `700 24px ${fontSans}`
      ctx.fillStyle = inkPrimary
      ctx.fillText(truncateText(ctx, periodTitle, contentW), padX, y)

      y += 22
      ctx.font = `400 13px ${fontSans}`
      ctx.fillStyle = inkSecondary
      const vehicleLine = carSubtitle ? `${carTitle} · ${carSubtitle}` : carTitle
      ctx.fillText(truncateText(ctx, vehicleLine, contentW), padX, y)

      // 2D 车辆图（居中无框融入画布，匹配当前车型与车漆）
      if (carSprite) {
        const carX = (CARD_W - carDrawW) / 2
        const carY = y + 10

        // 暗夜模板增加极柔和棚拍环境背光，让深色车漆立体通透
        if (template === 'telemetry') {
          const halo = ctx.createRadialGradient(
            CARD_W / 2,
            carY + carDrawH * 0.52,
            8,
            CARD_W / 2,
            carY + carDrawH * 0.52,
            carDrawW * 0.58
          )
          halo.addColorStop(0, 'rgba(255,255,255,0.10)')
          halo.addColorStop(1, 'rgba(255,255,255,0)')
          ctx.fillStyle = halo
          ctx.fillRect(carX - 24, carY - 12, carDrawW + 48, carDrawH + 24)
        }

        // 3/4 透视精准贴地投影（沿实测车轮接地轴微倾 + 三处轮胎接触 AO，彻底消除后轮悬空感）
        const isDarkCanvas = template === 'telemetry'
        const shadowRgb = isDarkCanvas ? '0,0,0' : '15,23,42'
        const ambientAlpha = isDarkCanvas ? 0.54 : 0.14
        const contactAlpha = isDarkCanvas ? 0.78 : 0.28
        const drawEllipticalShadow = (
          nx: number,
          ny: number,
          nrx: number,
          nry: number,
          deg: number,
          alpha: number
        ) => {
          ctx.save()
          const cx = carX + carDrawW * nx
          const cy = carY + carDrawH * ny
          const rx = carDrawW * nrx
          const ry = carDrawH * nry
          ctx.translate(cx, cy)
          if (deg !== 0) ctx.rotate((deg * Math.PI) / 180)
          ctx.scale(1, ry / Math.max(rx, 1))
          const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, rx)
          grad.addColorStop(0, `rgba(${shadowRgb},${alpha})`)
          grad.addColorStop(0.55, `rgba(${shadowRgb},${(alpha * 0.38).toFixed(3)})`)
          grad.addColorStop(1, `rgba(${shadowRgb},0)`)
          ctx.fillStyle = grad
          ctx.beginPath()
          ctx.arc(0, 0, rx, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
        // 整车斜向底盘影 + 前后轮连线补影 + 三轮接地接触影
        drawEllipticalShadow(0.52, 0.846, 0.395, 0.096, -6.5, ambientAlpha)
        drawEllipticalShadow(0.69, 0.862, 0.235, 0.044, -10.7, ambientAlpha)
        drawEllipticalShadow(0.168, 0.873, 0.072, 0.025, 0, contactAlpha)
        drawEllipticalShadow(0.495, 0.938, 0.088, 0.031, 0, contactAlpha)
        drawEllipticalShadow(0.882, 0.798, 0.074, 0.027, 0, contactAlpha)

        ctx.drawImage(carSprite, carX, carY, carDrawW, carDrawH)
        y += carBlockH
      }

      const drawDivider = (dy: number) => {
        ctx.save()
        ctx.strokeStyle = hairline
        ctx.lineWidth = 1
        if (dashedDivider) ctx.setLineDash([4, 3])
        ctx.beginPath()
        ctx.moveTo(padX, dy)
        ctx.lineTo(padX + contentW, dy)
        ctx.stroke()
        ctx.restore()
      }

      // 区块 1：里程与足迹
      y += 16
      drawDivider(y)
      y += 24

      ctx.font = `400 12px ${fontSans}`
      ctx.fillStyle = inkMuted
      ctx.fillText(t('recap.totalDistance'), padX, y)

      y += 38
      ctx.font = template === 'telemetry' ? `700 34px ${fontMono}` : `700 36px ${fontSans}`
      ctx.fillStyle = inkPrimary
      const distNum = formatDistance(recap.driving.totalDistanceKm, 1)
      ctx.fillText(distNum, padX, y)
      const distNumW = ctx.measureText(distNum).width
      ctx.font = `500 15px ${fontSans}`
      ctx.fillStyle = inkSecondary
      ctx.fillText(` ${distanceUnit}`, padX + distNumW + 2, y - 2)

      y += 30
      const driveCols = [
        { label: t('recap.tripCount'), value: String(recap.driving.tripCount) },
        { label: t('recap.cityCount'), value: String(recap.driving.cityCount) },
        { label: t('recap.driveDuration'), value: formatDuration(recap.driving.totalDurationMin) },
      ]
      const col3W = contentW / 3
      driveCols.forEach((item, idx) => {
        const cx = padX + idx * col3W
        ctx.font = `400 12px ${fontSans}`
        ctx.fillStyle = inkMuted
        ctx.fillText(item.label, cx, y)
        ctx.font = template === 'telemetry' ? `600 16px ${fontMono}` : `600 17px ${fontSans}`
        ctx.fillStyle = inkPrimary
        ctx.fillText(truncateText(ctx, item.value, col3W - 8), cx, y + 22)
      })
      y += 36

      // 最远一程（去掉深灰圆角底框，改为细分割线无框排版）
      if (recap.driving.longestTrip) {
        const lt = recap.driving.longestTrip
        y += 14
        drawDivider(y)
        y += 20

        ctx.font = `400 12px ${fontSans}`
        ctx.fillStyle = inkMuted
        ctx.fillText(
          `${t('recap.longestTrip')} · ${formatDate(lt.startDate)}`,
          padX,
          y
        )

        let routeText = formatDistanceWithUnit(lt.distanceKm, 1)
        if (placePrivacy === 'full') {
          const s = lt.startAddress || t('common.origin')
          const e = lt.endAddress || t('common.destination')
          routeText = `${formatDistanceWithUnit(lt.distanceKm, 1)} · ${s} → ${e}`
        } else if (placePrivacy === 'city') {
          const s = maskCity(lt.startCity, lt.startAddress, t('tripShare.cityOrigin'))
          const e = maskCity(lt.endCity, lt.endAddress, t('tripShare.cityDestination'))
          routeText = `${formatDistanceWithUnit(lt.distanceKm, 1)} · ${s} → ${e}`
        }

        ctx.font = `600 15px ${fontSans}`
        ctx.fillStyle = inkPrimary
        ctx.fillText(truncateText(ctx, routeText, contentW), padX, y + 22)
        y += 30
      }

      // 高频足迹（开启完全隐藏地点时不展示）
      if (placePrivacy !== 'hidden' && (recap.driving.topCity || recap.charging.topPlace)) {
        y += 22
        const halfW = contentW / 2
        if (recap.driving.topCity) {
          ctx.font = `400 12px ${fontSans}`
          ctx.fillStyle = inkMuted
          ctx.fillText(t('recap.topCity'), padX, y)
          ctx.font = `600 15px ${fontSans}`
          ctx.fillStyle = inkPrimary
          ctx.fillText(
            truncateText(
              ctx,
              `${recap.driving.topCity.name} (${recap.driving.topCity.count})`,
              halfW - 10
            ),
            padX,
            y + 21
          )
        }
        if (recap.charging.topPlace) {
          const maskedChargerLabel =
            recap.charging.topPlace.category === 'home'
              ? t('recap.homeChargerLabel')
              : recap.charging.topPlace.category === 'fast'
                ? t('recap.fastChargerLabel')
                : t('recap.acChargerLabel')
          const chargePlaceName =
            placePrivacy === 'full' ? recap.charging.topPlace.name : maskedChargerLabel
          ctx.font = `400 12px ${fontSans}`
          ctx.fillStyle = inkMuted
          ctx.fillText(t('recap.topChargePlace'), padX + halfW, y)
          ctx.font = `600 15px ${fontSans}`
          ctx.fillStyle = inkPrimary
          ctx.fillText(
            truncateText(
              ctx,
              `${chargePlaceName} (${recap.charging.topPlace.count})`,
              halfW - 4
            ),
            padX + halfW,
            y + 21
          )
        }
        y += 32
      }

      // 区块 2：补能与费用
      y += 18
      drawDivider(y)
      y += 24

      const chargeCols = [
        {
          label: t('charges.pricedCost'),
          value:
            recap.charging.pricedCount > 0 ? formatCurrency(recap.charging.pricedCost) : '—',
        },
        {
          label: t('charges.totalEnergy'),
          value: `${recap.charging.totalKwh.toFixed(1).replace(/\.0$/, '')} kWh`,
        },
        {
          label: t('charges.avgCostPerKwh'),
          value:
            recap.charging.avgCostPerKwh != null
              ? `${formatCurrency(recap.charging.avgCostPerKwh, 2)}/kWh`
              : '—',
        },
      ]
      chargeCols.forEach((item, idx) => {
        const cx = padX + idx * col3W
        ctx.font = `400 12px ${fontSans}`
        ctx.fillStyle = inkMuted
        ctx.fillText(item.label, cx, y)
        ctx.font = `600 16px ${fontSans}`
        ctx.fillStyle = inkPrimary
        ctx.fillText(truncateText(ctx, item.value, col3W - 6), cx, y + 22)
      })

      y += 40
      // AC/DC 占比条
      ctx.font = `400 12px ${fontSans}`
      ctx.fillStyle = inkSecondary
      ctx.fillText(
        `${t('charges.acSlow')} ${recap.charging.acPct}%`,
        padX,
        y
      )
      ctx.textAlign = 'right'
      ctx.fillText(
        `${t('charges.dcFast')} ${recap.charging.dcPct}%`,
        padX + contentW,
        y
      )
      ctx.textAlign = 'left'

      y += 8
      drawRoundedRect(ctx, padX, y, contentW, 6, 3)
      ctx.fillStyle = barTrack
      ctx.fill()
      if (recap.charging.acPct > 0) {
        drawRoundedRect(ctx, padX, y, (contentW * recap.charging.acPct) / 100, 6, 3)
        ctx.fillStyle = green
        ctx.fill()
      }
      if (recap.charging.dcPct > 0) {
        const acW = (contentW * recap.charging.acPct) / 100
        drawRoundedRect(ctx, padX + acW, y, contentW - acW, 6, 3)
        ctx.fillStyle = amber
        ctx.fill()
      }
      y += 14

      if (hasUnpriced) {
        y += 14
        ctx.font = `400 12px ${fontSans}`
        ctx.fillStyle = inkMuted
        ctx.fillText(
          truncateText(
            ctx,
            t('charges.unpricedNote', {
              count: recap.charging.unpricedCount,
              kwh: recap.charging.unpricedEnergyKwh.toFixed(1),
            }),
            contentW
          ),
          padX,
          y
        )
        y += 6
      }

      // 区块 3：能耗与四季温度
      y += 18
      drawDivider(y)
      y += 24

      const avgEff = formatEfficiency(recap.driving.avgWhPerKm)
      const halfW = contentW / 2
      ctx.font = `400 12px ${fontSans}`
      ctx.fillStyle = inkMuted
      ctx.fillText(t('recap.avgEfficiency'), padX, y)
      ctx.font = `600 18px ${fontSans}`
      ctx.fillStyle = inkPrimary
      ctx.fillText(
        avgEff != null ? `${avgEff} ${efficiencyUnit}` : '—',
        padX,
        y + 23
      )

      if (hasTemp) {
        ctx.font = `400 12px ${fontSans}`
        ctx.fillStyle = inkMuted
        ctx.fillText(t('recap.tempRange'), padX + halfW, y)
        ctx.font = `600 18px ${fontSans}`
        ctx.fillStyle = inkPrimary
        ctx.fillText(
          `${formatTempWithUnit(recap.driving.minOutsideTemp, 0)} ~ ${formatTempWithUnit(
            recap.driving.maxOutsideTemp,
            0
          )}`,
          padX + halfW,
          y + 23
        )
      }

      // 底部极简水印（Community 保留矢量 Logo + 版权落款，Pro 激活后可隐藏）
      if (!hideWatermark) {
        drawDivider(cardH - 40)
        drawPosterWatermark(ctx, {
          rightX: padX + contentW,
          centerY: cardH - 20,
          color: inkPrimary,
          isDark: template === 'telemetry',
        })
      }

      if (cancelled) return
      canvasRef.current = canvas
      try {
        setPreviewUrl(canvas.toDataURL('image/png'))
      } catch {
        setPreviewUrl('')
      } finally {
        if (!cancelled) setRendering(false)
      }
    }

    void renderRecapPoster()
    return () => {
      cancelled = true
    }
  }, [
    open,
    template,
    placePrivacy,
    hideWatermark,
    recap,
    periodTitle,
    carTitle,
    carSubtitle,
    modelId,
    exteriorColor,
    t,
    distanceUnit,
    efficiencyUnit,
    formatDistance,
    formatDistanceWithUnit,
    formatEfficiency,
    formatTempWithUnit,
    formatCurrency,
    formatDate,
  ])

  async function handleDownload() {
    if (exporting !== null || rendering) return
    setFeedback('')
    setExporting('download')
    try {
      const blob = await canvasToPngBlob(canvasRef.current)
      if (!blob) return
      triggerBlobDownload(blob, `matedrive-recap-${recap.period}.png`)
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
        filename: `matedrive-recap-${recap.period}.png`,
        title: periodTitle,
      })
      if (result === 'downloaded') {
        setFeedback(t('tripShare.savedHint'))
      }
    } finally {
      setExporting(null)
    }
  }

  if (!open || typeof document === 'undefined') return null

  const addressMasked = placePrivacy !== 'full'

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('recap.shareModalTitle')}
    >
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        className="sheet-enter relative z-10 flex max-h-[92dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
        style={{
          background: 'var(--canvas-bg)',
          boxShadow: 'var(--dock-shadow)',
        }}
      >
        <div className="flex items-center justify-between px-5 py-3.5 hairline-b">
          <h2 className="text-[16px] font-semibold ink-primary">{t('recap.shareModalTitle')}</h2>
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

        <div className="no-scrollbar overflow-y-auto overscroll-contain px-4 pb-5 pt-3.5 sm:px-5">
          {/* 4 套风格模板平滑切换器（左右边距对称居中） */}
          <div
            className="relative mb-3.5 grid w-full grid-cols-4 rounded-xl p-1"
            style={{ background: 'var(--surface-tint)' }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-1 left-1 top-1 rounded-[8px] shadow-sm transition-transform"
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

          <div className="mx-auto w-full max-w-[300px]">
            <div
              className="relative overflow-hidden rounded-2xl"
              style={{
                background: 'var(--surface-tint)',
                boxShadow: '0 10px 30px rgba(0, 0, 0, 0.12)',
              }}
            >
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt={t('recap.sharePreviewAlt')}
                  className="block h-auto w-full"
                />
              ) : (
                <div className="flex h-64 items-center justify-center text-[13px] ink-muted">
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

          {/* 地点脱敏隐私开关（与标题行精准对齐）+ 平滑滑动分段器 */}
          <div className="mt-4 hairline-t hairline-b">
            <button
              type="button"
              role="switch"
              aria-checked={addressMasked}
              onClick={() => setPlacePrivacy(addressMasked ? 'full' : 'city')}
              className="flex w-full items-start justify-between gap-4 py-3 text-left transition-opacity focus:outline-none active:opacity-80"
            >
              <div className="min-w-0">
                <div className="text-[15px] font-medium leading-[22px] ink-primary">
                  {t('recap.maskPlaces')}
                </div>
                <div className="mt-0.5 text-[13px] ink-muted">
                  {t('recap.maskPlacesDesc')}
                </div>
              </div>
              <span
                aria-hidden="true"
                className="relative mt-[1px] inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-200"
                style={{
                  background: addressMasked ? 'var(--accent-green)' : 'var(--surface-tint)',
                }}
              >
                <span
                  className="block h-[16px] w-[16px] rounded-full bg-white shadow-sm transition-transform duration-200"
                  style={{
                    transform: addressMasked ? 'translateX(16px)' : 'translateX(0px)',
                  }}
                />
              </span>
            </button>

            {addressMasked ? (
              <div className="pb-3">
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
                      transform:
                        placePrivacy === 'hidden' ? 'translateX(100%)' : 'translateX(0%)',
                      transitionTimingFunction: 'var(--ease-out-expo)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      if (e.detail > 0) e.currentTarget.blur()
                      setPlacePrivacy('city')
                    }}
                    className={`relative z-10 min-h-[30px] rounded-[9px] px-3 text-[13px] transition-colors focus:outline-none ${
                      placePrivacy === 'city' ? 'font-medium text-white' : 'ink-secondary'
                    }`}
                  >
                    {t('tripShare.addressCityOnly')}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      if (e.detail > 0) e.currentTarget.blur()
                      setPlacePrivacy('hidden')
                    }}
                    className={`relative z-10 min-h-[30px] rounded-[9px] px-3 text-[13px] transition-colors focus:outline-none ${
                      placePrivacy === 'hidden' ? 'font-medium text-white' : 'ink-secondary'
                    }`}
                  >
                    {t('tripShare.addressHideAll')}
                  </button>
                </div>
              </div>
            ) : null}

            {/* Pro 专属：隐藏底部品牌水印（默认开启） */}
            {isPro ? (
              <div className="hairline-t">
                <button
                  type="button"
                  role="switch"
                  aria-checked={hideWatermark}
                  onClick={() => setShowWatermarkInPro(hideWatermark)}
                  className="flex w-full items-start justify-between gap-4 py-3 text-left transition-opacity focus:outline-none active:opacity-80"
                >
                  <div className="min-w-0">
                    <div className="text-[15px] font-medium leading-[22px] ink-primary">
                      {t('tripShare.hideWatermark')}
                    </div>
                    <div className="mt-0.5 text-[13px] ink-muted">
                      {t('tripShare.hideWatermarkDesc')}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className="relative mt-[1px] inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-200"
                    style={{
                      background: hideWatermark ? 'var(--accent-green)' : 'var(--surface-tint)',
                    }}
                  >
                    <span
                      className="block h-[16px] w-[16px] rounded-full bg-white shadow-sm transition-transform duration-200"
                      style={{
                        transform: hideWatermark ? 'translateX(16px)' : 'translateX(0px)',
                      }}
                    />
                  </span>
                </button>
              </div>
            ) : null}
          </div>

          {feedback ? (
            <p className="mt-2.5 text-center text-[13px] ink-secondary">{feedback}</p>
          ) : null}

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
