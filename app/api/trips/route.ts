import { NextResponse } from 'next/server'
import { resolveAuthorizedCarId } from '@/lib/car-auth'
import { convertCoordPoint, resolveApiCoordSystem, type CoordSystem } from '@/lib/coord-system'
import { getTripsPaginated, isPgTimeoutError, type PaginatedTrips, type TripSortOrder } from '@/lib/database'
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
  coord: z.string().optional(),
  refresh: z.string().optional(),
})

function mapTripListCoords(data: PaginatedTrips, coordSystem: CoordSystem) {
  if (coordSystem !== 'gcj02') {
    return { ...data, coordSystem }
  }
  return {
    ...data,
    coordSystem,
    trips: data.trips.map((trip) => {
      const start = convertCoordPoint(trip.start_latitude, trip.start_longitude, 'gcj02')
      const end = convertCoordPoint(trip.end_latitude, trip.end_longitude, 'gcj02')
      return {
        ...trip,
        start_latitude: start.latitude,
        start_longitude: start.longitude,
        end_latitude: end.latitude,
        end_longitude: end.longitude,
      }
    }),
  }
}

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
    const hasRangeFilter = Boolean(parsed.preset || parsed.from?.trim() || parsed.to?.trim())
    const effectivePreset = parsed.preset || (hasRangeFilter ? 'custom' : '')
    const demo = isDemoRequest(request)
    const coordSystem = await resolveApiCoordSystem(parsed.coord, demo)
    if (demo) {
      const demoCarId = resolveDemoCarId(parsed.carId)
      const range = hasRangeFilter
        ? resolveHomeRange(effectivePreset, parsed.from, parsed.to)
        : undefined
      const data = getDemoTripsPaginated(
        page,
        limit,
        demoCarId,
        range,
        city,
        sort,
        resolveDemoLocaleFromRequest(request)
      )
      return NextResponse.json(mapTripListCoords(data, coordSystem), {
        headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
      })
    }
    const forceRefresh = shouldBypassCache(request)
    const authCar = await resolveAuthorizedCarId(request, parsed.carId, { forceRefresh })
    if (!authCar.ok) return authCar.response
    const { carId } = authCar
    if (carId == null) {
      return NextResponse.json({ trips: [], total: 0, page, limit, hasMore: false, coordSystem })
    }
    const version = await getCarDataVersion(carId, forceRefresh)
    const periodKey = hasRangeFilter
      ? rangeCacheKey(effectivePreset, parsed.from, parsed.to)
      : 'none'
    const cacheKey = `trips-v3:${carId}:${periodKey}:c${city ?? ''}:s${sort}:p${page}:l${limit}:${version}`

    const { value: tripsData, hit } = await serverCaches.query.getOrLoad(
      cacheKey,
      resolveRangeQueryTtl(effectivePreset, parsed.to),
      () => {
        const range = hasRangeFilter
          ? resolveHomeRange(effectivePreset, parsed.from, parsed.to)
          : undefined
        return getTripsPaginated(page, limit, carId, range, city, sort)
      },
      { forceRefresh }
    )
    
    return NextResponse.json(mapTripListCoords(tripsData as PaginatedTrips, coordSystem), {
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