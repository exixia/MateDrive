import { NextResponse } from 'next/server'
import { getTripsPaginated } from '@/lib/database'
import { resolveHomeRange } from '@/lib/periods'
import {
  CACHE_TTL,
  parsePositiveInt32,
  rangeCacheKey,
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
    const carId = parsePositiveInt32(parsed.carId) ?? undefined
    const city = parsed.city?.trim() || undefined
    const forceRefresh = shouldBypassCache(request)
    const version = await getCarDataVersion(carId ?? null, forceRefresh)
    const periodKey = parsed.preset ? rangeCacheKey(parsed.preset, parsed.from, parsed.to) : 'none'
    const cacheKey = `trips:${carId ?? 'all'}:${periodKey}:c${city ?? ''}:p${page}:l${limit}:${version}`

    const { value: tripsData, hit } = await serverCaches.query.getOrLoad(
      cacheKey,
      CACHE_TTL.QUERY_MS,
      () => {
        const range = parsed.preset ? resolveHomeRange(parsed.preset, parsed.from, parsed.to) : undefined
        return getTripsPaginated(page, limit, carId, range, city)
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
    
    return NextResponse.json(
      { error: '获取行程列表失败' },
      { status: 500 }
    )
  }
}