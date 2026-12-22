import { NextResponse } from 'next/server'
import {
  deleteReadOnlyApiToken,
  isValidExpiryPreset,
  listReadOnlyApiTokens,
  MAX_API_TOKENS,
  updateReadOnlyApiToken,
  type UpdateApiTokenPatch,
} from '@/lib/api-tokens'
import { isDemoRequest } from '@/lib/demo-mode'

export const dynamic = 'force-dynamic'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (isDemoRequest(request)) {
    return NextResponse.json(
      { error: '演示模式不支持修改只读 API 令牌' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const { id } = await params
  if (!id || !/^[a-f0-9]{8,64}$/i.test(id)) {
    return NextResponse.json(
      { error: '无效的令牌 ID' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      enabled?: unknown
      expiryPreset?: unknown
    }
    const patch: UpdateApiTokenPatch = {}
    if (typeof body.enabled === 'boolean') {
      patch.enabled = body.enabled
    }
    if (body.expiryPreset !== undefined) {
      if (!isValidExpiryPreset(body.expiryPreset)) {
        return NextResponse.json(
          { error: '无效的有效期档位' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        )
      }
      patch.expiryPreset = body.expiryPreset
    }
    if (patch.enabled === undefined && patch.expiryPreset === undefined) {
      return NextResponse.json(
        { error: '缺少要更新的状态或有效期参数' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const updated = updateReadOnlyApiToken(id, patch)
    if (!updated) {
      return NextResponse.json(
        { error: '令牌不存在' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    return NextResponse.json(
      { ok: true, item: updated, tokens: listReadOnlyApiTokens(), maxTokens: MAX_API_TOKENS },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    console.error('更新只读 API 令牌失败:', error)
    return NextResponse.json(
      { error: '更新令牌失败' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (isDemoRequest(request)) {
    return NextResponse.json(
      { error: '演示模式不支持删除只读 API 令牌' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const { id } = await params
  if (!id || !/^[a-f0-9]{8,64}$/i.test(id)) {
    return NextResponse.json(
      { error: '无效的令牌 ID' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  try {
    const removed = deleteReadOnlyApiToken(id)
    if (!removed) {
      return NextResponse.json(
        { error: '令牌不存在' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    return NextResponse.json(
      { ok: true, tokens: listReadOnlyApiTokens(), maxTokens: MAX_API_TOKENS },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    console.error('删除只读 API 令牌失败:', error)
    return NextResponse.json(
      { error: '删除令牌失败' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
