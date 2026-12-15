import { NextResponse } from 'next/server'
import { resolveCarId } from '@/lib/car-info'
import { getDemoCharges, resolveDemoCarId } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { resolveHomeRange } from '@/lib/periods'
import {
  CACHE_TTL,
  rangeCacheKey,
  serverCaches,
  shouldBypassCache,
} from '@/lib/server-cache'
import { getCarDataVersion, getCharges } from '@/lib/vehicle-data'

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  if (isDemoRequest(request)) {
    const carId = resolveDemoCarId(params.get('carId'))
    const preset = params.get('preset') || 'all'
    const from = params.get('from')
    const to = params.get('to')
    return NextResponse.json(
      getDemoCharges(carId, resolveHomeRange(preset, from, to), resolveDemoLocaleFromRequest(request)),
      {
      headers: { 'X-MateDrive-Demo': '1' },
    })
  }
  try {
    const forceRefresh = shouldBypassCache(request)
    const carId = await resolveCarId(params.get('carId'), { forceRefresh })
    if (carId == null) {
      return NextResponse.json({ error: '暂无可用车辆' }, { status: 404 })
    }
    const preset = params.get('preset') || 'all'
    const from = params.get('from')
    const to = params.get('to')
    const version = await getCarDataVersion(carId, forceRefresh)
    const cacheKey = `charges-v3:${carId}:${rangeCacheKey(preset, from, to)}:${version}`
    const { value: charges, hit } = await serverCaches.query.getOrLoad(
      cacheKey,
      CACHE_TTL.QUERY_MS,
      () => getCharges(carId, resolveHomeRange(preset, from, to)),
      { forceRefresh }
    )
    return NextResponse.json(charges, {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error) {
    console.error('获取充电记录失败:', error)
    return NextResponse.json({ error: '获取充电记录失败' }, { status: 500 })
  }
}
