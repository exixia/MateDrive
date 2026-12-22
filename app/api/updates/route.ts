import { NextResponse } from 'next/server'
import { resolveAuthorizedCarId } from '@/lib/car-auth'
import { isPgTimeoutError, pool } from '@/lib/database'
import { colOrNull, getTableColumns } from '@/lib/db-schema'
import { getDemoUpdates, resolveDemoCarId } from '@/lib/demo-data'
import { isDemoRequest } from '@/lib/demo-mode'
import { appendTimeRange, resolveHomeRange } from '@/lib/periods'
import {
  rangeCacheKey,
  resolveRangeQueryTtl,
  serverCaches,
  shouldBypassCache,
} from '@/lib/server-cache'
import { getCarDataVersion } from '@/lib/vehicle-data'

export const dynamic = 'force-dynamic'

export interface SoftwareUpdateRecord {
  id: number
  version: string
  startDate: string
  endDate: string | null
  durationMin: number | null
}

export interface UpdatesResponse {
  carId: number
  total: number
  updates: SoftwareUpdateRecord[]
}

function parseLimit(raw: string | null): number {
  if (!raw) return 100
  const n = Number(raw)
  if (!Number.isFinite(n)) return 100
  return Math.max(1, Math.min(500, Math.round(n)))
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const preset = params.get('preset') || 'all'
  const from = params.get('from')
  const to = params.get('to')
  const limit = parseLimit(params.get('limit'))
  const range = resolveHomeRange(preset, from, to)

  if (isDemoRequest(request)) {
    const demoCarId = resolveDemoCarId(params.get('carId'))
    return NextResponse.json(getDemoUpdates(demoCarId, range, limit), {
      headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
    })
  }

  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return NextResponse.json({ carId: 0, total: 0, updates: [] } satisfies UpdatesResponse)
  }

  try {
    const forceRefresh = shouldBypassCache(request)
    const authCar = await resolveAuthorizedCarId(request, params.get('carId'), { forceRefresh })
    if (!authCar.ok) return authCar.response
    const { carId } = authCar
    if (carId == null) {
      return NextResponse.json({ error: '暂无可用车辆' }, { status: 404 })
    }

    const version = await getCarDataVersion(carId, forceRefresh)
    const cacheKey = `updates-v1:${carId}:${rangeCacheKey(preset, from, to)}:l${limit}:${version}`
    const { value, hit } = await serverCaches.query.getOrLoad(
      cacheKey,
      resolveRangeQueryTtl(preset, to),
      async () => {
        const updateCols = await getTableColumns('updates')
        if (!updateCols.has('version') || !updateCols.has('start_date')) {
          return { carId, total: 0, updates: [] } satisfies UpdatesResponse
        }

        const queryParams: unknown[] = [carId]
        let filterSql = ''
        filterSql = appendTimeRange(filterSql, queryParams, range, 'start_date')

        const countSql = `SELECT COUNT(*)::int AS total FROM updates WHERE car_id = $1${filterSql}`
        const listParams = [...queryParams, limit]
        const limitIdx = queryParams.length + 1
        const listSql = `
          SELECT
            id,
            version,
            start_date,
            ${colOrNull(updateCols, null, 'end_date', 'timestamp')}
          FROM updates
          WHERE car_id = $1${filterSql}
          ORDER BY start_date DESC, id DESC
          LIMIT $${limitIdx}
        `

        const [countRes, listRes] = await Promise.all([
          pool.query(countSql, queryParams),
          pool.query(listSql, listParams),
        ])

        const updates: SoftwareUpdateRecord[] = listRes.rows.map((row) => {
          const startMs = new Date(row.start_date).getTime()
          const endMs = row.end_date ? new Date(row.end_date).getTime() : null
          const durationMin =
            endMs != null && Number.isFinite(endMs - startMs) && endMs >= startMs
              ? Math.round((endMs - startMs) / 60000)
              : null
          return {
            id: Number(row.id),
            version: String(row.version || ''),
            startDate: new Date(row.start_date).toISOString(),
            endDate: row.end_date ? new Date(row.end_date).toISOString() : null,
            durationMin,
          }
        })

        return {
          carId,
          total: Number(countRes.rows[0]?.total ?? updates.length),
          updates,
        } satisfies UpdatesResponse
      },
      { forceRefresh }
    )

    return NextResponse.json(value, {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error) {
    console.error('获取软件更新历史失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取软件更新历史失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}
