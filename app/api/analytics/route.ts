import { NextResponse } from 'next/server'
import { resolveAuthorizedCarId } from '@/lib/car-auth'
import { ensureMateDriveTables, isPgTimeoutError, pool } from '@/lib/database'
import { getDemoAnalytics, resolveDemoCarId } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { coalesceColsExpr, colOrNull, getTableColumns } from '@/lib/db-schema'
import { appendTimeRange, resolveHomeRange } from '@/lib/periods'
import {
  rangeCacheKey,
  resolveRangeQueryTtl,
  serverCaches,
  shouldBypassCache,
} from '@/lib/server-cache'
import { getCarDataVersion } from '@/lib/vehicle-data'

export interface TempBucketStat {
  id: string
  label: string
  trips: number
  avgWhPerKm: number | null
  rangeEfficiencyPct: number | null
}

export interface HighlightTrip {
  id: number
  startAddress: string
  endAddress: string
  distanceKm: number
  durationMin: number
  whPerKm: number | null
  speedMax: number | null
}

export interface AnalyticsResponse {
  summary: {
    totalDistanceKm: number
    tripCount: number
    avgWhPerKm: number | null
    rangeEfficiencyPct: number | null
  }
  tempBuckets: TempBucketStat[]
  driving: {
    scoredTrips: number
    overall: number | null
    acceleration: number | null
    braking: number | null
    smoothness: number | null
    efficiency: number | null
  }
  highlights: {
    mostEfficient: HighlightTrip | null
    longest: HighlightTrip | null
  }
}

const TEMP_BUCKET_DEFS = [
  { id: 'lt_m10', label: '<\u221210°' },
  { id: 'm10_0', label: '\u221210~0°' },
  { id: '0_10', label: '0~10°' },
  { id: '10_20', label: '10~20°' },
  { id: '20_30', label: '20~30°' },
  { id: 'gt30', label: '>30°' },
] as const

