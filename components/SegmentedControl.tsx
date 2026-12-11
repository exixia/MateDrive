'use client'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
}

interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>
  value: T
  onChange: (next: T) => void
  ariaLabel?: string
  glass?: boolean
  className?: string
}

export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  glass = false,
  className = '',
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex rounded-full p-0.5 text-[12px] ${className}`}
      style={
        glass
          ? {
              background: 'var(--dock-bg)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              border: '1px solid var(--dock-border)',
            }
          : { background: 'var(--surface-tint)' }
      }
    >
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={(event) => {
              if (event.detail > 0) event.currentTarget.blur()
              onChange(option.value)
            }}
            className={`min-h-[36px] rounded-full px-3.5 py-1.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-sky)] ${
              selected ? 'font-medium ink-primary' : 'ink-secondary'
            }`}
            style={
              selected
                ? { background: glass ? 'var(--dock-pill)' : 'var(--canvas-bg)' }
                : undefined
            }
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
