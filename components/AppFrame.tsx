'use client'

import { useCallback, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import DemoBanner from '@/components/DemoBanner'
import { usePreferences } from '@/components/PreferencesProvider'
import { preloadCachedFetch } from '@/hooks/use-cached-fetch'
import { useGlobalDateRange } from '@/hooks/use-date-range'
import { useSelectedCar } from '@/hooks/use-selected-car'

const PRIMARY_TABS = [
  { href: '/', labelKey: 'nav.home', icon: 'home' },
  { href: '/charges', labelKey: 'nav.charges', icon: 'charges' },
  { href: '/analytics', labelKey: 'nav.analytics', icon: 'analytics' },
  { href: '/footprint', labelKey: 'nav.footprint', icon: 'footprint' },
] as const

function isPrimaryTabRoute(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname === '/charges' ||
    pathname === '/analytics' ||
    pathname === '/footprint'
  )
}

function activeIndex(pathname: string): number {
  if (pathname === '/charges') return 1
  if (pathname === '/analytics') return 2
  if (pathname === '/footprint') return 3
  return 0
}

function TabIcon({ name }: { name: (typeof PRIMARY_TABS)[number]['icon'] }) {
  if (name === 'home') {
    return (
      <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
        <circle cx="7" cy="17" r="2" />
        <path d="M9 17h6" />
        <circle cx="17" cy="17" r="2" />
      </svg>
    )
  }
  if (name === 'charges') {
    return (
      <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
      </svg>
    )
  }
  if (name === 'analytics') {
    return (
      <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
      </svg>
    )
  }
  return (
    <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  )
}

export default function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { t } = usePreferences()
  const { carId } = useSelectedCar()
  const { preset, from, to } = useGlobalDateRange()
  const showDock = isPrimaryTabRoute(pathname)
  const isFullscreenMap = pathname === '/footprint'
  const currentIdx = activeIndex(pathname)

  const preloadTab = useCallback(
    (href: (typeof PRIMARY_TABS)[number]['href']) => {
      if (carId == null) return
      if (href === '/') {
        void preloadCachedFetch(`status-v2:${carId}`, `/api/status?carId=${carId}`, 15_000)
        return
      }
      if (href === '/charges') {
        const qs = new URLSearchParams({ carId: String(carId), preset: 'all', from: '', to: '' })
        void preloadCachedFetch(`charges-v3:${carId}:all::`, `/api/charges?${qs}`, 20_000)
        return
      }
      if (href === '/analytics') {
        const qs = new URLSearchParams({ carId: String(carId), preset, from, to })
        void preloadCachedFetch(
          `analytics:v2:${carId}:${preset}:${from}:${to}`,
          `/api/analytics?${qs}`,
          20_000
        )
        return
      }
      if (href === '/footprint') {
        const qs = new URLSearchParams({
          type: 'full',
          page: '1',
          limit: '1500',
          preset,
          from,
          to,
          carId: String(carId),
        })
        void preloadCachedFetch(
          `footprint-v7:${carId}:${preset}:${from}:${to}`,
          `/api/footprint?${qs}`,
          30_000
        )
      }
    },
    [carId, preset, from, to]
  )

  useEffect(() => {
    if (!showDock || carId == null) return
    const navConn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    if (navConn?.saveData) return

    const runIdlePreload = () => {
      if (document.visibilityState !== 'visible') return
      for (const tab of PRIMARY_TABS) {
        if (tab.href !== pathname) {
          preloadTab(tab.href)
        }
      }
    }

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(runIdlePreload, { timeout: 2200 })
      return () => win.cancelIdleCallback?.(id)
    }
    const timer = window.setTimeout(runIdlePreload, 1400)
    return () => window.clearTimeout(timer)
  }, [showDock, carId, pathname, preloadTab])

  return (
    <div className="min-h-dvh" style={{ backgroundColor: 'var(--canvas-bg)', color: 'var(--ink-primary)' }}>
      <DemoBanner />
      {isFullscreenMap ? (
        <div className="relative min-h-dvh w-full">{children}</div>
      ) : (
        <div
          className={`mx-auto min-h-dvh w-full max-w-xl ${
            showDock
              ? 'px-6 pt-[env(safe-area-inset-top)] pb-[calc(7rem+env(safe-area-inset-bottom))]'
              : 'pb-[env(safe-area-inset-bottom)]'
          }`}
        >
          {children}
        </div>
      )}

      {showDock ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-5 pb-[max(18px,env(safe-area-inset-bottom))]">
          <nav
            aria-label={t('nav.mainAria')}
            className="pointer-events-auto relative grid w-full max-w-[380px] grid-cols-4 rounded-full p-[5px]"
            style={{
              background: 'var(--dock-bg)',
              backdropFilter: 'blur(20px)',
              WebkitBackdropFilter: 'blur(20px)',
              border: '1px solid var(--dock-border)',
              boxShadow: 'var(--dock-shadow)',
            }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-[5px] left-[5px] top-[5px] rounded-full transition-transform"
              style={{
                width: 'calc((100% - 10px) / 4)',
                background: 'var(--dock-pill)',
                transform: `translateX(${currentIdx * 100}%)`,
                transitionDuration: 'var(--dur-mid)',
                transitionTimingFunction: 'var(--ease-spring-snappy)',
                willChange: 'transform',
              }}
            />
            {PRIMARY_TABS.map((tab, idx) => {
              const isActive = idx === currentIdx
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={isActive ? 'page' : undefined}
                  onPointerDown={() => {
                    if (!isActive) preloadTab(tab.href)
                  }}
                  onTouchStart={() => {
                    if (!isActive) preloadTab(tab.href)
                  }}
                  onMouseEnter={() => {
                    if (!isActive) preloadTab(tab.href)
                  }}
                  className="relative z-10 flex min-h-[44px] flex-col items-center justify-center gap-0.5 py-1.5 transition-[color,transform] duration-150 active:scale-[0.97] active:opacity-75"
                  style={{ color: isActive ? 'var(--ink-primary)' : 'var(--ink-muted)' }}
                >
                  <TabIcon name={tab.icon} />
                  <span className="text-[11px] font-medium leading-tight">{t(tab.labelKey)}</span>
                </Link>
              )
            })}
          </nav>
        </div>
      ) : null}
    </div>
  )
}
