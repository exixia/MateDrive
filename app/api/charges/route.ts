import { NextResponse } from 'next/server'
import { resolveHomeRange } from '@/lib/periods'
import { getCharges } from '@/lib/vehicle-data'

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const carId = Number(params.get('carId'))
  if (!Number.isInteger(carId) || carId <= 0) {
    return NextResponse.json({ error: '缺少车辆' }, { status: 400 })
  }
  try {
    const range = resolveHomeRange(params.get('preset') || 'all', params.get('from'), params.get('to'))
    const charges = await getCharges(carId, range)
    return NextResponse.json(charges)
  } catch (error) {
    console.error('获取充电记录失败:', error)
    return NextResponse.json({ error: '获取充电记录失败' }, { status: 500 })
  }
}
