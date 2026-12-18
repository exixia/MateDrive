import { NextResponse } from 'next/server'
import { resolveCarId } from '@/lib/car-info'
import { getTripsPaginated, isPgTimeoutError, type TripSortOrder } from '@/lib/database'
import { getDemoTripsPaginated, resolveDemoCarId } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { resolveHomeRange } from '@/lib/periods'
import {
  rangeCacheKey,
  resolveRangeQueryTtl,
  serverCaches,
  shouldBypassCache,
} from '@/lib/server-cache'
import { getCarDataVersion } from '@/lib/vehicle-data'
import { z } from 'zod'

const querySchema = z.object({
  page: z.string().optional(),
  limit: z.string().optional(),
  carId: z.string().optional(),
  preset: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  city: z.string().optional(),
  sort: z.string().optional(),
  refresh: z.string().optional(),
})

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const queryParams = Object.fromEntries(searchParams.entries())
    
    // 验证查询参数
    const parsed = querySchema.parse(queryParams)
    
    const page = Math.min(500, Math.max(1, parseInt(parsed.page || '1', 10) || 1))
    const limit = Math.min(50, Math.max(1, parseInt(parsed.limit || '10', 10) || 10))
    const city = parsed.city?.trim() || undefined
    const sort: TripSortOrder =
      parsed.sort === 'longest' || parsed.sort === 'oldest' ? parsed.sort : 'newest'
    if (isDemoRequest(request)) {
      const demoCarId = resolveDemoCarId(parsed.carId)
      const range = parsed.preset ? resolveHomeRange(parsed.preset, parsed.from, parsed.to) : undefined
      return NextResponse.json(
        getDemoTripsPaginated(
          page,
          limit,
          demoCarId,
          range,
          city,
          sort,
          resolveDemoLocaleFromRequest(request)
        ),
        {
        headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
      })
    }
    const forceRefresh = shouldBypassCache(request)
    const carId = await resolveCarId(parsed.carId, { forceRefresh })
    if (carId == null) {
      return NextResponse.json({ trips: [], total: 0, page, limit, hasMore: false })
    }
    const version = await getCarDataVersion(carId, forceRefresh)
    const periodKey = parsed.preset ? rangeCacheKey(parsed.preset, parsed.from, parsed.to) : 'none'
    const cacheKey = `trips:${carId}:${periodKey}:c${city ?? ''}:s${sort}:p${page}:l${limit}:${version}`

    const { value: tripsData, hit } = await serverCaches.query.getOrLoad(
      cacheKey,
      resolveRangeQueryTtl(parsed.preset, parsed.to),
      () => {
        const range = parsed.preset ? resolveHomeRange(parsed.preset, parsed.from, parsed.to) : undefined
        return getTripsPaginated(page, limit, carId, range, city, sort)
      },
      { forceRefresh }
    )
    
    return NextResponse.json(tripsData, {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error: any) {
    console.error('获取行程列表失败:', error)
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: '参数验证失败' },
        { status: 400 }
      )
    }
    
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取行程列表失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}