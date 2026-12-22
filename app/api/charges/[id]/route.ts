import { NextResponse } from 'next/server'
import { checkTokenCarOwnership } from '@/lib/car-auth'
import { convertCoordPoint, resolveApiCoordSystem } from '@/lib/coord-system'
import { isPgTimeoutError } from '@/lib/database'
import { getDemoChargeById, getDemoChargeSamples } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { parsePositiveInt32 } from '@/lib/server-cache'
import { getChargeById, getChargeSamples } from '@/lib/vehicle-data'

export const dynamic = 'force-dynamic'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const chargeId = parsePositiveInt32(id)
  if (chargeId == null) {
    return NextResponse.json(
      { error: '无效的充电记录 ID' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const demo = isDemoRequest(request)
  const searchParams = new URL(request.url).searchParams
  const coordSystem = await resolveApiCoordSystem(searchParams.get('coord'), demo)

  if (demo) {
    const locale = resolveDemoLocaleFromRequest(request)
    const charge = getDemoChargeById(chargeId, locale)
    if (!charge) {
      return NextResponse.json(
        { error: '充电记录不存在' },
        { status: 404, headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' } }
      )
    }
    const pt = convertCoordPoint(charge.latitude, charge.longitude, coordSystem)
    const samples = getDemoChargeSamples(chargeId)
    return NextResponse.json(
      {
        coordSystem,
        charge: { ...charge, latitude: pt.latitude, longitude: pt.longitude },
        samples,
      },
      { headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' } }
    )
  }

  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return NextResponse.json(
      { error: '充电记录不存在' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  try {
    const charge = await getChargeById(chargeId)
    if (!charge) {
      return NextResponse.json(
        { error: '充电记录不存在' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const denied = checkTokenCarOwnership(request, charge.carId)
    if (denied) return denied
    const pt = convertCoordPoint(charge.latitude, charge.longitude, coordSystem)
    const samples = await getChargeSamples(chargeId, Boolean(charge.endDate))
    return NextResponse.json(
      {
        coordSystem,
        charge: { ...charge, latitude: pt.latitude, longitude: pt.longitude },
        samples,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    console.error('获取单次充电详情失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取单次充电详情失败', timedOut },
      { status: timedOut ? 504 : 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
