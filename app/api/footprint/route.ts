import { NextResponse } from 'next/server'
import { resolveAuthorizedCarId } from '@/lib/car-auth'
import { isPgTimeoutError, normalizedCitySql, pool, type Position } from '@/lib/database'
import { colOrNull, getTableColumns } from '@/lib/db-schema'
import { getDemoFootprint, resolveDemoCarId } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { resolveFootprintRange, appendTimeRange, type TimeRange } from '@/lib/periods'
import {
  rangeCacheKey,
  resolveRangeQueryTtl,
  serverCaches,
  shouldBypassCache,
} from '@/lib/server-cache'
import { getCarDataVersion } from '@/lib/vehicle-data'

interface CityFootprint {
  city: string
  province: string
  latitude: number
  longitude: number
  visit_count: number
  total_km: number
  first_visit: Date
  last_visit: Date
}

interface CityConnection {
  from: string
  to: string
  trip_count: number
  total_km: number
}

async function queryCityConnections(
  carId: number,
  range: TimeRange
): Promise<CityConnection[]> {
  let connQuery = `
    WITH drive_cities AS (
      SELECT
        ${normalizedCitySql('sa', 'sg')} AS start_city,
        ${normalizedCitySql('ea', 'eg')} AS end_city,
        d.distance,
        d.start_date
      FROM drives d
      LEFT JOIN addresses sa ON d.start_address_id = sa.id
      LEFT JOIN geofences sg ON d.start_geofence_id = sg.id
      LEFT JOIN addresses ea ON d.end_address_id = ea.id
      LEFT JOIN geofences eg ON d.end_geofence_id = eg.id
      WHERE d.car_id = $1
        AND d.end_date IS NOT NULL
  `

  const connParams: unknown[] = [carId]
  connQuery = appendTimeRange(connQuery, connParams, range, 'd.start_date')

  connQuery += `
    )
    SELECT
      CASE
        WHEN COUNT(*) FILTER (WHERE start_city < end_city) > COUNT(*) FILTER (WHERE start_city > end_city)
          OR (
            COUNT(*) FILTER (WHERE start_city < end_city) = COUNT(*) FILTER (WHERE start_city > end_city)
            AND COALESCE(MIN(start_date) FILTER (WHERE start_city < end_city), TIMESTAMP '9999-12-31')
                <= COALESCE(MIN(start_date) FILTER (WHERE start_city > end_city), TIMESTAMP '9999-12-31')
          )
        THEN LEAST(start_city, end_city)
        ELSE GREATEST(start_city, end_city)
      END AS from_city,
      CASE
        WHEN COUNT(*) FILTER (WHERE start_city < end_city) > COUNT(*) FILTER (WHERE start_city > end_city)
          OR (
            COUNT(*) FILTER (WHERE start_city < end_city) = COUNT(*) FILTER (WHERE start_city > end_city)
            AND COALESCE(MIN(start_date) FILTER (WHERE start_city < end_city), TIMESTAMP '9999-12-31')
                <= COALESCE(MIN(start_date) FILTER (WHERE start_city > end_city), TIMESTAMP '9999-12-31')
          )
        THEN GREATEST(start_city, end_city)
        ELSE LEAST(start_city, end_city)
      END AS to_city,
      COUNT(*) AS trip_count,
      COALESCE(SUM(distance), 0) AS total_km
    FROM drive_cities
    WHERE start_city IS NOT NULL AND start_city != ''
      AND end_city IS NOT NULL AND end_city != ''
      AND start_city != end_city
    GROUP BY LEAST(start_city, end_city), GREATEST(start_city, end_city)
    ORDER BY trip_count DESC, total_km DESC
    LIMIT 200
  `

  const result = await pool.query(connQuery, connParams)
  return result.rows.map((row) => ({
    from: String(row.from_city).trim(),
    to: String(row.to_city).trim(),
    trip_count: parseInt(row.trip_count, 10),
    total_km: Number(Number(row.total_km || 0).toFixed(1)),
  }))
}

