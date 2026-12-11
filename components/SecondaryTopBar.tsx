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
      className="sticky top-0 z-20 grid grid-cols-[1fr_auto_1fr] items-center px-5 py-2.5 hairline-b"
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
          className="-ml-2 -my-1 inline-flex min-h-[40px] items-center gap-0.5 pl-1 pr-3 text-[12px] font-normal ink-secondary active:opacity-60"
        >
          <svg
            className="h-4 w-4 shrink-0"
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
