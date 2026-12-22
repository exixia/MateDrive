import { NextResponse } from 'next/server'
import { isDemoRequest } from '@/lib/demo-mode'
import { getProServerAdapter } from '@/lib/pro-bridge'
import { ensureProServerRegistered } from '@/lib/pro-server-registry'

export const dynamic = 'force-dynamic'

function getFallbackBuildTime(): number {
  const raw = process.env.MATEDRIVE_BUILD_TIME || process.env.NEXT_PUBLIC_BUILD_TIME
  if (raw && /^\d+$/.test(raw.trim())) {
    const num = Number(raw.trim())
    if (Number.isFinite(num) && num > 0) {
      return num > 1e12 ? Math.floor(num / 1000) : Math.floor(num)
    }
  }
  return Math.floor(Date.now() / 1000)
}

function communityLicensePayload() {
  return {
    isPro: false,
    status: 'unlicensed' as const,
    edition: 'community' as const,
    installed: false,
    email: null,
    iat: null,
    updates_until: null,
    buildTime: getFallbackBuildTime(),
    error: null,
  }
}

async function handleLicenseRequest(request: Request): Promise<Response> {
  const method = request.method.toUpperCase()

  if (isDemoRequest(request)) {
    if (method === 'GET' || method === 'HEAD') {
      return NextResponse.json(communityLicensePayload(), {
        headers: { 'Cache-Control': 'no-store' },
      })
    }
    return NextResponse.json(
      { error: '演示模式禁止修改授权状态', code: 'DEMO_READ_ONLY' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  ensureProServerRegistered()
  const adapter = getProServerAdapter()

  if (!adapter) {
    if (method === 'GET' || method === 'HEAD') {
      return NextResponse.json(communityLicensePayload(), {
        headers: { 'Cache-Control': 'no-store' },
      })
    }
    return NextResponse.json(
      {
        error: '当前为 MateDrive 开源社区版，未内置 Pro 授权模块',
        code: 'PRO_NOT_INSTALLED',
        edition: 'community',
      },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  try {
    return await adapter.handleApiRequest(request, {
      path: ['license'],
      method,
    })
  } catch (error) {
    console.error(`[MateDrive License API] ${method} /api/license 处理失败:`, error)
    return NextResponse.json(
      { error: '授权服务处理失败', code: 'LICENSE_INTERNAL_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

export const GET = handleLicenseRequest
export const POST = handleLicenseRequest
export const DELETE = handleLicenseRequest
export const HEAD = handleLicenseRequest
