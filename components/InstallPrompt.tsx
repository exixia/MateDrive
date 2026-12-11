'use client'

import { useEffect, useState } from 'react'
import { usePreferences } from '@/components/PreferencesProvider'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface InstallPromptProps {
  onGuide?: (message: string) => void
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    Boolean(nav.standalone)
  )
}

export default function InstallPrompt({ onGuide }: InstallPromptProps) {
  const { t } = usePreferences()
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [hidden, setHidden] = useState(true)

  useEffect(() => {
    const standalone = isStandaloneMode()
    const frame = requestAnimationFrame(() => {
      setHidden(standalone)
    })

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      setDeferredPrompt(event as BeforeInstallPromptEvent)
    }
    const handleInstalled = () => {
      setHidden(true)
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  if (hidden) return null

  async function handleClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === 'accepted') setHidden(true)
      setDeferredPrompt(null)
      return
    }
    onGuide?.(t('settings.pwaGuideToast'))
  }

  return (
    <section className="flex items-center justify-between py-4 hairline-b">
      <div>
        <div className="text-[14px] font-medium ink-primary">{t('settings.pwaTitle')}</div>
        <div className="mt-0.5 text-[12px] ink-muted">{t('settings.pwaDesc')}</div>
      </div>
      <button
        type="button"
        onClick={handleClick}
        className="min-h-[36px] rounded-full px-3.5 py-1.5 text-[12px] font-medium ink-primary active:opacity-70"
        style={{ background: 'var(--surface-tint)' }}
      >
        {deferredPrompt ? t('settings.pwaInstall') : t('settings.pwaGuide')}
      </button>
    </section>
  )
}
