import { NextResponse } from 'next/server'
import { resolveHomeRange } from '@/lib/periods'
import {
  CACHE_TTL,
  parsePositiveInt32,
  rangeCacheKey,
  serverCaches,
  shouldBypassCache,
} from '@/lib/server-cache'
import { getCarDataVersion, getCharges } from '@/lib/vehicle-data'

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const carId = parsePositiveInt32(params.get('carId'))
  if (carId == null) {
    return NextResponse.json({ error: '缺少车辆' }, { status: 400 })
  }
  try {
    const preset = params.get('preset') || 'all'
    const from = params.get('from')
    const to = params.get('to')
    const forceRefresh = shouldBypassCache(request)
    const version = await getCarDataVersion(carId, forceRefresh)
    const cacheKey = `charges:${carId}:${rangeCacheKey(preset, from, to)}:${version}`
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
