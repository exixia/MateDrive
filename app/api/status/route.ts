import { NextResponse } from 'next/server'
import { CACHE_TTL, parsePositiveInt32, serverCaches, shouldBypassCache } from '@/lib/server-cache'
import { getVehicleStatus } from '@/lib/vehicle-data'

export async function GET(request: Request) {
  const carId = parsePositiveInt32(new URL(request.url).searchParams.get('carId'))
  if (carId == null) {
    return NextResponse.json({ error: '缺少车辆' }, { status: 400 })
  }
  try {
    const forceRefresh = shouldBypassCache(request)
    const { value: status, hit } = await serverCaches.status.getOrLoad(
      `status:${carId}`,
      CACHE_TTL.STATUS_MS,
      () => getVehicleStatus(carId, forceRefresh),
      { forceRefresh }
    )
    return NextResponse.json(status, {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error) {
    console.error('获取车辆状态失败:', error)
    return NextResponse.json({ error: '获取车辆状态失败' }, { status: 500 })
  }
}
