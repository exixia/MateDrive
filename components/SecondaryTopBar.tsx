'use client'

import { useRouter } from 'next/navigation'
import { usePreferences } from '@/components/PreferencesProvider'

interface SecondaryTopBarProps {
  title: string
  fallbackHref: string
  rightSlot?: React.ReactNode
}

export default function SecondaryTopBar({ title, fallbackHref, rightSlot }: SecondaryTopBarProps) {
  const router = useRouter()
  const { t } = usePreferences()

  function handleBack() {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back()
      return
    }
    router.push(fallbackHref)
  }

  return (
    <header
      className="sticky top-0 z-20 grid grid-cols-[1fr_auto_1fr] items-center px-5 pb-2.5 pt-[max(10px,env(safe-area-inset-top))] hairline-b"
      style={{
        backgroundColor: 'var(--topbar-bg)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
      }}
    >
      <div className="flex items-center justify-start">
        <button
          type="button"
          onClick={handleBack}
          aria-label={t('common.back')}
          className="-ml-1 -my-1 inline-flex min-h-[44px] items-center gap-1 pr-4 text-[16px] font-normal ink-secondary transition-[opacity,transform] duration-150 active:scale-[0.98] active:opacity-70"
        >
          <svg
            className="h-5 w-5 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
          <span>{t('common.back')}</span>
        </button>
      </div>
      <h1 className="truncate px-2 text-center text-[16px] font-semibold ink-primary">{title}</h1>
      <div className="flex items-center justify-end">{rightSlot ?? null}</div>
    </header>
  )
}
