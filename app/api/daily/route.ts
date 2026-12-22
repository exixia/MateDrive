import { NextResponse } from 'next/server'
import { resolveAuthorizedCarId } from '@/lib/car-auth'
import { isPgTimeoutError, pool } from '@/lib/database'
import { coalesceColsExpr, colOrNull, getTableColumns } from '@/lib/db-schema'
import { getDemoDaily, resolveDemoCarId } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { appendTimeRange, resolveHomeRange } from '@/lib/periods'
import {
  rangeCacheKey,
  resolveRangeQueryTtl,
  serverCaches,
  shanghaiDayKey,
  shouldBypassCache,
} from '@/lib/server-cache'
import { getCarDataVersion, getCharges } from '@/lib/vehicle-data'

export const dynamic = 'force-dynamic'

export interface DailySummaryRow {
  date: string
  tripCount: number
  distanceKm: number
  drivingDurationMin: number
  drivingEnergyKwh: number
  avgWhPerKm: number | null
  chargeCount: number
  chargeAddedKwh: number
  chargeUsedKwh: number
  chargeCost: number
  pricedChargeCount: number
  unpricedChargeCount: number
}

export interface DailyResponse {
  carId: number
  dayCount: number
  totals: {
    tripCount: number
    distanceKm: number
    drivingDurationMin: number
    drivingEnergyKwh: number
    avgWhPerKm: number | null
    chargeCount: number
    chargeAddedKwh: number
    chargeUsedKwh: number
    chargeCost: number
    pricedChargeCount: number
    unpricedChargeCount: number
  }
  days: DailySummaryRow[]
}

