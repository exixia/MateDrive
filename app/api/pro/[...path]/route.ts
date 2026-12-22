import { NextResponse } from 'next/server'
import { isDemoRequest } from '@/lib/demo-mode'
import { getCommunityLicenseStatus, getProServerAdapter } from '@/lib/pro-bridge'
import { ensureProServerRegistered } from '@/lib/pro-server-registry'

export const dynamic = 'force-dynamic'

const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/

async function dispatchProApi(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  if (isDemoRequest(request)) {
    return NextResponse.json(
      { error: '演示模式不启用 Pro 接口', code: 'DEMO_PRO_DISABLED' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const { path } = await context.params
  if (
    !Array.isArray(path) ||
    path.length === 0 ||
    path.some((seg) => !seg || seg === '.' || seg === '..' || !SAFE_SEGMENT.test(seg))
  ) {
    return NextResponse.json(
      { error: '无效的 Pro 接口路径', code: 'INVALID_PRO_PATH' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  ensureProServerRegistered()
  const adapter = getProServerAdapter()

  // 内置只读状态探针：无论是否安装 ee/，GET /api/pro/status 均可安全返回当前版本与授权状态
  if (request.method.toUpperCase() === 'GET' && path.length === 1 && path[0] === 'status') {
    const status = adapter
      ? await adapter.getLicenseStatus()
      : getCommunityLicenseStatus()
    return NextResponse.json(status, {
      headers: { 'Cache-Control': 'no-store' },
    })
  }

  if (!adapter) {
    return NextResponse.json(
      {
        error: '当前为 MateDrive 开源社区版，未安装 Pro 扩展模块',
        code: 'PRO_NOT_INSTALLED',
        edition: 'community',
      },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  try {
    return await adapter.handleApiRequest(request, {
      path,
      method: request.method.toUpperCase(),
    })
  } catch (error) {
    console.error(`[MateDrive Pro API] /api/pro/${path.join('/')} 处理失败:`, error)
    return NextResponse.json(
      { error: 'Pro 服务处理失败', code: 'PRO_INTERNAL_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

export const GET = dispatchProApi
export const POST = dispatchProApi
export const PUT = dispatchProApi
export const PATCH = dispatchProApi
export const DELETE = dispatchProApi
export const HEAD = dispatchProApi
