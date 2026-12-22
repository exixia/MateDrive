import { NextResponse } from 'next/server'
import {
  createReadOnlyApiToken,
  isValidExpiryPreset,
  listReadOnlyApiTokens,
  MAX_API_TOKENS,
  type ApiTokenExpiryPreset,
} from '@/lib/api-tokens'
import { isDemoRequest } from '@/lib/demo-mode'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  if (isDemoRequest(request)) {
    return NextResponse.json(
      { tokens: [], maxTokens: MAX_API_TOKENS, demoDisabled: true },
      { headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' } }
    )
  }
  try {
    const tokens = listReadOnlyApiTokens()
    return NextResponse.json(
      { tokens, maxTokens: MAX_API_TOKENS, demoDisabled: false },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    console.error('读取只读 API 令牌列表失败:', error)
    return NextResponse.json(
      { error: '读取只读 API 令牌失败' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

export async function POST(request: Request) {
  if (isDemoRequest(request)) {
    return NextResponse.json(
      { error: '演示模式不支持创建只读 API 令牌' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      name?: unknown
      scopes?: unknown
      allowedCarIds?: unknown
      expiryPreset?: unknown
    }
    const name = typeof body.name === 'string' ? body.name : ''
    const expiryPreset: ApiTokenExpiryPreset = isValidExpiryPreset(body.expiryPreset)
      ? body.expiryPreset
      : '30d'
    const { token, item } = createReadOnlyApiToken(name, {
      scopes: body.scopes,
      allowedCarIds: body.allowedCarIds,
      expiryPreset,
    })
    const tokens = listReadOnlyApiTokens()
    return NextResponse.json(
      { ok: true, token, item, tokens, maxTokens: MAX_API_TOKENS },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    if (error instanceof Error && error.message === 'TOKEN_NAME_REQUIRED') {
      return NextResponse.json(
        { error: '请输入令牌备注名称' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    if (error instanceof Error && error.message === 'TOKEN_LIMIT_REACHED') {
      return NextResponse.json(
        { error: `最多同时保留 ${MAX_API_TOKENS} 把只读令牌` },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    console.error('创建只读 API 令牌失败:', error)
    return NextResponse.json(
      { error: '创建只读 API 令牌失败' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
