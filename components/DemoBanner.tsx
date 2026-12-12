'use client'

import { useEffect, useState } from 'react'
import { usePreferences } from '@/components/PreferencesProvider'
import { withBasePath } from '@/lib/base-path'
import { clearClientCaches } from '@/lib/client-cache'

export default function DemoBanner() {
  const { t } = usePreferences()
  const [demoState, setDemoState] = useState<{ active: boolean; envForced: boolean }>({
    active: process.env.NEXT_PUBLIC_DEMO_MODE === 'true',
    envForced: process.env.NEXT_PUBLIC_DEMO_MODE === 'true',
  })
  const [exiting, setExiting] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch(withBasePath('/api/demo'), { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { active?: boolean; envForced?: boolean } | null) => {
        if (cancelled || !data) return
        setDemoState({
          active: Boolean(data.active),
          envForced: Boolean(data.envForced),
        })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  async function handleExitDemo() {
    setExiting(true)
    try {
      await fetch(withBasePath('/api/demo'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false }),
      })
      clearClientCaches()
      window.location.href = withBasePath('/')
    } finally {
      setExiting(false)
    }
  }

  if (!demoState.active) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 top-2.5 z-40 flex justify-center px-4">
      <div
        role="status"
        className="pointer-events-auto inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-[13px] font-medium"
        style={{
          background: 'var(--dock-bg)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          color: 'var(--ink-secondary)',
          boxShadow: 'var(--dock-shadow)',
        }}
      >
        <span
          className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ background: 'var(--accent-green)' }}
          aria-hidden="true"
        />
        <span>{t('demo.banner')}</span>
        {!demoState.envForced ? (
          <button
            type="button"
            disabled={exiting}
            onClick={handleExitDemo}
            className="ml-0.5 font-medium transition-opacity active:opacity-60"
            style={{ color: 'var(--accent-sky)' }}
          >
            {t('demo.exit')}
          </button>
        ) : null}
      </div>
    </div>
  )
}
