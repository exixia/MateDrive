'use client'

import { createContext, useContext, useEffect, useSyncExternalStore } from 'react'

export type ThemeMode = 'light' | 'dark'

interface ThemeContextValue {
  theme: ThemeMode
  setTheme: (next: ThemeMode) => void
  toggleTheme: () => void
}

const STORAGE_KEY = 'matedrive_theme'

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => undefined,
  toggleTheme: () => undefined,
})

function safeReadTheme(): ThemeMode | null {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    return saved === 'dark' || saved === 'light' ? saved : null
  } catch {
    return null
  }
}

function safeWriteTheme(mode: ThemeMode) {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // 无痕/禁用存储环境下忽略持久化错误
  }
}

const THEME_COLOR_HEX: Record<ThemeMode, string> = {
  light: '#F7F8FA',
  dark: '#111318',
}

function syncThemeColorMeta(mode: ThemeMode) {
  const color = THEME_COLOR_HEX[mode]
  const metas = document.querySelectorAll('meta[name="theme-color"]')
  if (metas.length > 0) {
    metas.forEach((meta) => {
      meta.removeAttribute('media')
      meta.setAttribute('content', color)
    })
    return
  }
  const meta = document.createElement('meta')
  meta.name = 'theme-color'
  meta.content = color
  document.head.appendChild(meta)
}

function applyThemeDom(mode: ThemeMode) {
  const root = document.documentElement
  root.setAttribute('data-theme', mode)
  root.classList.toggle('dark', mode === 'dark')
  syncThemeColorMeta(mode)
  try {
    document.cookie = `md_theme=${mode};path=/;max-age=31536000;samesite=lax`
  } catch {
    // 忽略 Cookie 写入受限场景
  }
}

function subscribeTheme(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return
    const next = event.newValue === 'dark' ? 'dark' : 'light'
    applyThemeDom(next)
    callback()
  }
  window.addEventListener('matedrive-theme-change', callback)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener('matedrive-theme-change', callback)
    window.removeEventListener('storage', onStorage)
  }
}

function getClientThemeSnapshot(): ThemeMode {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
}

function getServerThemeSnapshot(): ThemeMode {
  return 'light'
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getClientThemeSnapshot,
    getServerThemeSnapshot
  )

  useEffect(() => {
    const saved = safeReadTheme()
    const initial: ThemeMode =
      saved ?? (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light')
    applyThemeDom(initial)
    window.dispatchEvent(new CustomEvent('matedrive-theme-change', { detail: initial }))
  }, [])

  const setTheme = (next: ThemeMode) => {
    applyThemeDom(next)
    safeWriteTheme(next)
    window.dispatchEvent(new CustomEvent('matedrive-theme-change', { detail: next }))
  }

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark')
  }

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
