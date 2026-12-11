import { NextResponse } from 'next/server'
import { parsePositiveInt32, shouldBypassCache } from '@/lib/server-cache'
import { getBatteryHealthSummary } from '@/lib/vehicle-data'

export async function GET(request: Request) {
  const carId = parsePositiveInt32(new URL(request.url).searchParams.get('carId'))
  if (carId == null) {
    return NextResponse.json({ error: '缺少车辆' }, { status: 400 })
  }
  try {
    const forceRefresh = shouldBypassCache(request)
    const summary = await getBatteryHealthSummary(carId, forceRefresh)
    return NextResponse.json(summary)
  } catch (error) {
    console.error('获取电池健康数据失败:', error)
    return NextResponse.json({ error: '获取电池健康数据失败' }, { status: 500 })
  }
}
