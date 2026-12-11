'use client'

import { useState } from 'react'
import { SUPPORTED_LOCALES, type SupportedLocale } from '@/lib/i18n/config'
import { usePreferences } from './PreferencesProvider'

interface LanguageSwitchProps {
  /** 登录态页面（如 /setup）设为 true 以同时持久化到 /app/data/config.json */
  persistToServer?: boolean
}

export default function LanguageSwitch({ persistToServer = false }: LanguageSwitchProps) {
  const { locale, setQuickLocale } = usePreferences()
  const [busy, setBusy] = useState(false)

  async function handleSelect(next: SupportedLocale) {
    if (busy || next === locale) return
    setBusy(true)
    try {
      await setQuickLocale(next, { persistToServer })
    } finally {
      setBusy(false)
    }
  }

  // 双语时展示极简克制的「中 / EN」切换；未来扩展至 3+ 语种时自动切换为原生轻量下拉
  if (SUPPORTED_LOCALES.length > 2) {
    return (
      <select
        aria-label="Language"
        value={locale}
        disabled={busy}
        onChange={(event) => handleSelect(event.target.value as SupportedLocale)}
        className="min-h-[32px] rounded-full px-2.5 py-1 text-[12px] font-medium outline-none ink-secondary"
        style={{ background: 'var(--surface-tint)' }}
      >
        {SUPPORTED_LOCALES.map((item) => (
          <option key={item.code} value={item.code}>
            {item.nativeLabel}
          </option>
        ))}
      </select>
    )
  }

  return (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex items-center gap-0.5 text-[12px] ink-muted"
    >
      {SUPPORTED_LOCALES.map((item, idx) => {
        const active = item.code === locale
        return (
          <span key={item.code} className="inline-flex items-center">
            {idx > 0 ? <span className="mx-0.5 opacity-40" aria-hidden="true">/</span> : null}
            <button
              type="button"
              disabled={busy}
              aria-pressed={active}
              onClick={() => handleSelect(item.code)}
              className={`inline-flex min-h-[36px] min-w-[28px] items-center justify-center rounded-md px-1.5 transition-opacity active:opacity-60 ${
                active ? 'font-semibold ink-primary' : 'font-normal ink-muted hover:ink-secondary'
              }`}
            >
              {item.shortLabel}
            </button>
          </span>
        )
      })}
    </div>
  )
}
