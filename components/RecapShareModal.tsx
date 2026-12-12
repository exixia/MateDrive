'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { RecapResponse } from '@/app/api/recap/route'
import { usePreferences } from '@/components/PreferencesProvider'
import { formatDuration } from '@/lib/utils'

type PlacePrivacyMode = 'city' | 'hidden' | 'full'

interface RecapShareModalProps {
  open: boolean
  onClose: () => void
  recap: RecapResponse
  periodTitle: string
  carTitle: string
  carSubtitle: string
}

const CARD_W = 380
const SCALE = 3 // 3x Retina (1140px wide)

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

export default function RecapShareModal({
  open,
  onClose,
  recap,
  periodTitle,
  carTitle,
  carSubtitle,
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
  const [placePrivacy, setPlacePrivacy] = useState<PlacePrivacyMode>('city')
  const [previewUrl, setPreviewUrl] = useState('')
  const [sharing, setSharing] = useState(false)
  const [feedback, setFeedback] = useState('')
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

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

    const hasTemp =
      recap.driving.minOutsideTemp != null && recap.driving.maxOutsideTemp != null
    const hasUnpriced = recap.charging.unpricedCount > 0
    const hasLongest = recap.driving.longestTrip != null

    // 动态计算长图高度，无冗余留白
    let cardH = 560
    if (hasLongest) cardH += 66
    if (hasUnpriced) cardH += 24
    if (hasTemp) cardH += 56
    if (placePrivacy !== 'hidden' && (recap.driving.topCity || recap.charging.topPlace)) {
      cardH += 56
    }

    const canvas = document.createElement('canvas')
    canvas.width = CARD_W * SCALE
    canvas.height = cardH * SCALE
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.scale(SCALE, SCALE)

    const isDark = document.documentElement.classList.contains('dark')
    const bg = isDark ? '#111318' : '#F7F8FA'
    const tint = isDark ? '#1A1E27' : '#ECEFF4'
    const inkPrimary = isDark ? '#F5F6F8' : '#111318'
    const inkSecondary = isDark ? '#A6AEBC' : '#586070'
    const inkMuted = isDark ? '#707887' : '#8A93A2'
    const hairline = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(17,19,24,0.08)'
    const green = isDark ? '#34D399' : '#10B981'
    const amber = isDark ? '#FBBF24' : '#F59E0B'
    const fontSans =
      '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", sans-serif'

    ctx.fillStyle = bg
    ctx.fillRect(0, 0, CARD_W, cardH)

    const padX = 28
    const contentW = CARD_W - padX * 2
    let y = 38

    // 顶部标题与车型
    ctx.textAlign = 'left'
    ctx.font = `600 12px ${fontSans}`
    ctx.fillStyle = inkMuted
    ctx.fillText('MATEDRIVE RECAP', padX, y)

    y += 28
    ctx.font = `700 24px ${fontSans}`
    ctx.fillStyle = inkPrimary
    ctx.fillText(truncateText(ctx, periodTitle, contentW), padX, y)

    y += 22
    ctx.font = `400 13px ${fontSans}`
    ctx.fillStyle = inkSecondary
    const vehicleLine = carSubtitle ? `${carTitle} · ${carSubtitle}` : carTitle
    ctx.fillText(truncateText(ctx, vehicleLine, contentW), padX, y)

    const drawDivider = (dy: number) => {
      ctx.strokeStyle = hairline
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(padX, dy)
      ctx.lineTo(padX + contentW, dy)
      ctx.stroke()
    }

    // 区块 1：里程与足迹
    y += 22
    drawDivider(y)
    y += 26

    ctx.font = `400 12px ${fontSans}`
    ctx.fillStyle = inkMuted
    ctx.fillText(t('recap.totalDistance'), padX, y)

    y += 38
    ctx.font = `700 36px ${fontSans}`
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
      ctx.font = `600 17px ${fontSans}`
      ctx.fillStyle = inkPrimary
      ctx.fillText(truncateText(ctx, item.value, col3W - 8), cx, y + 22)
    })
    y += 36

    // 最远一程
    if (recap.driving.longestTrip) {
      const lt = recap.driving.longestTrip
      y += 14
      drawRoundedRect(ctx, padX, y, contentW, 56, 12)
      ctx.fillStyle = tint
      ctx.fill()

      ctx.font = `500 12px ${fontSans}`
      ctx.fillStyle = inkMuted
      ctx.fillText(
        `${t('recap.longestTrip')} · ${formatDate(lt.startDate)}`,
        padX + 14,
        y + 20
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

      ctx.font = `600 14px ${fontSans}`
      ctx.fillStyle = inkPrimary
      ctx.fillText(truncateText(ctx, routeText, contentW - 28), padX + 14, y + 41)
      y += 56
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
    y += 26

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
    ctx.fillStyle = tint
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
    y += 26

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

    // 底部极简水印
    const footerY = cardH - 22
    drawDivider(footerY - 18)
    ctx.font = `600 12px ${fontSans}`
    ctx.fillStyle = inkSecondary
    ctx.textAlign = 'left'
    ctx.fillText('MateDrive', padX, footerY)

    ctx.font = `400 11.5px ${fontSans}`
    ctx.fillStyle = inkMuted
    ctx.textAlign = 'right'
    ctx.fillText(t('recap.watermarkTag'), padX + contentW, footerY)

    canvasRef.current = canvas
    let nextUrl = ''
    try {
      nextUrl = canvas.toDataURL('image/png')
    } catch {
      nextUrl = ''
    }
    const rafId = requestAnimationFrame(() => {
      setPreviewUrl(nextUrl)
    })
    return () => cancelAnimationFrame(rafId)
  }, [
    open,
    placePrivacy,
    recap,
    periodTitle,
    carTitle,
    carSubtitle,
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
    link.download = `matedrive-recap-${recap.period}.png`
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
      const file = new File([blob], `matedrive-recap-${recap.period}.png`, {
        type: 'image/png',
      })
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: periodTitle,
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
        className="relative z-10 flex max-h-[92dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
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

        <div className="overflow-y-auto px-5 pb-5 pt-4">
          <div className="mx-auto w-full max-w-[300px]">
            <div
              className="overflow-hidden rounded-2xl"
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
            </div>
            <p className="mt-2 text-center text-[13px] ink-muted">
              {t('tripShare.longPressHint')}
            </p>
          </div>

          {/* 地点脱敏隐私开关 */}
          <div className="mt-4 py-3 hairline-t hairline-b">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[15px] font-medium ink-primary">
                  {t('recap.maskPlaces')}
                </div>
                <div className="mt-0.5 text-[13px] ink-muted">
                  {t('recap.maskPlacesDesc')}
                </div>
              </div>
              <input
                type="checkbox"
                checked={addressMasked}
                onChange={(e) => setPlacePrivacy(e.target.checked ? 'city' : 'full')}
                className="h-5 w-5 shrink-0 accent-[var(--ink-primary)]"
              />
            </label>

            {addressMasked ? (
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlacePrivacy('city')}
                  className={`min-h-[34px] rounded-full px-3 text-[13px] font-medium transition-opacity active:opacity-70 ${
                    placePrivacy === 'city' ? 'btn-primary' : 'btn-secondary'
                  }`}
                >
                  {t('tripShare.addressCityOnly')}
                </button>
                <button
                  type="button"
                  onClick={() => setPlacePrivacy('hidden')}
                  className={`min-h-[34px] rounded-full px-3 text-[13px] font-medium transition-opacity active:opacity-70 ${
                    placePrivacy === 'hidden' ? 'btn-primary' : 'btn-secondary'
                  }`}
                >
                  {t('tripShare.addressHideAll')}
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