function num(v: unknown): number | null {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function emptyAnalyticsResponse(): AnalyticsResponse {
  return {
    summary: { totalDistanceKm: 0, tripCount: 0, avgWhPerKm: null, rangeEfficiencyPct: null },
    tempBuckets: TEMP_BUCKET_DEFS.map((b) => ({
      id: b.id,
      label: b.label,
      trips: 0,
      avgWhPerKm: null,
      rangeEfficiencyPct: null,
    })),
    driving: {
      scoredTrips: 0,
      overall: null,
      acceleration: null,
      braking: null,
      smoothness: null,
      efficiency: null,
    },
    highlights: { mostEfficient: null, longest: null },
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  if (isDemoRequest(request)) {
    const carId = resolveDemoCarId(params.get('carId'))
    const preset = params.get('preset') || 'month'
    const from = params.get('from')
    const to = params.get('to')
    return NextResponse.json(
      getDemoAnalytics(carId, resolveHomeRange(preset, from, to), resolveDemoLocaleFromRequest(request)),
      {
      headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
    })
  }

  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return NextResponse.json(emptyAnalyticsResponse())
  }

  try {
    const forceRefresh = shouldBypassCache(request)
    const authCar = await resolveAuthorizedCarId(request, params.get('carId'), { forceRefresh })
    if (!authCar.ok) return authCar.response
    const { carId } = authCar
    if (carId == null) {
      return NextResponse.json(emptyAnalyticsResponse())
    }
    await ensureMateDriveTables().catch(() => {})
    const preset = params.get('preset') || 'month'
    const from = params.get('from')
    const to = params.get('to')
    const version = await getCarDataVersion(carId, forceRefresh)
    const cacheKey = `analytics-v2:${carId}:${rangeCacheKey(preset, from, to)}:${version}`

    const { value, hit } = await serverCaches.query.getOrLoad(
      cacheKey,
      resolveRangeQueryTtl(preset, to),
      async () => {
        const range = resolveHomeRange(preset, from, to)
        const [driveCols, carCols] = await Promise.all([
          getTableColumns('drives'),
          getTableColumns('cars'),
        ])
        const startRangeExpr = coalesceColsExpr(driveCols, 'd', [
          'start_rated_range_km',
          'start_ideal_range_km',
        ])
        const endRangeExpr = coalesceColsExpr(driveCols, 'd', [
          'end_rated_range_km',
          'end_ideal_range_km',
        ])
        const outTempExpr = colOrNull(driveCols, 'd', 'outside_temp_avg', 'double precision')
        const hasOutTemp = driveCols.has('outside_temp_avg')

        const baseParams: unknown[] = [carId]
        const filterSql = appendTimeRange('', baseParams, range, 'd.start_date')

        const carEffPromise = pool.query(
          `SELECT ${colOrNull(carCols, null, 'efficiency', 'double precision')} FROM cars WHERE id = $1 LIMIT 1`,
          [carId]
        )

        const summaryPromise = pool.query(
          `
            SELECT
              COUNT(*)::int AS trip_count,
              COALESCE(SUM(d.distance), 0) AS total_distance,
              COALESCE(SUM(CASE
                WHEN ${startRangeExpr} IS NOT NULL
                  AND ${endRangeExpr} IS NOT NULL
                  AND (${startRangeExpr} - ${endRangeExpr}) > 0
                  AND d.distance > 0
                THEN d.distance ELSE 0 END), 0) AS eff_distance,
              COALESCE(SUM(CASE
                WHEN ${startRangeExpr} IS NOT NULL
                  AND ${endRangeExpr} IS NOT NULL
                  AND (${startRangeExpr} - ${endRangeExpr}) > 0
                  AND d.distance > 0
                THEN (${startRangeExpr} - ${endRangeExpr}) ELSE 0 END), 0) AS eff_used_range
            FROM drives d
            WHERE d.car_id = $1 AND d.end_date IS NOT NULL${filterSql}
          `,
          baseParams
        )

        const tempPromise = hasOutTemp
          ? pool.query(
              `
                SELECT
                  CASE
                    WHEN d.outside_temp_avg < -10 THEN 'lt_m10'
                    WHEN d.outside_temp_avg < 0 THEN 'm10_0'
                    WHEN d.outside_temp_avg < 10 THEN '0_10'
                    WHEN d.outside_temp_avg < 20 THEN '10_20'
                    WHEN d.outside_temp_avg < 30 THEN '20_30'
                    ELSE 'gt30'
                  END AS bucket_id,
                  COUNT(*)::int AS trip_count,
                  COALESCE(SUM(d.distance), 0) AS sum_distance,
                  COALESCE(SUM(${startRangeExpr} - ${endRangeExpr}), 0) AS sum_used_range
                FROM drives d
                WHERE d.car_id = $1
                  AND d.end_date IS NOT NULL
                  AND d.distance >= 3
                  AND d.duration_min >= 5
                  AND ${outTempExpr.split(' AS ')[0]} IS NOT NULL
                  AND ${startRangeExpr} IS NOT NULL
                  AND ${endRangeExpr} IS NOT NULL
                  AND (${startRangeExpr} - ${endRangeExpr}) > 0${filterSql}
                GROUP BY 1
              `,
              baseParams
            )
          : Promise.resolve({ rows: [] as Record<string, unknown>[] })

        const scorePromise = pool
          .query(
            `
              SELECT
                COUNT(*)::int AS scored_trips,
                AVG(s.overall_score) AS overall,
                AVG(s.acceleration_score) AS acceleration,
                AVG(s.braking_score) AS braking,
                AVG(s.smoothness_score) AS smoothness,
                AVG(s.efficiency_score) AS efficiency
              FROM trip_driving_scores s
              JOIN drives d ON d.id = s.trip_id
              WHERE d.car_id = $1 AND d.end_date IS NOT NULL${filterSql}
            `,
            baseParams
          )
          .catch(() => ({ rows: [] as Record<string, unknown>[] }))

        const highlightSelect = `
          SELECT
            d.id,
            d.distance,
            d.duration_min,
            ${colOrNull(driveCols, 'd', 'speed_max', 'double precision')},
            ${startRangeExpr} AS start_rated_range_km,
            ${endRangeExpr} AS end_rated_range_km,
            COALESCE(sg.name, sa.name, sa.road, sa.city, '出发地') AS start_addr,
            COALESCE(eg.name, ea.name, ea.road, ea.city, '目的地') AS end_addr
          FROM drives d
          LEFT JOIN geofences sg ON d.start_geofence_id = sg.id
          LEFT JOIN geofences eg ON d.end_geofence_id = eg.id
          LEFT JOIN addresses sa ON d.start_address_id = sa.id
          LEFT JOIN addresses ea ON d.end_address_id = ea.id
        `

        const mostEfficientPromise = pool.query(
          `
            ${highlightSelect}
            WHERE d.car_id = $1
              AND d.end_date IS NOT NULL
              AND d.distance >= 5
              AND d.duration_min >= 5
              AND ${startRangeExpr} IS NOT NULL
              AND ${endRangeExpr} IS NOT NULL
              AND (${startRangeExpr} - ${endRangeExpr}) > 0.3${filterSql}
            ORDER BY ((${startRangeExpr} - ${endRangeExpr}) / NULLIF(d.distance, 0)) ASC
            LIMIT 1
          `,
          baseParams
        )

        const longestPromise = pool.query(
          `
            ${highlightSelect}
            WHERE d.car_id = $1
              AND d.end_date IS NOT NULL
              AND d.distance > 0${filterSql}
            ORDER BY d.distance DESC
            LIMIT 1
          `,
          baseParams
        )

        const [carEffRes, summaryRes, tempRes, scoreRes, effTripRes, longTripRes] = await Promise.all([
          carEffPromise,
          summaryPromise,
          tempPromise,
          scorePromise,
          mostEfficientPromise,
          longestPromise,
        ])

        const carEfficiency = num(carEffRes.rows[0]?.efficiency) ?? 0.15
        const sumRow = summaryRes.rows[0]
        const totalDistanceKm = Number(Number(sumRow?.total_distance || 0).toFixed(1))
        const tripCount = Number(sumRow?.trip_count || 0)
        const effDistance = Number(sumRow?.eff_distance || 0)
        const effUsedRange = Number(sumRow?.eff_used_range || 0)

        const avgWhPerKm =
          effDistance > 0 && effUsedRange > 0
            ? Math.round((effUsedRange * carEfficiency * 1000) / effDistance)
            : null
        const rangeEfficiencyPct =
          effDistance > 0 && effUsedRange > 0
            ? Math.round((effDistance / effUsedRange) * 100)
            : null

        const tempMap = new Map<string, { trips: number; dist: number; used: number }>()
        for (const row of tempRes.rows) {
          tempMap.set(String(row.bucket_id), {
            trips: Number(row.trip_count || 0),
            dist: Number(row.sum_distance || 0),
            used: Number(row.sum_used_range || 0),
          })
        }

        const tempBuckets: TempBucketStat[] = TEMP_BUCKET_DEFS.map((def) => {
          const hitBucket = tempMap.get(def.id)
          if (!hitBucket || hitBucket.trips === 0 || hitBucket.dist <= 0 || hitBucket.used <= 0) {
            return {
              id: def.id,
              label: def.label,
              trips: hitBucket?.trips ?? 0,
              avgWhPerKm: null,
              rangeEfficiencyPct: null,
            }
          }
          return {
            id: def.id,
            label: def.label,
            trips: hitBucket.trips,
            avgWhPerKm: Math.round((hitBucket.used * carEfficiency * 1000) / hitBucket.dist),
            rangeEfficiencyPct: Math.round((hitBucket.dist / hitBucket.used) * 100),
          }
        })

        const scoreRow = scoreRes.rows[0]
        const scoredTrips = Number(scoreRow?.scored_trips || 0)
        const roundScore = (v: unknown) => {
          const n = num(v)
          return n == null ? null : Math.round(n)
        }

        const mapHighlight = (row: Record<string, unknown> | undefined): HighlightTrip | null => {
          if (!row) return null
          const dist = num(row.distance) ?? 0
          const sr = num(row.start_rated_range_km)
          const er = num(row.end_rated_range_km)
          const used = sr != null && er != null ? sr - er : null
          const wh = dist > 0 && used != null && used > 0 ? Math.round((used * carEfficiency * 1000) / dist) : null
          return {
            id: Number(row.id),
            startAddress: String(row.start_addr || '出发地'),
            endAddress: String(row.end_addr || '目的地'),
            distanceKm: Number(dist.toFixed(1)),
            durationMin: Number(row.duration_min || 0),
            whPerKm: wh,
            speedMax: num(row.speed_max),
          }
        }

        return {
          summary: {
            totalDistanceKm,
            tripCount,
            avgWhPerKm,
            rangeEfficiencyPct,
          },
          tempBuckets,
          driving: {
            scoredTrips,
            overall: scoredTrips > 0 ? roundScore(scoreRow?.overall) : null,
            acceleration: scoredTrips > 0 ? roundScore(scoreRow?.acceleration) : null,
            braking: scoredTrips > 0 ? roundScore(scoreRow?.braking) : null,
            smoothness: scoredTrips > 0 ? roundScore(scoreRow?.smoothness) : null,
            efficiency: scoredTrips > 0 ? roundScore(scoreRow?.efficiency) : null,
          },
          highlights: {
            mostEfficient: mapHighlight(effTripRes.rows[0]),
            longest: mapHighlight(longTripRes.rows[0]),
          },
        } satisfies AnalyticsResponse
      },
      { forceRefresh }
    )

    return NextResponse.json(value, {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error) {
    console.error('获取分析数据失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取分析数据失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}
