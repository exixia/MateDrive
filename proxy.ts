import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { getSetupState } from '@/lib/app-config'
import { COOKIE_NAME, getSessionSecret, readSession } from '@/lib/session'
import { getSessionVersion } from '@/lib/settings'

const PUBLIC_FILES = new Set([
  '/favicon.ico',
  '/logo.svg',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.json',
  '/sw.js',
  '/offline.html',
])

function isStatic(pathname: string): boolean {
  return (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/cars') ||
    PUBLIC_FILES.has(pathname)
  )
}

function isApiLike(pathname: string): boolean {
  return (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_AMapService') ||
    pathname.startsWith('/amap-service')
  )
}

function safeNext(value: string | null): { pathname: string; search: string } {
  if (!value || !value.startsWith('/') || /^\/[\/\\]/.test(value) || value.startsWith('/login')) {
    return { pathname: '/', search: '' }
  }
  try {
    const parsed = new URL(value, 'http://local')
    if (parsed.origin !== 'http://local' || parsed.pathname.startsWith('/login')) {
      return { pathname: '/', search: '' }
    }
    return { pathname: parsed.pathname, search: parsed.search }
  } catch {
    return { pathname: '/', search: '' }
  }
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  if (isStatic(pathname)) return NextResponse.next()

  const setup = getSetupState()

  let session = await readSession(request.cookies.get(COOKIE_NAME)?.value, getSessionSecret())
  if (session) {
    const expectedVersion = await getSessionVersion().catch(() => null)
    if (expectedVersion && session.v !== expectedVersion) {
      session = null
    }
  }

  if (pathname === '/login' || pathname === '/api/auth/login') {
    if (pathname === '/login' && session) {
      const destination = request.nextUrl.clone()
      if (setup.mustChangePassword) {
        destination.pathname = '/setup'
        destination.search = '?step=password'
        return NextResponse.redirect(destination)
      }
      if (!setup.dbConfigured) {
        destination.pathname = '/setup'
        destination.search = '?step=db'
        return NextResponse.redirect(destination)
      }
      const target = safeNext(request.nextUrl.searchParams.get('next'))
      destination.pathname = target.pathname
      destination.search = target.search
      return NextResponse.redirect(destination)
    }
    return NextResponse.next()
  }

  if (!session) {
    if (isApiLike(pathname)) {
      return NextResponse.json({ error: '未登录' }, { status: 401 })
    }
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.search = ''
    loginUrl.searchParams.set('next', pathname + search)
    return NextResponse.redirect(loginUrl)
  }

  // 两段式强制初始化拦截（仅对已登录会话生效）
  if (setup.mustChangePassword) {
    const allowed =
      pathname === '/setup' ||
      pathname === '/api/setup/status' ||
      pathname === '/api/setup/password' ||
      pathname === '/api/auth/logout'
    if (!allowed) {
      if (isApiLike(pathname)) {
        return NextResponse.json(
          { error: '请先修改初始登录密码', setupStep: 'password' },
          { status: 428 }
        )
      }
      const setupUrl = request.nextUrl.clone()
      setupUrl.pathname = '/setup'
      setupUrl.search = '?step=password'
      return NextResponse.redirect(setupUrl)
    }
  } else if (!setup.dbConfigured) {
    const allowed =
      pathname === '/setup' ||
      pathname.startsWith('/api/setup/') ||
      pathname === '/api/auth/logout'
    if (!allowed) {
      if (isApiLike(pathname)) {
        return NextResponse.json(
          { error: '请先配置 TeslaMate 数据库连接', setupStep: 'db' },
          { status: 428 }
        )
      }
      const setupUrl = request.nextUrl.clone()
      setupUrl.pathname = '/setup'
      setupUrl.search = '?step=db'
      return NextResponse.redirect(setupUrl)
    }
  } else if (pathname === '/setup') {
    const homeUrl = request.nextUrl.clone()
    homeUrl.pathname = '/'
    homeUrl.search = ''
    return NextResponse.redirect(homeUrl)
  }

  const response = NextResponse.next()
  if (isApiLike(pathname)) {
    response.headers.set('Cache-Control', 'no-store')
  }
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)'],
}
