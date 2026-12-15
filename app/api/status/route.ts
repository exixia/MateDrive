import { NextResponse } from 'next/server'
import { resolveCarId } from '@/lib/car-info'
import { isPgTimeoutError } from '@/lib/database'
import { getDemoVehicleStatus, resolveDemoCarId } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { CACHE_TTL, serverCaches, shouldBypassCache } from '@/lib/server-cache'
import { getVehicleStatus } from '@/lib/vehicle-data'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: Request) {
  if (isDemoRequest(request)) {
    const carId = resolveDemoCarId(new URL(request.url).searchParams.get('carId'))
    return NextResponse.json(getDemoVehicleStatus(carId, resolveDemoLocaleFromRequest(request)), {
      headers: {
        'X-MateDrive-Demo': '1',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    })
  }
  try {
    const forceRefresh = shouldBypassCache(request)
    const carId = await resolveCarId(new URL(request.url).searchParams.get('carId'), {
      forceRefresh,
    })
    if (carId == null) {
      return NextResponse.json(
        { error: '暂无可用车辆' },
        { status: 404, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
      )
    }
    const { value: status, hit } = await serverCaches.status.getOrLoad(
      `status:${carId}`,
      CACHE_TTL.STATUS_MS,
      () => getVehicleStatus(carId, forceRefresh),
      { forceRefresh }
    )
    return NextResponse.json(status, {
      headers: {
        'X-MateDrive-Cache': hit ? 'HIT' : 'MISS',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    })
  } catch (error) {
    console.error('获取车辆状态失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取车辆状态失败', timedOut },
      { status: timedOut ? 504 : 500, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    )
  }
}
