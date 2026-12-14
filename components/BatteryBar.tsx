'use client'

import { usePreferences } from '@/components/PreferencesProvider'
import { useAnimatedNumber } from '@/hooks/use-animated-number'

interface BatteryBarProps {
  level: number | null
  charging?: boolean
  animate?: boolean
}

export interface BatteryColorSpec {
  litCount: number
  fillColor: string
  textColor: string
  frameColor: string
}

export function getBatterySpec(level: number | null): BatteryColorSpec {
  if (level == null || Number.isNaN(level)) {
    return {
      litCount: 0,
      fillColor: 'var(--surface-tint)',
      textColor: 'var(--ink-muted)',
      frameColor: 'var(--battery-frame)',
    }
  }
  const pct = Math.max(0, Math.min(100, Math.round(level)))
  const litCount = pct === 0 ? 0 : Math.ceil(pct / 20)

  if (pct === 0) {
    return {
      litCount: 0,
      fillColor: 'var(--accent-red)',
      textColor: 'var(--accent-red-text)',
      frameColor: 'var(--accent-red)',
    }
  }
  if (pct <= 20) {
    return {
      litCount,
      fillColor: 'var(--accent-red)',
      textColor: 'var(--accent-red-text)',
      frameColor: 'var(--battery-frame)',
    }
  }
  if (pct <= 59) {
    return {
      litCount,
      fillColor: 'var(--accent-amber)',
      textColor: 'var(--accent-amber-text)',
      frameColor: 'var(--battery-frame)',
    }
  }
  return {
    litCount,
    fillColor: 'var(--accent-green)',
    textColor: 'var(--accent-green-text)',
    frameColor: 'var(--battery-frame)',
  }
}

export default function BatteryBar({ level, charging = false, animate = true }: BatteryBarProps) {
  const { t } = usePreferences()
  const pct = level == null ? null : Math.max(0, Math.min(100, Math.round(level)))
  const animatedPct = useAnimatedNumber(pct, 220)
  const displayPct = animatedPct == null ? null : Math.round(animatedPct)
  const spec = getBatterySpec(pct)

  return (
    <div className="flex items-center gap-3 pt-1">
      <svg
        width="48"
        height="20"
        viewBox="0 0 48 20"
        fill="none"
        aria-label={pct == null ? t('home.batteryUnknown') : t('home.batteryPctAria', { pct })}
      >
        <rect
          x="0.75"
          y="0.75"
          width="43.5"
          height="18.5"
          rx="4.2"
          stroke={spec.frameColor}
          strokeWidth="1.5"
        />
        <rect x="45.4" y="6" width="2.4" height="8" rx="1.2" fill={spec.frameColor} />
        {[0, 1, 2, 3, 4].map((index) => {
          const isLit = index < spec.litCount
          const isChargingNext = Boolean(charging && pct != null && pct < 100 && index === spec.litCount)
          const fill = isLit || isChargingNext ? spec.fillColor : 'var(--surface-tint)'
          const animClass = isChargingNext
            ? 'bat-seg-charging'
            : animate && isLit
              ? 'bat-seg-reveal'
              : ''
          return (
            <rect
              key={index}
              className={`bat-seg ${animClass}`}
              style={animate && isLit ? { animationDelay: `${index * 36}ms` } : undefined}
              x={3.6 + index * 7.8}
              y={3.8}
              width={6.2}
              height={12.4}
              rx={1.4}
              fill={fill}
            />
          )
        })}
      </svg>
      <span
        className="tabular-nums text-[32px] font-semibold leading-none tracking-[-0.03em]"
        style={{ color: spec.textColor }}
      >
        {displayPct == null ? '—' : displayPct}
        <span className="ml-0.5 text-[14px] font-medium">%</span>
      </span>
    </div>
  )
}
