import { NextResponse } from 'next/server'
import { resolveAuthorizedCarId } from '@/lib/car-auth'
import { convertCoordPoint, resolveApiCoordSystem, type CoordSystem } from '@/lib/coord-system'
import { isPgTimeoutError } from '@/lib/database'
import { getDemoCharges, resolveDemoCarId } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { resolveHomeRange } from '@/lib/periods'
import {
  rangeCacheKey,
  resolveRangeQueryTtl,
  serverCaches,
  shouldBypassCache,
} from '@/lib/server-cache'
import { getCarDataVersion, getCharges, type ChargesResponse } from '@/lib/vehicle-data'

function mapChargeCoords(data: ChargesResponse, coordSystem: CoordSystem): ChargesResponse & { coordSystem: CoordSystem } {
  return {
    ...data,
    coordSystem,
    records: data.records.map((rec) => {
      const pt = convertCoordPoint(rec.latitude, rec.longitude, coordSystem)
      return {
        ...rec,
        latitude: pt.latitude,
        longitude: pt.longitude,
      }
    }),
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const demo = isDemoRequest(request)
  const coordSystem = await resolveApiCoordSystem(params.get('coord'), demo)

  if (demo) {
    const carId = resolveDemoCarId(params.get('carId'))
    const preset = params.get('preset') || 'all'
    const from = params.get('from')
    const to = params.get('to')
    const data = getDemoCharges(carId, resolveHomeRange(preset, from, to), resolveDemoLocaleFromRequest(request))
    return NextResponse.json(mapChargeCoords(data, coordSystem), {
      headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
    })
  }
  try {
    const forceRefresh = shouldBypassCache(request)
    const authCar = await resolveAuthorizedCarId(request, params.get('carId'), { forceRefresh })
    if (!authCar.ok) return authCar.response
    const { carId } = authCar
    if (carId == null) {
      return NextResponse.json({ error: '暂无可用车辆' }, { status: 404 })
    }
    const preset = params.get('preset') || 'all'
    const from = params.get('from')
    const to = params.get('to')
    const version = await getCarDataVersion(carId, forceRefresh)
    const cacheKey = `charges-v4:${carId}:${rangeCacheKey(preset, from, to)}:${version}`
    const { value: charges, hit } = await serverCaches.query.getOrLoad(
      cacheKey,
      resolveRangeQueryTtl(preset, to),
      () => getCharges(carId, resolveHomeRange(preset, from, to)),
      { forceRefresh }
    )
    return NextResponse.json(mapChargeCoords(charges as ChargesResponse, coordSystem), {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error) {
    console.error('获取充电记录失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取充电记录失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}
