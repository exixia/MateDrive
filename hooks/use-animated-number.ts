'use client'

import { useEffect, useRef, useState } from 'react'

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * 轻量数值平滑过渡 Hook（基于 D3 Motion 克制无回弹缓出曲线）：
 * - 首次有值时直接落位，避免首屏加载出现多余的 0 → N 滚动
 * - 仅在切换车辆、筛选周期或实时数据变更时以 180ms–240ms 平滑过渡
 * - 开启 prefers-reduced-motion: reduce 时自动降级为瞬时切换
 */
export function useAnimatedNumber(
  target: number | null | undefined,
  durationMs = 220
): number | null {
  const validTarget = target != null && Number.isFinite(target) ? target : null
  const [display, setDisplay] = useState<number | null>(validTarget)
  const currentRef = useRef<number | null>(validTarget)

  useEffect(() => {
    if (validTarget == null) {
      currentRef.current = null
      const frame = requestAnimationFrame(() => setDisplay(null))
      return () => cancelAnimationFrame(frame)
    }

    const from = currentRef.current
    if (from == null || Math.abs(validTarget - from) < 1e-6 || prefersReducedMotion() || durationMs <= 0) {
      currentRef.current = validTarget
      const frame = requestAnimationFrame(() => setDisplay(validTarget))
      return () => cancelAnimationFrame(frame)
    }

    let rafId = 0
    const startTs = performance.now()

    const step = (now: number) => {
      const elapsed = now - startTs
      const progress = Math.min(1, elapsed / durationMs)
      // Cubic ease-out: 干脆、无过冲、不拖沓
      const eased = 1 - Math.pow(1 - progress, 3)
      const next = from + (validTarget - from) * eased
      currentRef.current = next
      setDisplay(next)

      if (progress < 1) {
        rafId = requestAnimationFrame(step)
      } else {
        currentRef.current = validTarget
        setDisplay(validTarget)
      }
    }

    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [validTarget, durationMs])

  return display
}
