import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import {
  ALL_API_TOKEN_SCOPES,
  extractApiToken,
  getRequiredScopeForRoute,
  isReadOnlyApiRoute,
  scopeLabelEn,
  scopeLabelZh,
  tokenHasScope,
  verifyReadOnlyApiToken,
} from '@/lib/api-tokens'
import { getSetupState } from '@/lib/app-config'
import { BASE_PATH } from '@/lib/base-path'
import { DEMO_COOKIE_NAME, isEnvDemoMode } from '@/lib/demo-mode'
import { COOKIE_NAME, getSessionSecret, readSession } from '@/lib/session'
import { getSessionVersion } from '@/lib/settings'

const PUBLIC_FILES = new Set([
  '/favicon.ico',
  '/logo.svg',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.json',
  '/api/manifest',
  '/api/health',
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
    let normalizedPath = parsed.pathname
    if (BASE_PATH && (normalizedPath === BASE_PATH || normalizedPath.startsWith(`${BASE_PATH}/`))) {
      normalizedPath = normalizedPath.slice(BASE_PATH.length) || '/'
    }
    if (parsed.origin !== 'http://local' || normalizedPath.startsWith('/login')) {
      return { pathname: '/', search: '' }
    }
    return { pathname: normalizedPath, search: parsed.search }
  } catch {
    return { pathname: '/', search: '' }
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function buildBootstrapErrorResponse(pathname: string, error: unknown): NextResponse {
  const message =
    error instanceof Error && error.message
      ? error.message
      : '本地配置目录初始化失败，请检查 /app/data 挂载权限。'
  console.error('[MateDrive] 启动配置初始化失败:', error)

  if (isApiLike(pathname)) {
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>MateDrive 初始化异常</title>
  <style>
    :root { color-scheme: light dark; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif; background: #f7f8fa; color: #111827; display: flex; min-height: 100dvh; align-items: center; justify-content: center; padding: 24px; box-sizing: border-box; }
    @media (prefers-color-scheme: dark) { body { background: #111318; color: #f3f4f6; } .muted { color: #9ca3af; } .box { border-color: rgba(255,255,255,.12); } }
    .box { max-width: 440px; width: 100%; border-top: 1px solid rgba(17,24,39,.12); padding-top: 20px; }
    h1 { margin: 0 0 12px; font-size: 18px; font-weight: 600; }
    p { margin: 0 0 12px; font-size: 14px; line-height: 1.6; }
    .muted { color: #5f6b7a; font-size: 12px; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
  </style>
</head>
<body>
  <div class="box">
    <h1>MateDrive 配置目录不可写</h1>
    <p>${escapeHtml(message)}</p>
    <p class="muted">请确认 <code>/app/data</code> 未以只读方式挂载；若使用旧版本镜像挂载宿主机目录，请升级到最新镜像或执行 <code>chown -R 1001:1001</code> 后重启容器。</p>
  </div>
</body>
</html>`

  return new NextResponse(html, {
    status: 500,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

const DEMO_ALLOWED_READ_API = new Set([
  '/api/demo',
  '/api/settings',
  '/api/preferences',
  '/api/map-config',
  '/api/map-tile',
  '/api/version',
  '/api/api-tokens',
  '/api/license',
])

const DEMO_ALLOWED_STATELESS_WRITE_API = new Set([
  '/api/demo',
  '/api/preferences',
  '/api/settings',
])

function isDemoRequestAllowed(pathname: string, method: string): boolean {
  const upper = method.toUpperCase()
  if (!isApiLike(pathname)) {
    return upper === 'GET' || upper === 'HEAD'
  }
  if (pathname.startsWith('/_AMapService') || pathname.startsWith('/amap-service')) {
    return false
  }
  if (upper === 'GET' || upper === 'HEAD') {
    return isReadOnlyApiRoute(pathname) || DEMO_ALLOWED_READ_API.has(pathname)
  }
  if (upper === 'POST' && pathname === '/api/demo') return true
  if (upper === 'PUT' && DEMO_ALLOWED_STATELESS_WRITE_API.has(pathname)) return true
  return false
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  if (isStatic(pathname)) return NextResponse.next()

  const method = request.method.toUpperCase()
  const rawApiToken = extractApiToken(request.headers)

  // 环境变量强制演示模式（DEMO_MODE=true）：零数据库零配置直接开放全站互动演示（兼容只读 Serverless 环境）
  if (isEnvDemoMode()) {
    if (pathname === '/login' || pathname === '/setup') {
      const homeUrl = request.nextUrl.clone()
      homeUrl.pathname = '/'
      homeUrl.search = ''
      return NextResponse.redirect(homeUrl)
    }
    if (!isDemoRequestAllowed(pathname, method)) {
      return NextResponse.json(
        { error: '演示模式禁止写入或访问该接口', code: 'DEMO_READ_ONLY' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const response = NextResponse.next()
    if (isApiLike(pathname)) {
      response.headers.set('Cache-Control', 'no-store')
    }
    return response
  }

  // 允许在未登录/未配置数据库时通过 /api/demo 开关或查询演示模式（仅限未携带只读令牌的浏览器请求）
  if (pathname === '/api/demo' && !rawApiToken) {
    if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') {
      return NextResponse.json(
        { error: '请求方法不支持' },
        { status: 405, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const response = NextResponse.next()
    response.headers.set('Cache-Control', 'no-store')
    return response
  }

  // Cookie 激活的互动演示模式：严格限制为只读演示页面/接口 + 纯前端 Cookie 级偏好切换，绝不放行真实写接口与高德代理
  const demoCookieActive = request.cookies.get(DEMO_COOKIE_NAME)?.value === '1'
  if (demoCookieActive && !rawApiToken) {
    if (pathname === '/login' || pathname === '/setup') {
      const homeUrl = request.nextUrl.clone()
      homeUrl.pathname = '/'
      homeUrl.search = ''
      return NextResponse.redirect(homeUrl)
    }
    if (!isDemoRequestAllowed(pathname, method)) {
      return NextResponse.json(
        { error: '演示模式禁止写入或访问该接口', code: 'DEMO_READ_ONLY' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const response = NextResponse.next()
    if (isApiLike(pathname)) {
      response.headers.set('Cache-Control', 'no-store')
    }
    return response
  }

  let setup: ReturnType<typeof getSetupState>
  let sessionSecret: string
  try {
    setup = getSetupState()
    sessionSecret = getSessionSecret()
  } catch (error) {
    return buildBootstrapErrorResponse(pathname, error)
  }

  // 只要请求携带了只读 API 令牌，一律按最低权限的只读通道鉴权（即使同时带了任何 Cookie 也绝不提权写入）
  if (rawApiToken) {
    const verification = verifyReadOnlyApiToken(rawApiToken)
    if (verification.status === 'invalid') {
      return NextResponse.json(
        { error: '无效的只读 API 令牌', code: 'INVALID_API_TOKEN' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    if (verification.status === 'paused') {
      return NextResponse.json(
        { error: '该只读 API 令牌已暂停', code: 'API_TOKEN_PAUSED' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    if (verification.status === 'expired') {
      return NextResponse.json(
        {
          error: '该只读 API 令牌已过期，请向车主申请续期或重新生成。',
          code: 'TOKEN_EXPIRED',
          expiresAt: verification.token.expiresAt,
        },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    if (method !== 'GET' && method !== 'HEAD') {
      return NextResponse.json(
        { error: '只读 API 令牌禁止写入或修改操作', code: 'READ_ONLY_TOKEN' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const requiredScope = getRequiredScopeForRoute(pathname)
    if (!requiredScope) {
      return NextResponse.json(
        { error: '该路径不在只读 API 令牌访问范围内', code: 'ENDPOINT_FORBIDDEN' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    if (!tokenHasScope(verification.token, requiredScope)) {
      const deniedScopes = ALL_API_TOKEN_SCOPES.filter(
        (scope) => !verification.token.scopes.includes(scope)
      )
      return NextResponse.json(
        {
          error: `该令牌未授权访问「${scopeLabelZh(requiredScope)}」(${scopeLabelEn(requiredScope)}) 数据，请勿重复尝试；如需访问请向车主申请开启对应权限。`,
          code: 'SCOPE_FORBIDDEN',
          requiredScope,
          grantedScopes: verification.token.scopes,
          deniedScopes,
          hint: 'Call GET /api/docs to inspect the exact endpoints granted to this token, and stop probing disabled routes.',
        },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    if (setup.mustChangePassword) {
      return NextResponse.json(
        { error: '请先在网页端修改初始登录密码', setupStep: 'password' },
        { status: 428, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    if (!setup.dbConfigured) {
      return NextResponse.json(
        { error: '请先在网页端配置 TeslaMate 数据库连接', setupStep: 'db' },
        { status: 428, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const response = NextResponse.next()
    response.headers.set('Cache-Control', 'no-store')
    response.headers.set('X-MateDrive-Auth', 'read-only-token')
    return response
  }

  let session = await readSession(request.cookies.get(COOKIE_NAME)?.value, sessionSecret)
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
      pathname === '/api/preferences' ||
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
      pathname === '/api/preferences' ||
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
