import { NextResponse } from 'next/server'
import { resolveCarId } from '@/lib/car-info'
import { shouldBypassCache } from '@/lib/server-cache'
import { getBatteryHealthSummary } from '@/lib/vehicle-data'

export async function GET(request: Request) {
  try {
    const forceRefresh = shouldBypassCache(request)
    const carId = await resolveCarId(new URL(request.url).searchParams.get('carId'), {
      forceRefresh,
    })
    if (carId == null) {
      return NextResponse.json({ error: '暂无可用车辆' }, { status: 404 })
    }
    const summary = await getBatteryHealthSummary(carId, forceRefresh)
    return NextResponse.json(summary)
  } catch (error) {
    console.error('获取电池健康数据失败:', error)
    return NextResponse.json({ error: '获取电池健康数据失败' }, { status: 500 })
  }
}
