import { NextResponse } from 'next/server'
import { extractVinLast4, getAllCars } from '@/lib/car-info'
import { normalizeCarModelId } from '@/lib/car-models'
import { CACHE_TTL, serverCaches, shouldBypassCache } from '@/lib/server-cache'
import { getJsonSetting } from '@/lib/settings'

export async function GET(request: Request) {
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
    return NextResponse.json(
      { error: '获取车辆列表失败' },
      { status: 500 }
    )
  }
}