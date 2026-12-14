'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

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
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null)
  const [readyToAnimate, setReadyToAnimate] = useState(false)

  const measure = useCallback(() => {
    const activeBtn = buttonRefs.current.get(value)
    if (!activeBtn) return
    const nextLeft = activeBtn.offsetLeft
    const nextWidth = activeBtn.offsetWidth
    if (nextWidth <= 0) return
    setThumb((prev) =>
      prev && prev.left === nextLeft && prev.width === nextWidth
        ? prev
        : { left: nextLeft, width: nextWidth }
    )
  }, [value])

  useLayoutEffect(() => {
    measure()
  }, [measure, options])

  useEffect(() => {
    if (!thumb || readyToAnimate) return
    const frame = requestAnimationFrame(() => setReadyToAnimate(true))
    return () => cancelAnimationFrame(frame)
  }, [thumb, readyToAnimate])

  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => measure())
    observer.observe(el)
    return () => observer.disconnect()
  }, [measure])

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={ariaLabel}
      className={`relative inline-flex rounded-full p-0.5 text-[12px] ${className}`}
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
      {thumb ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0.5 top-0.5 left-0 rounded-full"
          style={{
            width: `${thumb.width}px`,
            transform: `translateX(${thumb.left}px)`,
            background: glass ? 'var(--dock-pill)' : 'var(--canvas-bg)',
            transition: readyToAnimate
              ? 'transform var(--dur-mid) var(--ease-spring-snappy), width var(--dur-mid) var(--ease-spring-snappy)'
              : 'none',
            willChange: 'transform, width',
          }}
        />
      ) : null}
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            ref={(node) => {
              if (node) buttonRefs.current.set(option.value, node)
              else buttonRefs.current.delete(option.value)
            }}
            type="button"
            aria-pressed={selected}
            onClick={(event) => {
              if (event.detail > 0) event.currentTarget.blur()
              onChange(option.value)
            }}
            className={`relative z-10 min-h-[36px] rounded-full px-3.5 py-1.5 transition-[color,transform] duration-150 outline-none active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-[var(--accent-sky)] ${
              selected ? 'font-medium ink-primary' : 'ink-secondary'
            }`}
            style={
              !thumb && selected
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
