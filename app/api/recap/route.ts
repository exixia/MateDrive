import { NextResponse } from 'next/server'
import { resolveAuthorizedCarId } from '@/lib/car-auth'
import { addressDisplaySql, isPgTimeoutError, normalizedCitySql, pool } from '@/lib/database'
import { coalesceColsExpr, colOrNull, getTableColumns } from '@/lib/db-schema'
import { getDemoRecap, resolveDemoCarId } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { appendTimeRange, type TimeRange } from '@/lib/periods'
import { resolveRangeQueryTtl, serverCaches, shouldBypassCache } from '@/lib/server-cache'
import { getCarDataVersion, getCharges } from '@/lib/vehicle-data'

export const dynamic = 'force-dynamic'

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000

export interface RecapLongestTrip {
  id: number
  distanceKm: number
  durationMin: number | null
  startDate: string
  startAddress: string | null
  endAddress: string | null
  startCity: string | null
  endCity: string | null
}

export interface RecapResponse {
  period: string
  availableYears: number[]
  driving: {
    totalDistanceKm: number
    tripCount: number
    totalDurationMin: number
    cityCount: number
    avgWhPerKm: number | null
    minOutsideTemp: number | null
    maxOutsideTemp: number | null
    longestTrip: RecapLongestTrip | null
    topCity: { name: string; count: number } | null
  }
  charging: {
    sessionCount: number
    totalKwh: number
    acKwh: number
    dcKwh: number
    acPct: number
    dcPct: number
    pricedCost: number
    pricedEnergyKwh: number
    pricedCount: number
    avgCostPerKwh: number | null
    unpricedCount: number
    unpricedEnergyKwh: number
    topPlace: {
      name: string
      count: number
      totalKwh: number
      category: 'home' | 'fast' | 'ac'
    } | null
  }
}

function numOrNull(value: unknown): number | null {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function startOfShanghaiDay(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day) - SHANGHAI_OFFSET_MS)
}

function resolveRecapRange(rawPeriod: string | null): { period: string; range: TimeRange } {
  const cleaned = (rawPeriod || 'last_12m').trim()
  const now = new Date()
  const shifted = new Date(now.getTime() + SHANGHAI_OFFSET_MS)
  const year = shifted.getUTCFullYear()
  const month = shifted.getUTCMonth()
  const day = shifted.getUTCDate()

  if (cleaned === 'all') {
    return { period: 'all', range: { start: null, end: null } }
  }
  if (/^\d{4}$/.test(cleaned)) {
    const targetYear = Number(cleaned)
    if (targetYear >= 2012 && targetYear <= year + 1) {
      return {
        period: String(targetYear),
        range: {
          start: startOfShanghaiDay(targetYear, 0, 1),
          end: startOfShanghaiDay(targetYear + 1, 0, 1),
        },
      }
    }
  }
  return {
    period: 'last_12m',
    range: {
      start: startOfShanghaiDay(year - 1, month, day),
      end: now,
    },
  }
}

