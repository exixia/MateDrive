import { cookies } from 'next/headers'

export const DEMO_COOKIE_NAME = 'md_demo'
export const DEMO_PREFS_COOKIE_NAME = 'md_demo_prefs'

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
