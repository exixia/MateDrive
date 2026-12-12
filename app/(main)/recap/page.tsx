'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import type { RecapResponse } from '@/app/api/recap/route'
import { usePreferences } from '@/components/PreferencesProvider'
import RecapShareModal from '@/components/RecapShareModal'
import SecondaryTopBar from '@/components/SecondaryTopBar'
import Stat, { DurationValue } from '@/components/Stat'
import { useCachedFetch } from '@/hooks/use-cached-fetch'
import { useSelectedCar } from '@/hooks/use-selected-car'
import { carModelLabel, inferCarModel } from '@/lib/car-models'
import { trimTitle } from '@/lib/tesla-image'

export default function RecapPage() {
  const { carId, car } = useSelectedCar()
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
  const [period, setPeriod] = useState<string>('last_12m')
  const [activeSlide, setActiveSlide] = useState(0)
  const [shareOpen, setShareOpen] = useState(false)
  const deckRef = useRef<HTMLDivElement>(null)

  const cacheKey = carId != null ? `recap-v1:${carId}:${period}` : null
  const url =
    carId != null
      ? `/api/recap?${new URLSearchParams({ carId: String(carId), period })}`
      : null
  const { data: recap, error, retry } = useCachedFetch<RecapResponse>(cacheKey, url, 60_000)

  const periodOptions = useMemo(() => {
    const years = recap?.availableYears ?? []
    const items: Array<{ key: string; label: string }> = [
      { key: 'last_12m', label: t('recap.periodLast12m') },
      ...years.map((yr) => ({ key: String(yr), label: t('recap.periodYear', { year: yr }) })),
      { key: 'all', label: t('recap.periodAll') },
    ]
    return items
  }, [recap?.availableYears, t])

  const periodTitle =
    period === 'all'
      ? t('recap.titleAll')
      : period === 'last_12m'
        ? t('recap.titleLast12m')
        : t('recap.titleYear', { year: period })

  const modelId = inferCarModel(
    car?.model ?? null,
    car?.marketing_name ?? null,
    car?.trim_badging ?? null,
    car?.model_override ?? null,
    car?.exterior_color ?? null
  )
  const carTitle = car?.name?.trim() || 'MateDrive'
  const carSubtitle = [
    carModelLabel(modelId, t),
    car ? trimTitle(car.marketing_name, car.trim_badging, t) : null,
  ]
    .filter((part): part is string => Boolean(part && part !== '—'))
    .join(' · ')

  const isLoaded = recap != null
  const avgEff = formatEfficiency(recap?.driving.avgWhPerKm)
  const hasTemp =
    recap?.driving.minOutsideTemp != null && recap?.driving.maxOutsideTemp != null

  const slideCount = 4

  function scrollToSlide(idx: number) {
    const deck = deckRef.current
    if (!deck) return
    const child = deck.children[idx] as HTMLElement | undefined
    if (child) {
      child.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' })
    }
    setActiveSlide(idx)
  }

  function handleDeckScroll() {
    const deck = deckRef.current
    if (!deck || deck.clientWidth <= 0) return
    const nextIdx = Math.round(deck.scrollLeft / deck.clientWidth)
    if (nextIdx >= 0 && nextIdx < slideCount && nextIdx !== activeSlide) {
      setActiveSlide(nextIdx)
    }
  }

  return (
    <div className="page-enter">
      <SecondaryTopBar
        title={t('recap.title')}
        fallbackHref="/analytics"
        rightSlot={
          <button
            type="button"
            disabled={!isLoaded}
            onClick={() => setShareOpen(true)}
            aria-label={t('recap.exportAria')}
            className="-mr-2 -my-1 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full ink-secondary transition-colors hover:bg-[var(--surface-tint)] active:opacity-60 disabled:opacity-35"
          >
            <svg
              className="h-[19px] w-[19px]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.85"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
              <polyline points="16 6 12 2 8 6" />
              <line x1="12" x2="12" y1="2" y2="15" />
            </svg>
          </button>
        }
      />

      <main className="px-6 pb-14 pt-4">
        {/* 阶段 / 年份切换条 */}
        <div className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 no-scrollbar">
          {periodOptions.map((item) => {
            const active = period === item.key
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setPeriod(item.key)
                  scrollToSlide(0)
                }}
                className={`min-h-[36px] shrink-0 rounded-full px-3.5 text-[13px] font-medium transition-opacity active:opacity-70 ${
                  active ? 'btn-primary' : 'btn-secondary'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </div>

        {/* 车辆与周期标题 */}
        <div className="mt-5">
          <h2 className="text-[22px] font-semibold tracking-[-0.02em] ink-primary">
            {periodTitle}
          </h2>
          <p className="mt-1 text-[13px] ink-muted">
            {carSubtitle ? `${carTitle} · ${carSubtitle}` : carTitle}
          </p>
        </div>

        {error && !isLoaded ? (
          <div className="py-16 text-center">
            <button
              type="button"
              onClick={retry}
              className="inline-flex min-h-[40px] items-center gap-1 px-3 text-[14px] ink-secondary active:opacity-60"
            >
              <span>{t('common.loadFailed')} ·</span>
              <span style={{ color: 'var(--accent-sky)' }}>{t('common.tapToRetry')}</span>
            </button>
          </div>
        ) : !isLoaded ? (
          <div className="py-16 text-center text-[14px] ink-muted">{t('recap.loading')}</div>
        ) : (
          <>
            {/* 可左右滑动的分屏里程碑卡片 */}
            <div
              ref={deckRef}
              onScroll={handleDeckScroll}
              className="mt-5 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 no-scrollbar"
            >
              {/* 卡片 1：里程与足迹 */}
              <section
                className="w-full shrink-0 snap-start rounded-3xl p-6"
                style={{ background: 'var(--surface-tint)' }}
              >
                <div className="text-[13px] font-medium ink-muted">{t('recap.cardOverview')}</div>
                <div className="mt-5 tabular-nums">
                  <div className="text-[13px] ink-secondary">{t('recap.totalDistance')}</div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="text-[42px] font-semibold leading-none tracking-[-0.03em] ink-primary">
                      {formatDistance(recap.driving.totalDistanceKm, 1)}
                    </span>
                    <span className="text-[16px] font-medium ink-secondary">{distanceUnit}</span>
                  </div>
                </div>

                <div className="mt-7 grid grid-cols-3 gap-3 pt-5 tabular-nums hairline-t">
                  <Stat label={t('recap.tripCount')} value={recap.driving.tripCount} />
                  <Stat
                    label={t('recap.cityCount')}
                    value={recap.driving.cityCount}
                    align="center"
                  />
                  <Stat
                    label={t('recap.driveDuration')}
                    value={<DurationValue minutes={recap.driving.totalDurationMin} allowZero />}
                    align="right"
                  />
                </div>
              </section>

              {/* 卡片 2：最远一程与高频足迹 */}
              <section
                className="w-full shrink-0 snap-start rounded-3xl p-6"
                style={{ background: 'var(--surface-tint)' }}
              >
                <div className="text-[13px] font-medium ink-muted">{t('recap.cardHighlights')}</div>

                {recap.driving.longestTrip ? (
                  <Link
                    href={`/trip/${recap.driving.longestTrip.id}`}
                    className="mt-4 block pb-5 transition-opacity active:opacity-70 hairline-b"
                  >
                    <div className="flex items-center justify-between text-[13px] ink-muted">
                      <span>{t('recap.longestTrip')}</span>
                      <span className="tabular-nums">
                        {formatDate(recap.driving.longestTrip.startDate)} ›
                      </span>
                    </div>
                    <div className="mt-1.5 text-[28px] font-semibold tracking-[-0.02em] tabular-nums ink-primary">
                      {formatDistanceWithUnit(recap.driving.longestTrip.distanceKm, 1)}
                    </div>
                    <div className="mt-1.5 truncate text-[14px] ink-secondary">
                      {recap.driving.longestTrip.startAddress || t('common.origin')} →{' '}
                      {recap.driving.longestTrip.endAddress || t('common.destination')}
                    </div>
                  </Link>
                ) : (
                  <div className="mt-4 pb-5 text-[14px] ink-muted hairline-b">
                    {t('recap.noTrips')}
                  </div>
                )}

                <div className="mt-5 grid grid-cols-2 gap-4 tabular-nums">
                  <div className="min-w-0">
                    <div className="text-[13px] ink-muted">{t('recap.topCity')}</div>
                    <div className="mt-1 truncate text-[16px] font-semibold ink-primary">
                      {recap.driving.topCity?.name ?? '—'}
                    </div>
                    {recap.driving.topCity ? (
                      <div className="mt-0.5 text-[13px] ink-muted">
                        {t('recap.visitCount', { count: recap.driving.topCity.count })}
                      </div>
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] ink-muted">{t('recap.topChargePlace')}</div>
                    <div className="mt-1 truncate text-[16px] font-semibold ink-primary">
                      {recap.charging.topPlace?.name ?? '—'}
                    </div>
                    {recap.charging.topPlace ? (
                      <div className="mt-0.5 text-[13px] ink-muted">
                        {t('recap.chargePlaceSummary', {
                          count: recap.charging.topPlace.count,
                          kwh: recap.charging.topPlace.totalKwh.toFixed(1),
                        })}
                      </div>
                    ) : null}
                  </div>
                </div>
              </section>

              {/* 卡片 3：补能与电费账单 */}
              <section
                className="w-full shrink-0 snap-start rounded-3xl p-6"
                style={{ background: 'var(--surface-tint)' }}
              >
                <div className="text-[13px] font-medium ink-muted">{t('recap.cardCharging')}</div>

                <div className="mt-5 grid grid-cols-3 gap-2 tabular-nums">
                  <Stat
                    label={t('charges.pricedCost')}
                    value={
                      recap.charging.pricedCount > 0
                        ? formatCurrency(recap.charging.pricedCost)
                        : '—'
                    }
                  />
                  <Stat
                    label={t('charges.totalEnergy')}
                    value={recap.charging.totalKwh.toFixed(1).replace(/\.0$/, '')}
                    unit="kWh"
                    align="center"
                  />
                  <Stat
                    label={t('charges.avgCostPerKwh')}
                    value={
                      recap.charging.avgCostPerKwh != null
                        ? formatCurrency(recap.charging.avgCostPerKwh, 2)
                        : '—'
                    }
                    unit={recap.charging.avgCostPerKwh != null ? '/kWh' : undefined}
                    align="right"
                  />
                </div>

                {/* AC / DC 占比条 */}
                <div className="mt-6">
                  <div className="mb-2 flex items-center justify-between text-[13px] tabular-nums">
                    <span className="ink-secondary">
                      {t('charges.acSlow')}{' '}
                      <strong className="font-medium ink-primary">{recap.charging.acPct}%</strong>
                    </span>
                    <span className="ink-secondary">
                      {t('charges.dcFast')}{' '}
                      <strong className="font-medium ink-primary">{recap.charging.dcPct}%</strong>
                    </span>
                  </div>
                  <div
                    className="flex h-2 w-full overflow-hidden rounded-full"
                    style={{ background: 'var(--canvas-bg)' }}
                  >
                    <div
                      style={{
                        width: `${recap.charging.acPct}%`,
                        background: 'var(--accent-green)',
                      }}
                    />
                    <div
                      style={{
                        width: `${recap.charging.dcPct}%`,
                        background: 'var(--accent-amber)',
                      }}
                    />
                  </div>
                </div>

                <p className="mt-4 text-[13px] tabular-nums ink-secondary">
                  {t('recap.chargeSessionTotal', { count: recap.charging.sessionCount })}
                </p>

                {recap.charging.unpricedCount > 0 ? (
                  <p className="mt-1.5 text-[13px] leading-relaxed tabular-nums ink-muted">
                    {t('charges.unpricedNote', {
                      count: recap.charging.unpricedCount,
                      kwh: recap.charging.unpricedEnergyKwh.toFixed(1),
                    })}
                  </p>
                ) : null}
              </section>

              {/* 卡片 4：能耗与四季温度 */}
              <section
                className="w-full shrink-0 snap-start rounded-3xl p-6"
                style={{ background: 'var(--surface-tint)' }}
              >
                <div className="text-[13px] font-medium ink-muted">{t('recap.cardEfficiency')}</div>

                <div className="mt-5 tabular-nums">
                  <div className="text-[13px] ink-secondary">{t('recap.avgEfficiency')}</div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="text-[40px] font-semibold leading-none tracking-[-0.03em] ink-primary">
                      {avgEff != null ? avgEff : '—'}
                    </span>
                    {avgEff != null ? (
                      <span className="text-[15px] font-medium ink-secondary">
                        {efficiencyUnit}
                      </span>
                    ) : null}
                  </div>
                </div>

                {hasTemp ? (
                  <div className="mt-7 grid grid-cols-2 gap-4 pt-5 tabular-nums hairline-t">
                    <div>
                      <div className="text-[13px] ink-muted">{t('recap.minTemp')}</div>
                      <div className="mt-1 text-[22px] font-semibold ink-primary">
                        {formatTempWithUnit(recap.driving.minOutsideTemp, 1)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[13px] ink-muted">{t('recap.maxTemp')}</div>
                      <div className="mt-1 text-[22px] font-semibold ink-primary">
                        {formatTempWithUnit(recap.driving.maxOutsideTemp, 1)}
                      </div>
                    </div>
                  </div>
                ) : null}
              </section>
            </div>

            {/* 滑动指示点 */}
            <div className="mt-3 flex items-center justify-center gap-2">
              {Array.from({ length: slideCount }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={t('recap.slideAria', { index: idx + 1 })}
                  onClick={() => scrollToSlide(idx)}
                  className="h-2 rounded-full transition-all"
                  style={{
                    width: activeSlide === idx ? '20px' : '8px',
                    background:
                      activeSlide === idx ? 'var(--ink-primary)' : 'var(--hairline-strong, var(--ink-muted))',
                    opacity: activeSlide === idx ? 1 : 0.35,
                  }}
                />
              ))}
            </div>

            {/* 底部导出长图按钮 */}
            <div className="mt-7">
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="btn-primary min-h-[46px] w-full rounded-full text-[15px] font-medium transition-opacity active:opacity-80"
              >
                {t('recap.exportLongImage')}
              </button>
              <p className="mt-2.5 text-center text-[13px] ink-muted">
                {t('recap.exportPrivacyHint')}
              </p>
            </div>

            <RecapShareModal
              open={shareOpen}
              onClose={() => setShareOpen(false)}
              recap={recap}
              periodTitle={periodTitle}
              carTitle={carTitle}
              carSubtitle={carSubtitle}
            />
          </>
        )}
      </main>
    </div>
  )
}
