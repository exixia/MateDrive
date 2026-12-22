import { NextResponse } from 'next/server'
import { resolveAuthorizedCarId } from '@/lib/car-auth'
import { isPgTimeoutError } from '@/lib/database'
import { getDemoBatteryHealth, resolveDemoCarId } from '@/lib/demo-data'
import { isDemoRequest } from '@/lib/demo-mode'
import { shouldBypassCache } from '@/lib/server-cache'
import { getBatteryHealthSummary } from '@/lib/vehicle-data'

export async function GET(request: Request) {
  if (isDemoRequest(request)) {
    const carId = resolveDemoCarId(new URL(request.url).searchParams.get('carId'))
    return NextResponse.json(getDemoBatteryHealth(carId), {
      headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
    })
  }
  try {
    const forceRefresh = shouldBypassCache(request)
    const authCar = await resolveAuthorizedCarId(
      request,
      new URL(request.url).searchParams.get('carId'),
      { forceRefresh }
    )
    if (!authCar.ok) return authCar.response
    const { carId } = authCar
    if (carId == null) {
      return NextResponse.json({ error: '暂无可用车辆' }, { status: 404 })
    }
    const summary = await getBatteryHealthSummary(carId, forceRefresh)
    return NextResponse.json(summary)
  } catch (error) {
    console.error('获取电池健康数据失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取电池健康数据失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}
