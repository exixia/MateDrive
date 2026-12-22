import { NextResponse } from 'next/server'
import { resolveActiveApiTokenFromRequest, type PublicApiToken } from './api-tokens'
import { getOrderedCarIds, resolveCarId } from './car-info'
import { parsePositiveInt32 } from './server-cache'

export type AuthorizedCarResult =
  | { ok: true; carId: number | null; token: PublicApiToken | null }
  | { ok: false; response: NextResponse }

export function buildCarForbiddenResponse(
  requestedCarId: number,
  allowedCarIds: number[]
): NextResponse {
  return NextResponse.json(
    {
      error: `当前令牌无权访问车辆 carId=${requestedCarId}，请勿重复尝试；如需该车辆数据请向车主申请授权。`,
      code: 'CAR_FORBIDDEN',
      requestedCarId,
      allowedCarIds,
      hint: 'Call GET /api/vehicles to list the vehicles accessible to this token.',
    },
    { status: 403, headers: { 'Cache-Control': 'no-store' } }
  )
}

/**
 * 统一解析并校验当前请求可访问的 carId：
 * - 主账号会话或无车辆限制的令牌：直接走标准 resolveCarId；
 * - 受车辆范围限制的只读令牌：
 *   1) 若显式传入 carId 且不在 allowedCarIds 中，返回 403 CAR_FORBIDDEN；
 *   2) 若未传 carId，自动选择该令牌允许且存在于数据库的第一辆车（绝不回退到未授权车辆）。
 */
export async function resolveAuthorizedCarId(
  request: Request,
  rawCarId: string | null | undefined,
  options?: { forceRefresh?: boolean }
): Promise<AuthorizedCarResult> {
  const token = resolveActiveApiTokenFromRequest(request)
  if (!token || !token.allowedCarIds || token.allowedCarIds.length === 0) {
    const carId = await resolveCarId(rawCarId, options)
    return { ok: true, carId, token }
  }

  const allowedSet = new Set(token.allowedCarIds)
  const trimmed = rawCarId?.trim() || ''
  if (trimmed) {
    const parsed = parsePositiveInt32(trimmed)
    if (parsed == null || !allowedSet.has(parsed)) {
      return {
        ok: false,
        response: buildCarForbiddenResponse(parsed ?? -1, token.allowedCarIds),
      }
    }
    const orderedIds = await getOrderedCarIds(options?.forceRefresh)
    if (!orderedIds.includes(parsed)) {
      return { ok: true, carId: null, token }
    }
    return { ok: true, carId: parsed, token }
  }

  const orderedIds = await getOrderedCarIds(options?.forceRefresh)
  const firstAllowed = orderedIds.find((id) => allowedSet.has(id)) ?? null
  return { ok: true, carId: firstAllowed, token }
}

/**
 * 单条详情接口（/api/trips/[id]、/api/trips/[id]/score、/api/charges/[id]）归属车辆越权校验。
 */
export function checkTokenCarOwnership(
  request: Request,
  recordCarId: number | null | undefined
): NextResponse | null {
  const token = resolveActiveApiTokenFromRequest(request)
  if (!token || !token.allowedCarIds || token.allowedCarIds.length === 0) {
    return null
  }
  if (recordCarId == null || !token.allowedCarIds.includes(recordCarId)) {
    return buildCarForbiddenResponse(recordCarId ?? -1, token.allowedCarIds)
  }
  return null
}
