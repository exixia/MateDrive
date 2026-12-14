'use client'

import { useState } from 'react'
import DrivingScoreCard from '@/components/DrivingScoreCard'
import { usePreferences } from '@/components/PreferencesProvider'
import SecondaryTopBar from '@/components/SecondaryTopBar'
import Stat, { DurationValue } from '@/components/Stat'
import TripMap from '@/components/TripMap'
import TripShareModal from '@/components/TripShareModal'
import TripTelemetryCurve from '@/components/TripTelemetryCurve'
import type { Position, Trip } from '@/lib/database'
import { calculateDistance } from '@/lib/utils'

function num(value: unknown): number | null {
  if (value == null || value === '') return null
  const parsed = globalThis.Number(value)
  return globalThis.Number.isFinite(parsed) ? parsed : null
}

function computeElevationChange(
  dbAscent: number | null,
  dbDescent: number | null,
  positions: Position[]
): { ascent: number; descent: number } {
  if (dbAscent != null && dbDescent != null && (dbAscent > 0 || dbDescent > 0)) {
    return { ascent: Math.round(dbAscent), descent: Math.round(dbDescent) }
  }
  let ascent = 0
  let descent = 0
  let prev: number | null = null
  for (const pos of positions) {
    const elev = num(pos.elevation)
    if (elev == null) continue
    if (prev != null) {
      const diff = elev - prev
      if (diff >= 2) ascent += diff
      else if (diff <= -2) descent += Math.abs(diff)
    }
    prev = elev
  }
  return { ascent: Math.round(ascent), descent: Math.round(descent) }
}