const MAX_DAILY_ROWS = 366

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const preset = params.get('preset') || '30d'
  const from = params.get('from')
  const to = params.get('to')
  const order = params.get('order') === 'asc' ? 'asc' : 'desc'
  const range = resolveHomeRange(preset, from, to)

  if (isDemoRequest(request)) {
    const demoCarId = resolveDemoCarId(params.get('carId'))
    return NextResponse.json(
      getDemoDaily(demoCarId, range, order, resolveDemoLocaleFromRequest(request)),
      {
        headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
      }
    )
  }

  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return NextResponse.json({
      carId: 0,
      dayCount: 0,
      totals: {
        tripCount: 0,
        distanceKm: 0,
        drivingDurationMin: 0,
        drivingEnergyKwh: 0,
        avgWhPerKm: null,
        chargeCount: 0,
        chargeAddedKwh: 0,
        chargeUsedKwh: 0,
        chargeCost: 0,
        pricedChargeCount: 0,
        unpricedChargeCount: 0,
      },
      days: [],
    } satisfies DailyResponse)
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
    const cacheKey = `daily-v1:${carId}:${rangeCacheKey(preset, from, to)}:${order}:${version}`
    const { value, hit } = await serverCaches.query.getOrLoad(
      cacheKey,
      resolveRangeQueryTtl(preset, to),
      async () => {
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
        const carEffExpr = colOrNull(carCols, 'c', 'efficiency', 'double precision')
          .replace(/\s+AS\s+\w+$/i, '')

        const driveParams: unknown[] = [carId]
        let driveFilterSql = ''
        driveFilterSql = appendTimeRange(driveFilterSql, driveParams, range, 'd.start_date')

        const driveSql = `
          SELECT
            to_char((d.start_date AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS day_key,
            COUNT(*)::int AS trip_count,
            COALESCE(SUM(COALESCE(d.distance, 0)), 0) AS distance_km,
            COALESCE(SUM(COALESCE(d.duration_min, 0)), 0)::int AS duration_min,
            COALESCE(
              SUM(
                CASE
                  WHEN (${startRangeExpr}) IS NOT NULL
                    AND (${endRangeExpr}) IS NOT NULL
                    AND (${carEffExpr}) IS NOT NULL
                    AND (${carEffExpr}) > 0
                  THEN GREATEST(0, ((${startRangeExpr}) - (${endRangeExpr})) * (${carEffExpr}))
                  ELSE 0
                END
              ),
              0
            ) AS energy_kwh
          FROM drives d
          LEFT JOIN cars c ON c.id = d.car_id
          WHERE d.car_id = $1
            AND d.end_date IS NOT NULL${driveFilterSql}
          GROUP BY day_key
          ORDER BY day_key DESC
          LIMIT ${MAX_DAILY_ROWS}
        `

        const [driveResult, chargesData] = await Promise.all([
          pool.query(driveSql, driveParams),
          getCharges(carId, range),
        ])

        const byDay = new Map<string, DailySummaryRow>()
        const ensureDay = (dateKey: string): DailySummaryRow => {
          let row = byDay.get(dateKey)
          if (!row) {
            row = {
              date: dateKey,
              tripCount: 0,
              distanceKm: 0,
              drivingDurationMin: 0,
              drivingEnergyKwh: 0,
              avgWhPerKm: null,
              chargeCount: 0,
              chargeAddedKwh: 0,
              chargeUsedKwh: 0,
              chargeCost: 0,
              pricedChargeCount: 0,
              unpricedChargeCount: 0,
            }
            byDay.set(dateKey, row)
          }
          return row
        }

        for (const r of driveResult.rows) {
          const dayKey = String(r.day_key || '')
          if (!dayKey) continue
          const target = ensureDay(dayKey)
          const dist = Number(r.distance_km || 0)
          const kwh = Number(r.energy_kwh || 0)
          target.tripCount = Number(r.trip_count || 0)
          target.distanceKm = Number(dist.toFixed(1))
          target.drivingDurationMin = Number(r.duration_min || 0)
          target.drivingEnergyKwh = Number(kwh.toFixed(2))
          target.avgWhPerKm = dist > 0.5 && kwh > 0 ? Math.round((kwh * 1000) / dist) : null
        }

        for (const charge of chargesData.records) {
          const dayKey = shanghaiDayKey(new Date(charge.startDate))
          const target = ensureDay(dayKey)
          target.chargeCount += 1
          target.chargeAddedKwh = Number(
            (target.chargeAddedKwh + Math.max(0, charge.energyKwh ?? 0)).toFixed(2)
          )
          target.chargeUsedKwh = Number(
            (
              target.chargeUsedKwh +
              Math.max(0, charge.energyUsedKwh ?? charge.energyKwh ?? 0)
            ).toFixed(2)
          )
          if (charge.cost != null && charge.costSource != null) {
            target.chargeCost = Number((target.chargeCost + charge.cost).toFixed(2))
            target.pricedChargeCount += 1
          } else {
            target.unpricedChargeCount += 1
          }
        }

        const sortedDays = Array.from(byDay.values())
          .sort((a, b) => (order === 'asc' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)))
          .slice(0, MAX_DAILY_ROWS)

        let totalTrips = 0
        let totalDist = 0
        let totalDur = 0
        let totalDriveKwh = 0
        let totalChargeCount = 0
        let totalChargeAdded = 0
        let totalChargeUsed = 0
        let totalChargeCost = 0
        let totalPriced = 0
        let totalUnpriced = 0

        for (const d of sortedDays) {
          totalTrips += d.tripCount
          totalDist += d.distanceKm
          totalDur += d.drivingDurationMin
          totalDriveKwh += d.drivingEnergyKwh
          totalChargeCount += d.chargeCount
          totalChargeAdded += d.chargeAddedKwh
          totalChargeUsed += d.chargeUsedKwh
          totalChargeCost += d.chargeCost
          totalPriced += d.pricedChargeCount
          totalUnpriced += d.unpricedChargeCount
        }

        return {
          carId,
          dayCount: sortedDays.length,
          totals: {
            tripCount: totalTrips,
            distanceKm: Number(totalDist.toFixed(1)),
            drivingDurationMin: totalDur,
            drivingEnergyKwh: Number(totalDriveKwh.toFixed(2)),
            avgWhPerKm:
              totalDist > 0.5 && totalDriveKwh > 0
                ? Math.round((totalDriveKwh * 1000) / totalDist)
                : null,
            chargeCount: totalChargeCount,
            chargeAddedKwh: Number(totalChargeAdded.toFixed(2)),
            chargeUsedKwh: Number(totalChargeUsed.toFixed(2)),
            chargeCost: Number(totalChargeCost.toFixed(2)),
            pricedChargeCount: totalPriced,
            unpricedChargeCount: totalUnpriced,
          },
          days: sortedDays,
        } satisfies DailyResponse
      },
      { forceRefresh }
    )

    return NextResponse.json(value, {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error) {
    console.error('获取日汇总数据失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取日汇总数据失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}
