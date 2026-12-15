import { cookies, headers } from 'next/headers'
import { LOCALE_COOKIE_NAME, resolveLocale } from './i18n/config'

export const DEMO_COOKIE_NAME = 'md_demo'
export const DEMO_PREFS_COOKIE_NAME = 'md_demo_prefs'

export type DemoLocale = 'zh' | 'en'

function toDemoLocale(resolved: string): DemoLocale {
  return resolved.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

function readCookieValue(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`))
  return match?.[1] ? decodeURIComponent(match[1].trim()) : null
}

export function resolveDemoLocaleFromRequest(request?: Request | null): DemoLocale {
  if (!request) return 'zh'
  const cookieLocale = readCookieValue(request.headers.get('cookie'), LOCALE_COOKIE_NAME)
  const acceptLanguage = request.headers.get('accept-language')
  const resolved = resolveLocale({
    cookieLocale,
    acceptLanguage,
  })
  return toDemoLocale(resolved)
}

export async function getDemoLocaleServer(): Promise<DemoLocale> {
  try {
    const [cookieStore, headerStore] = await Promise.all([cookies(), headers()])
    const resolved = resolveLocale({
      cookieLocale: cookieStore.get(LOCALE_COOKIE_NAME)?.value ?? null,
      acceptLanguage: headerStore.get('accept-language'),
    })
    return toDemoLocale(resolved)
  } catch {
    return 'zh'
  }
}

export function isEnvDemoMode(): boolean {
  return (
    process.env.DEMO_MODE === 'true' ||
    process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
  )
}

export function hasDemoCookieInHeader(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false
  return /(?:^|;\s*)md_demo=1(?:;|$)/.test(cookieHeader)
}

export function isDemoRequest(request?: Request | null): boolean {
  if (isEnvDemoMode()) return true
  if (!request) return false
  return hasDemoCookieInHeader(request.headers.get('cookie'))
}

export async function isDemoModeServer(): Promise<boolean> {
  if (isEnvDemoMode()) return true
  try {
    const store = await cookies()
    return store.get(DEMO_COOKIE_NAME)?.value === '1'
  } catch {
    return false
  }
}