function emptyRecap(period: string): RecapResponse {
  return {
    period,
    availableYears: [],
    driving: {
      totalDistanceKm: 0,
      tripCount: 0,
      totalDurationMin: 0,
      cityCount: 0,
      avgWhPerKm: null,
      minOutsideTemp: null,
      maxOutsideTemp: null,
      longestTrip: null,
      topCity: null,
    },
    charging: {
      sessionCount: 0,
      totalKwh: 0,
      acKwh: 0,
      dcKwh: 0,
      acPct: 0,
      dcPct: 0,
      pricedCost: 0,
      pricedEnergyKwh: 0,
      pricedCount: 0,
      avgCostPerKwh: null,
      unpricedCount: 0,
      unpricedEnergyKwh: 0,
      topPlace: null,
    },
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const { period, range } = resolveRecapRange(params.get('period'))

  if (isDemoRequest(request)) {
    const demoCarId = resolveDemoCarId(params.get('carId'))
    return NextResponse.json(
      getDemoRecap(demoCarId, period, range, resolveDemoLocaleFromRequest(request)),
      {
      headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
    })
  }

  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return NextResponse.json(emptyRecap(period))
  }

  try {
    const forceRefresh = shouldBypassCache(request)
    const authCar = await resolveAuthorizedCarId(request, params.get('carId'), { forceRefresh })
    if (!authCar.ok) return authCar.response
    const { carId } = authCar
    if (carId == null) {
      return NextResponse.json(emptyRecap(period))
    }

    const version = await getCarDataVersion(carId, forceRefresh)
    const cacheKey = `recap-v2:${carId}:${period}:${version}`

    const { value, hit } = await serverCaches.query.getOrLoad(
      cacheKey,
      resolveRangeQueryTtl(period),
      async () => {
        const [driveCols, carCols, addrCols] = await Promise.all([
          getTableColumns('drives'),
          getTableColumns('cars'),
          getTableColumns('addresses'),
        ])

        const startRangeExpr = coalesceColsExpr(driveCols, 'd', [
          'start_rated_range_km',
          'start_ideal_range_km',
        ])
        const endRangeExpr = coalesceColsExpr(driveCols, 'd', [
          'end_rated_range_km',
          'end_ideal_range_km',
        ])
        const minTempExpr = driveCols.has('outside_temp_avg')
          ? 'MIN(d.outside_temp_avg)'
          : 'NULL::double precision'
        const maxTempExpr = driveCols.has('outside_temp_avg')
          ? 'MAX(d.outside_temp_avg)'
          : 'NULL::double precision'

        const cityExpr = (alias: string) => {
          const candidates = ['city', 'county', 'state']
            .filter((c) => addrCols.has(c))
            .map((c) => `NULLIF(BTRIM(${alias}.${c}), '')`)
          return candidates.length > 0 ? `COALESCE(${candidates.join(', ')})` : 'NULL::text'
        }

        const driveParams: unknown[] = [carId]
        const driveRangeSql = appendTimeRange('', driveParams, range, 'd.start_date')

        const [
          yearsRes,
          carEffRes,
          driveSummaryRes,
          citiesRes,
          longestTripRes,
          chargesData,
        ] = await Promise.all([
          pool
            .query(
              `
                SELECT DISTINCT EXTRACT(YEAR FROM (start_date AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai')::int AS yr
                FROM (
                  SELECT start_date FROM drives WHERE car_id = $1 AND end_date IS NOT NULL
                  UNION ALL
                  SELECT start_date FROM charging_processes WHERE car_id = $1
                ) t
                WHERE start_date IS NOT NULL
                ORDER BY yr DESC
              `,
              [carId]
            )
            .catch(() => ({ rows: [] as Array<{ yr: number }> })),
          pool
            .query(
              `SELECT ${colOrNull(carCols, null, 'efficiency', 'double precision')} FROM cars WHERE id = $1 LIMIT 1`,
              [carId]
            )
            .catch(() => ({ rows: [] as Array<{ efficiency: number | null }> })),
          pool.query(
            `
              SELECT
                COUNT(*)::int AS trip_count,
                COALESCE(SUM(d.distance), 0) AS total_distance_km,
                COALESCE(SUM(d.duration_min), 0)::int AS total_duration_min,
                SUM(
                  CASE
                    WHEN ${startRangeExpr} IS NOT NULL
                      AND ${endRangeExpr} IS NOT NULL
                      AND ${startRangeExpr} > ${endRangeExpr}
                      AND d.distance >= 1
                    THEN (${startRangeExpr} - ${endRangeExpr})
                    ELSE 0
                  END
                ) AS used_range_km,
                SUM(
                  CASE
                    WHEN ${startRangeExpr} IS NOT NULL
                      AND ${endRangeExpr} IS NOT NULL
                      AND ${startRangeExpr} > ${endRangeExpr}
                      AND d.distance >= 1
                    THEN d.distance
                    ELSE 0
                  END
                ) AS eff_distance_km,
                ${minTempExpr} AS min_outside_temp,
                ${maxTempExpr} AS max_outside_temp
              FROM drives d
              WHERE d.car_id = $1
                AND d.end_date IS NOT NULL${driveRangeSql}
            `,
            driveParams
          ),
          pool
            .query(
              `
                WITH normalized AS (
                  SELECT
                    ${normalizedCitySql('a', 'g')} AS city,
                    d.id AS drive_id
                  FROM drives d
                  LEFT JOIN addresses a ON d.start_address_id = a.id
                  LEFT JOIN geofences g ON d.start_geofence_id = g.id
                  WHERE d.car_id = $1
                    AND d.end_date IS NOT NULL${driveRangeSql}
                )
                SELECT city, COUNT(DISTINCT drive_id)::int AS visit_count
                FROM normalized
                WHERE city IS NOT NULL AND city != ''
                GROUP BY city
                ORDER BY visit_count DESC, city ASC
              `,
              driveParams
            )
            .catch(() => ({ rows: [] as Array<{ city: string; visit_count: number }> })),
          pool
            .query(
              `
                SELECT
                  d.id,
                  d.distance,
                  d.duration_min,
                  d.start_date,
                  ${addressDisplaySql('sa', 'sg')} AS start_address,
                  ${addressDisplaySql('ea', 'eg')} AS end_address,
                  ${cityExpr('sa')} AS start_city,
                  ${cityExpr('ea')} AS end_city
                FROM drives d
                LEFT JOIN addresses sa ON d.start_address_id = sa.id
                LEFT JOIN addresses ea ON d.end_address_id = ea.id
                LEFT JOIN geofences sg ON d.start_geofence_id = sg.id
                LEFT JOIN geofences eg ON d.end_geofence_id = eg.id
                WHERE d.car_id = $1
                  AND d.end_date IS NOT NULL
                  AND d.distance IS NOT NULL
                  AND d.distance > 0${driveRangeSql}
                ORDER BY d.distance DESC
                LIMIT 1
              `,
              driveParams
            )
            .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
          getCharges(carId, range),
        ])

        const availableYears = yearsRes.rows
          .map((row) => Number(row.yr))
          .filter((yr) => Number.isInteger(yr) && yr >= 2012 && yr <= 2100)

        const dRow = driveSummaryRes.rows[0]
        const tripCount = Number(dRow?.trip_count || 0)
        const totalDistanceKm = Number(Number(dRow?.total_distance_km || 0).toFixed(1))
        const totalDurationMin = Number(dRow?.total_duration_min || 0)
        const usedRangeKm = numOrNull(dRow?.used_range_km) ?? 0
        const effDistanceKm = numOrNull(dRow?.eff_distance_km) ?? 0
        const carEfficiency = numOrNull(carEffRes.rows[0]?.efficiency) ?? 0.15

        const rawAvgWh =
          effDistanceKm > 0 && usedRangeKm > 0
            ? (usedRangeKm * carEfficiency * 1000) / effDistanceKm
            : null
        const avgWhPerKm =
          rawAvgWh != null && Number.isFinite(rawAvgWh) && rawAvgWh > 40 && rawAvgWh < 600
            ? Math.round(rawAvgWh)
            : null

        const minOutsideTempRaw = numOrNull(dRow?.min_outside_temp)
        const maxOutsideTempRaw = numOrNull(dRow?.max_outside_temp)
        const minOutsideTemp =
          minOutsideTempRaw != null ? Number(minOutsideTempRaw.toFixed(1)) : null
        const maxOutsideTemp =
          maxOutsideTempRaw != null ? Number(maxOutsideTempRaw.toFixed(1)) : null

        const cityCount = citiesRes.rows.length
        const topCityRow = citiesRes.rows[0]
        const topCity = topCityRow
          ? { name: String(topCityRow.city).trim(), count: Number(topCityRow.visit_count || 0) }
          : null

        const lRow = longestTripRes.rows[0]
        const longestTrip: RecapLongestTrip | null = lRow
          ? {
              id: Number(lRow.id),
              distanceKm: Number(Number(lRow.distance || 0).toFixed(1)),
              durationMin: numOrNull(lRow.duration_min),
              startDate: new Date(lRow.start_date as string | Date).toISOString(),
              startAddress: lRow.start_address ? String(lRow.start_address) : null,
              endAddress: lRow.end_address ? String(lRow.end_address) : null,
              startCity: lRow.start_city ? String(lRow.start_city) : null,
              endCity: lRow.end_city ? String(lRow.end_city) : null,
            }
          : null

        // 从充电记录聚合最常充电地点（同时识别家用围栏慢充 vs 外部快充/慢充，供隐私脱敏友好展示）
        const placeCounts = new Map<
          string,
          { count: number; totalKwh: number; acCount: number; dcCount: number; hasGeofence: boolean }
        >()
        for (const rec of chargesData.records) {
          const name = rec.place?.trim()
          if (!name) continue
          const prev = placeCounts.get(name) ?? {
            count: 0,
            totalKwh: 0,
            acCount: 0,
            dcCount: 0,
            hasGeofence: false,
          }
          prev.count += 1
          prev.totalKwh += rec.energyKwh != null && rec.energyKwh > 0 ? rec.energyKwh : 0
          if (rec.chargeType === 'DC') prev.dcCount += 1
          else prev.acCount += 1
          if (rec.geofenceId != null) prev.hasGeofence = true
          placeCounts.set(name, prev)
        }
        let topPlace: {
          name: string
          count: number
          totalKwh: number
          category: 'home' | 'fast' | 'ac'
        } | null = null
        placeCounts.forEach((stats, name) => {
          if (
            !topPlace ||
            stats.count > topPlace.count ||
            (stats.count === topPlace.count && stats.totalKwh > topPlace.totalKwh)
          ) {
            const category: 'home' | 'fast' | 'ac' =
              stats.dcCount > stats.acCount
                ? 'fast'
                : stats.hasGeofence
                  ? 'home'
                  : 'ac'
            topPlace = {
              name,
              count: stats.count,
              totalKwh: Number(stats.totalKwh.toFixed(1)),
              category,
            }
          }
        })

        const acDcSum = chargesData.acKwh + chargesData.dcKwh
        const acPct = acDcSum > 0 ? Math.round((chargesData.acKwh / acDcSum) * 100) : 0
        const dcPct = acDcSum > 0 ? 100 - acPct : 0

        return {
          period,
          availableYears,
          driving: {
            totalDistanceKm,
            tripCount,
            totalDurationMin,
            cityCount,
            avgWhPerKm,
            minOutsideTemp,
            maxOutsideTemp,
            longestTrip,
            topCity,
          },
          charging: {
            sessionCount: chargesData.sessionCount,
            totalKwh: chargesData.totalKwh,
            acKwh: chargesData.acKwh,
            dcKwh: chargesData.dcKwh,
            acPct,
            dcPct,
            pricedCost: chargesData.pricedCost,
            pricedEnergyKwh: chargesData.pricedEnergyKwh,
            pricedCount: chargesData.pricedCount,
            avgCostPerKwh: chargesData.avgCostPerKwh,
            unpricedCount: chargesData.unpricedCount,
            unpricedEnergyKwh: chargesData.unpricedEnergyKwh,
            topPlace,
          },
        } satisfies RecapResponse
      },
      { forceRefresh }
    )

    return NextResponse.json(value, {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error) {
    console.error('获取用车回顾数据失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取用车回顾数据失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}
