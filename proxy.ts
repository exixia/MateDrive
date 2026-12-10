import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { COOKIE_NAME, getSessionSecret, readSession } from '@/lib/session'

const PUBLIC_FILES = new Set([
  '/favicon.ico',
  '/manifest.json',
  '/sw.js',
  '/offline.html',
])

function isStatic(pathname: string): boolean {
  return (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/fonts') ||
    pathname.startsWith('/icons') ||
    pathname.startsWith('/cars') ||
    PUBLIC_FILES.has(pathname)
  )
}

function safeNext(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/login')) {
    return '/'
  }
  return value
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  if (isStatic(pathname)) return NextResponse.next()

  const session = await readSession(request.cookies.get(COOKIE_NAME)?.value, getSessionSecret())

  if (pathname === '/login' || pathname === '/api/auth/login') {
    if (pathname === '/login' && session) {
      const destination = request.nextUrl.clone()
      destination.pathname = safeNext(request.nextUrl.searchParams.get('next'))
      destination.search = ''
      return NextResponse.redirect(destination)
    }
    return NextResponse.next()
  }

  if (session) {
    const response = NextResponse.next()
    if (pathname.startsWith('/api/')) {
      response.headers.set('Cache-Control', 'no-store')
    }
    return response
  }

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: '未登录' }, { status: 401 })
  }

  const loginUrl = request.nextUrl.clone()
  loginUrl.pathname = '/login'
  loginUrl.search = ''
  loginUrl.searchParams.set('next', pathname + search)
  return NextResponse.redirect(loginUrl)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)'],
}
