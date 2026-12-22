import { NextResponse } from 'next/server'
import { resolveActiveApiTokenFromRequest } from '@/lib/api-tokens'
import { extractVinLast4, getAllCars } from '@/lib/car-info'
import { isPgTimeoutError } from '@/lib/database'
import { normalizeCarModelId } from '@/lib/car-models'
import { getDemoCars } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { CACHE_TTL, serverCaches, shouldBypassCache } from '@/lib/server-cache'
import { getJsonSetting } from '@/lib/settings'

export async function GET(request: Request) {
  if (isDemoRequest(request)) {
    return NextResponse.json(getDemoCars(resolveDemoLocaleFromRequest(request)), {
      headers: {
        'Cache-Control': 'no-store',
        'X-MateDrive-Demo': '1',
      },
    })
  }
  try {
    const forceRefresh = shouldBypassCache(request)
    const { value: visible, hit } = await serverCaches.vehicles.getOrLoad(
      'visible',
      CACHE_TTL.VEHICLES_MS,
      async () => {
        const [cars, overrides] = await Promise.all([
          getAllCars(),
          getJsonSetting<Record<string, string>>('car_model_overrides', {}),
        ])
        return cars.map(({ vin, eid: _eid, vid: _vid, ...car }) => ({
          ...car,
          vin_last4: extractVinLast4(vin),
          model_override: normalizeCarModelId(overrides[String(car.id)]) ?? null,
        }))
      },
      { forceRefresh }
    )
    const token = resolveActiveApiTokenFromRequest(request)
    const allowedSet =
      token?.allowedCarIds && token.allowedCarIds.length > 0
        ? new Set(token.allowedCarIds)
        : null
    const list = Array.isArray(visible) ? (visible as Array<{ id: number }>) : []
    const scoped = allowedSet ? list.filter((car) => allowedSet.has(car.id)) : list
    return NextResponse.json(scoped, {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error: any) {
    console.error('获取车辆列表失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取车辆列表失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}