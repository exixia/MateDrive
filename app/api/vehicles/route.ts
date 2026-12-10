import { NextResponse } from 'next/server'
import { getAllCars } from '@/lib/car-info'

export async function GET() {
  try {
    const cars = await getAllCars()
    const visible = cars.map(({ vin: _vin, eid: _eid, vid: _vid, ...car }) => car)
    return NextResponse.json(visible)
  } catch (error: any) {
    console.error('获取车辆列表失败:', error)
    return NextResponse.json(
      { error: '获取车辆列表失败' },
      { status: 500 }
    )
  }
}