async function queryCityFootprints(
  carId: number,
  range: TimeRange
): Promise<CityFootprint[]> {
  let cityQuery = `
    WITH normalized AS (
      SELECT
        ${normalizedCitySql('a', 'g')} AS city,
        COALESCE(NULLIF(BTRIM(a.state), ''), '') AS province,
        p.latitude,
        p.longitude,
        d.id AS drive_id,
        d.distance,
        d.start_date
      FROM drives d
      LEFT JOIN addresses a ON d.start_address_id = a.id
      LEFT JOIN geofences g ON d.start_geofence_id = g.id
      LEFT JOIN positions p ON p.id = d.start_position_id
      WHERE d.car_id = $1
        AND d.end_date IS NOT NULL
        AND (
          a.city IS NOT NULL OR
          a.state IS NOT NULL OR
          (a.display_name IS NOT NULL AND a.display_name != '') OR
          g.name IS NOT NULL
        )
        AND p.latitude IS NOT NULL
        AND p.longitude IS NOT NULL
  `

  const cityParams: unknown[] = [carId]
  cityQuery = appendTimeRange(cityQuery, cityParams, range, 'd.start_date')

  cityQuery += `
    )
    SELECT
      city,
      MAX(province) AS province,
      AVG(latitude) AS latitude,
      AVG(longitude) AS longitude,
      COUNT(DISTINCT drive_id) AS visit_count,
      COALESCE(SUM(distance), 0) AS total_km,
      MIN(start_date) AS first_visit,
      MAX(start_date) AS last_visit
    FROM normalized
    WHERE city IS NOT NULL AND city != ''
    GROUP BY city
    ORDER BY visit_count DESC, last_visit DESC
  `

  const cityResult = await pool.query(cityQuery, cityParams)
  return cityResult.rows.map((row) => ({
    city: String(row.city).trim(),
    province: String(row.province || '').trim(),
    latitude: parseFloat(row.latitude),
    longitude: parseFloat(row.longitude),
    visit_count: parseInt(row.visit_count, 10),
    total_km: Number(Number(row.total_km || 0).toFixed(1)),
    first_visit: new Date(row.first_visit),
    last_visit: new Date(row.last_visit),
  }))
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const rawCarId = searchParams.get('carId')
    const preset = searchParams.get('preset') || '7d'
    const from = searchParams.get('from')
    const to = searchParams.get('to')
    const range = resolveFootprintRange(preset, from, to)
    const type = searchParams.get('type') || 'cities'
    if (isDemoRequest(request)) {
      const demoCarId = resolveDemoCarId(rawCarId)
      return NextResponse.json(
        getDemoFootprint(demoCarId, range, type, resolveDemoLocaleFromRequest(request)),
        {
        headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
      })
    }
    const page = Math.min(50, Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1))
    const requestedLimit = parseInt(searchParams.get('limit') || '1500', 10)
    const limit = Math.min(3000, Math.max(1, Number.isFinite(requestedLimit) ? requestedLimit : 1500))
    const offset = (page - 1) * limit

    if (process.env.SKIP_DB_CONNECTION === 'true') {
      return NextResponse.json(
        type === 'cities'
          ? []
          : { cities: [], connections: [], positions: [], totalCount: 0, hasNextPage: false }
      )
    }

    const forceRefresh = shouldBypassCache(request)
    const authCar = await resolveAuthorizedCarId(request, rawCarId, { forceRefresh })
    if (!authCar.ok) return authCar.response
    const { carId } = authCar
    if (carId == null) {
      return NextResponse.json(
        type === 'cities'
          ? []
          : { cities: [], connections: [], positions: [], totalCount: 0, hasNextPage: false }
      )
    }
    const version = await getCarDataVersion(carId, forceRefresh)
    const cacheKey = `footprint-v7:${type}:${carId}:${rangeCacheKey(preset, from, to)}:p${page}:l${limit}:${version}`

    const { value: payload, hit } = await serverCaches.query.getOrLoad(
      cacheKey,
      resolveRangeQueryTtl(preset, to),
      async () => {
        if (type === 'cities') {
          return queryCityFootprints(carId, range)
        }

        const posCols = await getTableColumns('positions')
        const indexHintFilter = posCols.has('ideal_battery_range_km')
          ? ' AND p.ideal_battery_range_km IS NOT NULL'
          : ''

        // 显式带上 ideal_battery_range_km IS NOT NULL（列存在时）以命中 TeslaMate 自带的部分 B-tree 索引
        // positions_car_id_date__ideal_battery_range_km_IS_NOT_NULL_index，避免千万行全表扫描
        let positionsQuery = `
          SELECT
            p.id,
            p.date,
            p.latitude,
            p.longitude,
            ${colOrNull(posCols, 'p', 'speed', 'double precision')},
            ${colOrNull(posCols, 'p', 'power', 'double precision')},
            ${colOrNull(posCols, 'p', 'odometer', 'double precision')},
            ${colOrNull(posCols, 'p', 'ideal_battery_range_km', 'double precision')},
            ${colOrNull(posCols, 'p', 'battery_level', 'integer')},
            ${colOrNull(posCols, 'p', 'outside_temp', 'double precision')},
            ${colOrNull(posCols, 'p', 'inside_temp', 'double precision')},
            p.drive_id
          FROM positions p
          WHERE p.car_id = $1
            AND p.drive_id IS NOT NULL${indexHintFilter}
        `

        const positionsParams: unknown[] = [carId]
        positionsQuery = appendTimeRange(positionsQuery, positionsParams, range, 'p.date')
        positionsQuery += ` ORDER BY p.date DESC LIMIT $${positionsParams.length + 1} OFFSET $${positionsParams.length + 2}`
        positionsParams.push(limit + 1, offset)

        const [positionsResult, cities, connections] = await Promise.all([
          pool.query(positionsQuery, positionsParams),
          page === 1 ? queryCityFootprints(carId, range) : Promise.resolve<CityFootprint[]>([]),
          page === 1 ? queryCityConnections(carId, range) : Promise.resolve<CityConnection[]>([]),
        ])

        const hasNextPage = positionsResult.rows.length > limit
        const pageRows = hasNextPage ? positionsResult.rows.slice(0, limit) : positionsResult.rows

        const positions: Position[] = pageRows
          .reverse()
          .map((row) => ({
            id: parseInt(row.id, 10),
            date: new Date(row.date),
            latitude: row.latitude,
            longitude: row.longitude,
            speed: row.speed != null ? parseFloat(row.speed) : null,
            power: row.power != null ? parseFloat(row.power) : null,
            odometer: row.odometer != null ? parseFloat(row.odometer) : null,
            ideal_battery_range_km: row.ideal_battery_range_km != null ? parseFloat(row.ideal_battery_range_km) : null,
            battery_level: row.battery_level != null ? parseInt(row.battery_level, 10) : null,
            outside_temp: row.outside_temp != null ? parseFloat(row.outside_temp) : null,
            inside_temp: row.inside_temp != null ? parseFloat(row.inside_temp) : null,
            drive_id: parseInt(row.drive_id, 10),
          }))

        const totalCount = offset + positions.length + (hasNextPage ? 1 : 0)
        if (page > 1) {
          return {
            cities: [],
            connections: [],
            positions,
            totalCount,
            hasNextPage,
          }
        }

        const tripCount = cities.reduce((sum, item) => sum + item.visit_count, 0)
        const totalDistanceKm = Number(
          cities.reduce((sum, item) => sum + item.total_km, 0).toFixed(1)
        )

        return {
          cities,
          connections,
          positions,
          totalCount,
          hasNextPage,
          summary: {
            cityCount: cities.length,
            tripCount,
            totalDistanceKm,
          },
        }
      },
      { forceRefresh }
    )

    return NextResponse.json(payload, {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error) {
    console.error('获取足迹数据失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取足迹数据失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}
