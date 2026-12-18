import { NextResponse } from 'next/server'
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
    return NextResponse.json(visible, {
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