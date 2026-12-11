import type { ReactNode } from 'react'

interface StatProps {
  label: string
  value: ReactNode
  unit?: string
  sub?: ReactNode
  align?: 'left' | 'center' | 'right'
  accentColor?: string
  inheritUnitColor?: boolean
  className?: string
}

export function DurationValue({
  minutes,
  allowZero = false,
}: {
  minutes: number | null | undefined
  allowZero?: boolean
}) {
  if (minutes == null || !Number.isFinite(minutes) || minutes < 0) return <>—</>
  const total = Math.round(minutes)
  if (total === 0) {
    return (
      <>
        {allowZero ? '0' : '<1'}
        <span className="ml-0.5 text-[12px] font-normal ink-muted">m</span>
      </>
    )
  }
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) {
    return (
      <>
        {m}
        <span className="ml-0.5 text-[12px] font-normal ink-muted">m</span>
      </>
    )
  }
  if (m === 0) {
    return (
      <>
        {h}
        <span className="ml-0.5 text-[12px] font-normal ink-muted">h</span>
      </>
    )
  }
  return (
    <>
      {h}
      <span className="ml-0.5 mr-1 text-[12px] font-normal ink-muted">h</span>
      {m}
      <span className="ml-0.5 text-[12px] font-normal ink-muted">m</span>
    </>
  )
}

export default function Stat({
  label,
  value,
  unit,
  sub,
  align = 'left',
  accentColor,
  inheritUnitColor = false,
  className = '',
}: StatProps) {
  const alignClass =
    align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : ''

  return (
    <div className={`${alignClass} ${className}`}>
      <div className="text-[12px] ink-muted">{label}</div>
      <div
        className="mt-1 text-[22px] font-semibold leading-tight tracking-[-0.02em] ink-primary"
        style={accentColor ? { color: accentColor } : undefined}
      >
        {value}
        {unit ? (
          <span
            className={`ml-0.5 text-[12px] font-normal ${inheritUnitColor ? '' : 'ink-muted'}`}
          >
            {unit}
          </span>
        ) : null}
      </div>
      {sub ? <div className="mt-0.5 text-[12px] ink-muted">{sub}</div> : null}
    </div>
  )
}
