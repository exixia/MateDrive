import { NextResponse } from 'next/server'
import { getVehicleStatus } from '@/lib/vehicle-data'

export async function GET(request: Request) {
  const carId = Number(new URL(request.url).searchParams.get('carId'))
  if (!Number.isInteger(carId) || carId <= 0) {
    return NextResponse.json({ error: '缺少车辆' }, { status: 400 })
  }
  try {
    const status = await getVehicleStatus(carId)
    return NextResponse.json(status)
  } catch (error) {
    console.error('获取车辆状态失败:', error)
    return NextResponse.json({ error: '获取车辆状态失败' }, { status: 500 })
  }
}