export default function TripDetailView({
  tripId,
  trip,
  positions,
}: {
  tripId: number
  trip: Trip
  positions: Position[]
}) {
  const {
    t,
    distanceUnit,
    efficiencyUnit,
    formatDistance,
    formatDistanceWithUnit,
    formatSpeedWithUnit,
    formatEfficiency,
    formatTempWithUnit,
    formatElevationWithUnit,
    formatDate,
    formatTime,
  } = usePreferences()
  const [shareOpen, setShareOpen] = useState(false)

  const distance = num(trip.distance) ?? calculateDistance(trip.start_km, trip.end_km) ?? 0
  const durationMin = num(trip.duration_min)
  const avgSpeed =
    distance > 0 && durationMin != null && durationMin > 0
      ? distance / (durationMin / 60)
      : null
  const maxSpeed = num(trip.speed_max)
  const outTemp = num(trip.outside_temp_avg)
  const maxPower = num(trip.power_max)
  const rawMinPower = num(trip.power_min)
  const regenPower = rawMinPower != null ? Math.abs(Math.round(rawMinPower)) : null

  const startRange = num(trip.start_rated_range_km)
  const endRange = num(trip.end_rated_range_km)
  const usedRangeKm = startRange != null && endRange != null ? startRange - endRange : null
  const rangeEfficiencyPct =
    distance >= 1 && usedRangeKm != null && usedRangeKm > 0.5
      ? Math.round((distance / usedRangeKm) * 100)
      : null
  const efficiency = num(trip.car_efficiency) ?? 0.15
  const kwhUsed = usedRangeKm != null ? Number((usedRangeKm * efficiency).toFixed(1)) : null
  const whPerKm =
    distance > 0 && kwhUsed != null && kwhUsed > 0
      ? Math.round((kwhUsed * 1000) / distance)
      : null
  const displayEff = formatEfficiency(whPerKm)

  const startSoc = num(trip.start_battery_level) ?? num(positions[0]?.battery_level)
  const endSoc = num(trip.end_battery_level) ?? num(positions[positions.length - 1]?.battery_level)
  const socDelta = startSoc != null && endSoc != null ? Math.round(startSoc - endSoc) : null

  const { ascent, descent } = computeElevationChange(num(trip.ascent), num(trip.descent), positions)
  const showElevation = ascent > 50 || descent > 50

  const secondaryMetrics: Array<[string, string]> = [
    [t('tripDetail.avgSpeed'), formatSpeedWithUnit(avgSpeed)],
    [t('tripDetail.maxSpeed'), formatSpeedWithUnit(maxSpeed)],
    [t('tripDetail.maxPower'), maxPower != null ? `${Math.round(maxPower)} kW` : '—'],
    [t('tripDetail.regenPower'), regenPower != null ? `${regenPower} kW` : '—'],
    [
      t('tripDetail.rangeEfficiency'),
      rangeEfficiencyPct != null ? `${rangeEfficiencyPct}%` : '—',
    ],
    [t('tripDetail.outsideTemp'), outTemp != null ? formatTempWithUnit(outTemp, 1) : '—'],
  ]
  if (showElevation) {
    const usedRangeLabel =
      usedRangeKm == null
        ? '—'
        : usedRangeKm < 0
          ? `+${formatDistanceWithUnit(Math.abs(usedRangeKm), 1)}`
          : formatDistanceWithUnit(usedRangeKm, 1)
    secondaryMetrics.push(
      [t('tripDetail.usedRange'), usedRangeLabel],
      [
        t('tripDetail.elevation'),
        `↑ ${formatElevationWithUnit(ascent)} · ↓ ${formatElevationWithUnit(descent)}`,
      ]
    )
  }

  const clampedStartSoc = startSoc != null ? Math.max(0, Math.min(100, startSoc)) : null
  const clampedEndSoc = endSoc != null ? Math.max(0, Math.min(100, endSoc)) : null
  const baseSocPct =
    clampedStartSoc != null && clampedEndSoc != null
      ? Math.min(clampedStartSoc, clampedEndSoc)
      : 0
  const deltaSocPct =
    clampedStartSoc != null && clampedEndSoc != null
      ? Math.abs(clampedStartSoc - clampedEndSoc)
      : 0
  const isRegenGain = socDelta != null && socDelta < 0

  const startDay = formatDate(trip.start_date)
  const endDay = trip.end_date ? formatDate(trip.end_date) : ''
  const startClock = formatTime(trip.start_date)
  const endTimeText = !trip.end_date
    ? t('common.inProgress')
    : endDay && endDay !== startDay
      ? `${endDay} ${formatTime(trip.end_date)}`
      : formatTime(trip.end_date)

  const distanceDisplay = `${formatDistance(distance, 1)} ${distanceUnit}`
  const efficiencyDisplay = displayEff != null ? `${displayEff} ${efficiencyUnit}` : '—'

  return (
    <div className="page-enter">
      <SecondaryTopBar
        title={t('tripDetail.title')}
        fallbackHref="/footprint"
        rightSlot={
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            aria-label={t('tripShare.openAria')}
            className="-mr-2 -my-1 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full ink-secondary transition-colors hover:bg-[var(--surface-tint)] active:opacity-60"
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

      <main className="pb-12">
        <div className="relative h-[232px] w-full overflow-hidden">
          <TripMap positions={positions} />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-[500] h-8"
            style={{
              background: 'linear-gradient(to top, var(--canvas-bg) 0%, transparent 100%)',
            }}
          />
        </div>

        <div className="px-6 pt-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 pb-5 hairline-b">
            <div className="min-w-0">
              <div className="flex items-start gap-1.5 text-[14px] font-semibold leading-snug ink-primary">
                <span
                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                  style={{ background: 'var(--accent-green)' }}
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words">
                  {trip.start_address || t('common.origin')}
                </span>
              </div>
              <div className="mt-1 pl-3.5 text-[13px] tabular-nums ink-muted">
                {startDay} {startClock}
              </div>
            </div>

            <svg
              className="h-4 w-4 shrink-0 ink-muted"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12h14" />
              <path d="m13 6 6 6-6 6" />
            </svg>

            <div className="min-w-0 text-right">
              <div className="inline-flex max-w-full items-start justify-end gap-1.5 text-[14px] font-semibold leading-snug ink-primary">
                <span
                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                  style={{ background: 'var(--accent-red)' }}
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words text-left">
                  {trip.end_address || t('common.destination')}
                </span>
              </div>
              <div className="mt-1 text-[13px] tabular-nums ink-muted">{endTimeText}</div>
            </div>
          </div>

          {clampedStartSoc != null && clampedEndSoc != null ? (
            <div className="mt-5 pb-5 tabular-nums hairline-b">
              <div className="mb-2.5 flex items-center justify-between text-[14px]">
                <span className="inline-flex items-center gap-1.5 font-medium ink-primary">
                  <span>{Math.round(clampedStartSoc)}%</span>
                  <svg
                    className="h-3.5 w-3.5 ink-muted"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 12h14" />
                    <path d="m13 6 6 6-6 6" />
                  </svg>
                  <span>{Math.round(clampedEndSoc)}%</span>
                </span>
                <span className="text-[13px] ink-secondary">
                  {isRegenGain
                    ? t('tripDetail.regen', { pct: Math.abs(socDelta ?? 0) })
                    : t('tripDetail.consumed', { pct: Math.max(0, socDelta ?? 0) })}
                  {kwhUsed != null ? ` · ${Math.abs(kwhUsed).toFixed(1)} kWh` : ''}
                </span>
              </div>
              <div
                className="relative h-2 w-full overflow-hidden rounded-full"
                style={{ background: 'var(--surface-tint)' }}
              >
                <div
                  className="absolute left-0 top-0 h-full rounded-l-full"
                  style={{
                    width: `${baseSocPct}%`,
                    background: 'var(--accent-green)',
                    borderRadius: deltaSocPct === 0 ? '9999px' : undefined,
                  }}
                />
                {deltaSocPct > 0 ? (
                  <div
                    className={`absolute top-0 h-full ${
                      baseSocPct > 0 ? 'rounded-r-full' : 'rounded-full'
                    } ${isRegenGain ? '' : 'soc-consumed-hatch'}`}
                    style={{
                      left:
                        baseSocPct > 0
                          ? `min(${baseSocPct}%, calc(100% - 8px))`
                          : '0%',
                      width: `${deltaSocPct}%`,
                      minWidth: baseSocPct > 0 ? '8px' : '6px',
                      borderLeft: baseSocPct > 0 ? '2px solid var(--panel-bg)' : undefined,
                      backgroundColor: isRegenGain ? 'var(--accent-green)' : undefined,
                      opacity: isRegenGain ? 0.5 : 1,
                    }}
                  />
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="mt-5 grid grid-cols-3 gap-3 pb-5 tabular-nums hairline-b">
            <Stat
              label={t('tripDetail.distance')}
              value={formatDistance(distance, 1)}
              unit={distanceUnit}
            />
            <Stat
              label={t('tripDetail.duration')}
              value={<DurationValue minutes={trip.duration_min} />}
              align="center"
            />
            <Stat
              label={t('tripDetail.avgEfficiency')}
              value={displayEff != null ? displayEff : '—'}
              unit={displayEff != null ? efficiencyUnit : undefined}
              align="right"
            />
          </div>

          <TripTelemetryCurve positions={positions} />

          <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 tabular-nums">
            {secondaryMetrics.map(([label, value]) => (
              <div key={label}>
                <div className="text-[13px] ink-muted">{label}</div>
                <div className="mt-0.5 text-[14px] font-medium ink-primary">{value}</div>
              </div>
            ))}
          </div>

          <DrivingScoreCard tripId={tripId} />
        </div>
      </main>

      <TripShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        tripId={tripId}
        trip={trip}
        positions={positions}
        distanceDisplay={distanceDisplay}
        efficiencyDisplay={efficiencyDisplay}
        startSoc={clampedStartSoc}
        endSoc={clampedEndSoc}
        startDay={startDay}
        startClock={startClock}
        endTimeText={endTimeText}
      />
    </div>
  )
}
